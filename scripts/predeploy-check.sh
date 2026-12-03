#!/usr/bin/env bash
# Pre-deploy check. Tests the exact image that will ship (linux/amd64) with the
# SAME memory limits as production, against the local Mongo (never Atlas):
#   1 typecheck  2 build image  3 fresh local data  4 start API (320MB limit)
#   5 snapshot compare + load test + memory  6 limited scraper run (640MB limit)
#
#   ./scripts/predeploy-check.sh [image]   default: build sports-scheduler-be-api:candidate
#   An image from ghcr.io (the one CI built, e.g. ...:sha-<commit>) is pulled, not built,
#   so the check tests the exact bytes that will be deployed.
# Exit code 0 = safe to deploy. Costs ~6 sports-API calls (limited scraper run).
set -euo pipefail
cd "$(dirname "$0")/.."

IMAGE="${1:-sports-scheduler-be-api:candidate}"
NET=sport-scheduler-dev_default
PORT=3099
LOCAL_DB=(-e "MONGO_URI=mongodb://mongo:27017/?directConnection=true" -e REQUIRE_LOCAL_DB=1)
LOG="$(mktemp -t predeploy.XXXX)"
STATS="$(mktemp -t predeploy-mem.XXXX)"

cleanup() {
  [[ -n "${SAMPLER:-}" ]] && { kill "$SAMPLER" 2>/dev/null; wait "$SAMPLER" 2>/dev/null; } || true
  docker rm -f ss-candidate >/dev/null 2>&1 || true
  docker volume rm -f ss-candidate-data >/dev/null 2>&1 || true
}
trap cleanup EXIT
fail() { echo "FAIL: $*" >&2; echo "(details: $LOG)" >&2; exit 1; }
step() { echo "[$1/6] $2"; }

step 1 "typecheck"
npx tsc --noEmit -p . >"$LOG" 2>&1 || fail "typescript errors"

if [[ "$IMAGE" == ghcr.io/* ]]; then
  step 2 "pull $IMAGE (built by CI)"
  docker pull -q --platform linux/amd64 "$IMAGE" >"$LOG" 2>&1 || fail "image pull"
else
  step 2 "build $IMAGE for linux/amd64"
  docker buildx build --platform linux/amd64 -f Dockerfile.server -t "$IMAGE" --load . >"$LOG" 2>&1 || fail "image build"
fi
echo "      image size: $(docker image inspect -f '{{.Size}}' "$IMAGE" | awk '{printf "%.0f MB", $1/1e6}')"

step 3 "fresh local data"
docker compose -f docker-compose.dev.yml up -d --wait mongo >"$LOG" 2>&1 || fail "local mongo"
./scripts/seed-local.sh >"$LOG" 2>&1 || fail "seed"

step 4 "start API with production limits (320MB, heap 192MB)"
docker run -d --name ss-candidate --platform linux/amd64 --network "$NET" -p "127.0.0.1:$PORT:3000" \
  --memory 320m --init "${LOCAL_DB[@]}" -e NODE_OPTIONS=--max-old-space-size=192 "$IMAGE" >/dev/null
for _ in $(seq 1 60); do curl -sf "localhost:$PORT/health" >/dev/null && break; sleep 1; done
curl -sf "localhost:$PORT/health" >/dev/null || { docker logs ss-candidate >"$LOG" 2>&1; fail "API did not start"; }

step 5 "API answers vs snapshots/baseline, load test, memory"
API_URL="http://localhost:$PORT" node scripts/snapshot.mjs compare baseline >"$LOG" 2>&1 \
  || { cat "$LOG" | grep -vE "^same"; fail "API answers differ from the baseline (re-baseline only if intended)"; }
( while true; do docker stats --no-stream --format '{{.MemUsage}}' ss-candidate 2>/dev/null | cut -d/ -f1 >>"$STATS"; sleep 1; done ) &
SAMPLER=$!
echo "      (timings run under amd64 emulation on a Mac: slower than on the server)"
API_URL="http://localhost:$PORT" node scripts/load-test.mjs 600 20 | sed 's/^/      /' || fail "load test had failed requests"
kill "$SAMPLER" 2>/dev/null; wait "$SAMPLER" 2>/dev/null || true; SAMPLER=
echo "      API memory peak under load: $(sort -h "$STATS" | tail -1) (limit 320MiB)"
[[ "$(docker inspect -f '{{.State.OOMKilled}} {{.RestartCount}}' ss-candidate)" == "false 0" ]] || fail "API was OOM-killed or restarted"

step 6 "limited scraper with production limits (640MB, heap 448MB)"
docker run --rm --platform linux/amd64 --network "$NET" --memory 640m --init --env-file .env \
  "${LOCAL_DB[@]}" -e SCRAPER_LEAGUES=39,140 -e NODE_OPTIONS=--max-old-space-size=448 \
  -v ss-candidate-data:/app/dist/data "$IMAGE" node dist/scrape.js >"$LOG" 2>&1 \
  || { tail -20 "$LOG"; fail "scraper run"; }
grep -q "Disconnected\|disconnected" "$LOG" || fail "scraper did not finish cleanly"

./scripts/seed-local.sh >/dev/null 2>&1 || true   # leave local data as the baseline expects
echo "PASS: $IMAGE is safe to deploy"
