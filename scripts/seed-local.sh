#!/usr/bin/env bash
# Copies a small slice of the production database into the local dev Mongo.
# It only READS from Atlas (mongodump) and only WRITES to the local container.
#
#   ./scripts/seed-local.sh            # leagues 39,140 (Premier League, La Liga)
#   SEED_LEAGUES=39,140,78 ./scripts/seed-local.sh
#
# Needs: docker, the dev stack running (docker compose -f docker-compose.dev.yml up -d),
# and DB_USERNAME / DB_PASSWORD in .env.
set -euo pipefail
cd "$(dirname "$0")/.."

LEAGUES="${SEED_LEAGUES:-39,140}"
COMPOSE=(docker compose -f docker-compose.dev.yml)

# Read only the two credentials we need from .env (not the whole file).
env_value() { grep -E "^$1=" .env | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"; }
DB_USERNAME="$(env_value DB_USERNAME)"
DB_PASSWORD="$(env_value DB_PASSWORD)"
[[ -n "$DB_USERNAME" && -n "$DB_PASSWORD" ]] || { echo "DB_USERNAME/DB_PASSWORD missing in .env" >&2; exit 1; }

# Built in-process and passed by variable name, so it never shows up in `ps` or logs.
ATLAS_URI="$(DB_USERNAME="$DB_USERNAME" DB_PASSWORD="$DB_PASSWORD" node -e '
  const e = encodeURIComponent;
  console.log(`mongodb+srv://${e(process.env.DB_USERNAME)}:${e(process.env.DB_PASSWORD)}@cluster1.jjaidiu.mongodb.net/?appName=Cluster1&readPreference=secondaryPreferred`);
')"
export ATLAS_URI

"${COMPOSE[@]}" exec -T mongo mongosh --quiet --eval 'db.adminCommand("ping")' >/dev/null \
  || { echo "Local mongo is not running; start it with: ${COMPOSE[*]} up -d mongo" >&2; exit 1; }

IDS="[${LEAGUES}]"

# copy <db> <collection> [query-json]
copy() {
  local db="$1" coll="$2" query="${3:-}"
  printf '  %-10s %-18s ' "$db" "$coll"
  docker run --rm -e ATLAS_URI -e Q="$query" -e DB="$db" -e COLL="$coll" mongo:7 sh -c '
    if [ -n "$Q" ]; then
      mongodump --uri "$ATLAS_URI" --db "$DB" --collection "$COLL" --query "$Q" --archive --quiet
    else
      mongodump --uri "$ATLAS_URI" --db "$DB" --collection "$COLL" --archive --quiet
    fi' \
  | "${COMPOSE[@]}" exec -T mongo mongorestore --archive --drop --quiet
  "${COMPOSE[@]}" exec -T mongo mongosh --quiet "$db" --eval "print(db.getCollection('$coll').countDocuments() + ' docs')"
}

echo "Seeding local Mongo from Atlas (read-only), leagues: $LEAGUES"
copy football countries
copy football leagues
copy football teams             "{\"team.league\": {\"\$in\": $IDS}}"
copy football fixtures          "{\"league.id\": {\"\$in\": $IDS}}"
copy football search_popularity
# analytics.searchevents holds visitors' locations, so it is NOT copied;
# the analytics DB starts empty locally.
echo "Done."
