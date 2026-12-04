#!/usr/bin/env bash
# After a deploy: checks the live site end to end (read-only) and the server's
# containers and memory. Exit code 0 = all good.
#   ./scripts/smoke-prod.sh
set -uo pipefail
SITE="${SITE:-https://sport-scheduler.com}"
HOST="${HOST:-root@65.108.159.250}"
bad=0

check() { # check <path> <min items in data (or -1 to skip)> [json key]
  local path="$1" min="$2" key="${3:-}" out code n
  out="$(curl -s -m 20 -w '\n%{http_code} %{time_total}' "$SITE$path")"
  code="$(tail -1 <<<"$out" | cut -d' ' -f1)"; t="$(tail -1 <<<"$out" | cut -d' ' -f2)"
  n="$(sed '$d' <<<"$out" | python3 -c "
import json,sys
try:
  d=json.load(sys.stdin).get('data')
  d=d.get('$key') if '$key' and isinstance(d,dict) else d
  print(len(d) if isinstance(d,(list,dict)) else 0)
except Exception: print(-1)" 2>/dev/null)"
  if [[ "$code" != 200 || ( "$min" -ge 0 && "$n" -lt "$min" ) ]]; then
    echo "FAIL $code ${t}s $path (items: $n, expected >= $min)"; bad=1
  else
    echo "ok   $code ${t}s $path${n:+ ($n)}"
  fi
}

curl -s -m 20 -o /dev/null -w "%{http_code}" "$SITE/" | grep -q 200 && echo "ok   200 /" || { echo "FAIL /"; bad=1; }
check /api/health -1
check /api/football/countries 100
check /api/football/leagues 500
check "/api/football/leagues?word=premier" 1
check /api/football/teams 10
check /api/football/teams/logos 1000
check /api/football/leagues/logos 500
check "/api/football/search?word=real" 1 teams
check "/api/football/search?word=a.%2B(" -1
check "/api/football/games?limit=5" 1

ssh -o BatchMode=yes "$HOST" '
  docker ps --format "{{.Names}} {{.Status}}" | grep -E "sports|portfolio" | sed "s/^/     /"
  echo "     memory: $(free -m | awk "/Mem:/{print \$7\" MB available of \"\$2}")"
  docker stats --no-stream --format "     {{.Name}} {{.MemUsage}}" | grep sports
  bad=$(docker ps --filter "name=sports" --format "{{.Names}} {{.Status}}" | grep -v -- "-run-" | grep -v "(healthy)" || true)  # one-off scraper runs have no healthcheck
  [ -z "$bad" ] || { echo "FAIL unhealthy: $bad"; exit 1; }
' || bad=1

[[ $bad == 0 ]] && echo "PASS: production looks healthy" || { echo "FAIL: see above"; exit 1; }
