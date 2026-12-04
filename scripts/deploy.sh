#!/usr/bin/env bash
# Deploys what is on GitHub `main` to the VPS. Nothing is built on the server:
#   1 find the main commit of each repo and wait until its CI image build succeeded
#   2 run the pre-deploy check on the exact CI image (production memory limits)
#   3 on the server: refuse if memory is short, update the checkouts (compose file,
#     Caddyfile, logos), pull the image, keep the running one as :rollback,
#     restart the service and wait for its health check; roll back if it fails
#   (web) download missing logos and copy new ones to the server
#   4 smoke-test the live site, then drop unused images
#
#   ./scripts/deploy.sh [api|web|all]      (default all; api also covers the scraper)
#   SKIP_CHECK=1 ./scripts/deploy.sh api   (emergency only: skips step 2)
set -euo pipefail
cd "$(dirname "$0")/.."

WHAT="${1:-all}"
HOST="${HOST:-root@65.108.159.250}"
REGISTRY=ghcr.io/david-kimhi
WEB_REPO=../sports-scheduler-web
MIN_FREE_MB=500   # don't start a deploy when the server is already short of memory

case "$WHAT" in api|web|all) ;; *) echo "usage: $0 [api|web|all]" >&2; exit 2 ;; esac
want() { [[ "$WHAT" == all || "$WHAT" == "$1" ]]; }

# ── 1. CI ────────────────────────────────────────────────────────────────────
main_sha() { git -C "$1" fetch -q origin main && git -C "$1" rev-parse origin/main; }

wait_ci() { # wait_ci <repo dir> <sha>
  local out
  echo "      waiting for CI on $(basename "$(cd "$1" && pwd)")@${2:0:7}..."
  for _ in $(seq 1 90); do
    out="$(cd "$1" && gh run list --commit "$2" --workflow build.yml --json status,conclusion \
      -q '.[0] | "\(.status) \(.conclusion)"' 2>/dev/null || true)"
    case "$out" in
      "completed success") echo "      CI passed"; return 0 ;;
      completed*) echo "FAIL: CI for ${2:0:7} ended: $out" >&2; exit 1 ;;
    esac
    sleep 10
  done
  echo "FAIL: CI for ${2:0:7} did not finish in 15 minutes" >&2; exit 1
}

echo "[1/4] CI images"
API_SHA="$(main_sha .)"
WEB_SHA="$(main_sha "$WEB_REPO")"
want api && wait_ci . "$API_SHA"
want web && wait_ci "$WEB_REPO" "$WEB_SHA"
API_IMG="$REGISTRY/sports-scheduler-api:sha-$API_SHA"
WEB_IMG="$REGISTRY/sports-scheduler-web:sha-$WEB_SHA"

# ── 2. Pre-deploy check on the CI image ──────────────────────────────────────
echo "[2/4] pre-deploy check"
if [[ "${SKIP_CHECK:-}" == 1 ]]; then
  echo "      SKIPPED (SKIP_CHECK=1)"
else
  want api && ./scripts/predeploy-check.sh "$API_IMG" | sed 's/^/      /'
  want web && "$WEB_REPO/scripts/predeploy-check.sh" "$WEB_IMG" | sed 's/^/      /'
fi

# ── 3. Server ────────────────────────────────────────────────────────────────
echo "[3/4] deploy on $HOST"
SERVICES=()
want api && SERVICES+=("api=$REGISTRY/sports-scheduler-api:$API_SHA")
want web && SERVICES+=("web=$REGISTRY/sports-scheduler-web:$WEB_SHA")

ssh -o BatchMode=yes "$HOST" bash -s -- "$MIN_FREE_MB" "${SERVICES[@]}" <<'REMOTE' | sed 's/^/      /'
set -euo pipefail
MIN_FREE_MB="$1"; shift
cd /root/sports-scheduler-be

free_mb="$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)"
[[ "$free_mb" -ge "$MIN_FREE_MB" ]] || { echo "FAIL: only ${free_mb}MB available (need $MIN_FREE_MB); nothing changed"; exit 1; }
echo "server memory available: ${free_mb}MB"

git pull -q --ff-only
git -C ../sports-scheduler-web pull -q --ff-only
echo "checkouts: be $(git log --oneline -1 | cut -c1-7), web $(git -C ../sports-scheduler-web log --oneline -1 | cut -c1-7)"

for item in "$@"; do
  prev=""; svc="${item%%=*}"; ref="${item#*=}"; repo="${ref%%:*}"; sha="${ref#*:}"
  new="$repo:sha-$sha"
  docker pull -q "$new" >/dev/null
  running="$(docker compose ps -q "$svc" 2>/dev/null | head -1)"
  if [[ -n "$running" ]]; then
    prev="$(docker inspect -f '{{.Image}}' "$running")"
    if [[ "$prev" == "$(docker image inspect -f '{{.Id}}' "$new")" ]]; then
      echo "$svc: already running ${sha:0:7}"; continue
    fi
    docker tag "$prev" "$repo:rollback"
  fi
  docker tag "$new" "$repo:latest"
  echo "$svc: starting ${sha:0:7}"
  if docker compose up -d --no-deps --pull never --wait --wait-timeout 120 "$svc" >/dev/null 2>&1; then
    echo "$svc: healthy"
  else
    echo "$svc: NOT healthy; last logs:"; docker compose logs --tail 20 "$svc" || true
    if [[ -n "${prev:-}" ]]; then
      docker tag "$repo:rollback" "$repo:latest"
      docker compose up -d --no-deps --pull never --wait --wait-timeout 120 "$svc" >/dev/null 2>&1 \
        && echo "$svc: rolled back to the previous image" || echo "$svc: ROLLBACK FAILED, check by hand"
    fi
    exit 1
  fi
done
REMOTE

# Logos live in a folder mounted into the web container (no rebuild needed):
# fetch the ones missing locally, then copy new/changed files to the server.
# (The server also refreshes them weekly by cron; nothing is ever deleted there.)
if want web; then
  LOGOS="$WEB_REPO/src/assets/logos"
  node "$WEB_REPO/scripts/download-logos.mjs" | sed 's/^/      logos: /'
  # guard: never mirror an empty/partial folder over the server's logos
  [[ "$(ls "$LOGOS/team" | wc -l)" -gt 10000 ]] || { echo "FAIL: local logo folder looks incomplete; not syncing" >&2; exit 1; }
  rsync -a --exclude '*.tmp' "$LOGOS/" "$HOST:/root/sports-scheduler-web/src/assets/logos/"
  echo "      logos: synced to the server"
fi

# ── 4. Live checks ───────────────────────────────────────────────────────────
echo "[4/4] smoke test"
./scripts/smoke-prod.sh | sed 's/^/      /'
ssh -o BatchMode=yes "$HOST" 'docker image prune -f >/dev/null'   # dangling only; :rollback stays
echo "DEPLOYED: api ${API_SHA:0:7}, web ${WEB_SHA:0:7} ($WHAT)"
