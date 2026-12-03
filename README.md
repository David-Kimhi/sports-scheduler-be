# Sports Scheduler Backend

For now, A lightweight, Dockerized Node.js (TypeScript) scraper that fetches sports-related data (e.g., games, flags, teams) and stores it in MongoDB. Designed for automatic, recurring runs using `cron`, with persistent logging and dynamic control via flag files.

---

## Features

- Written in **TypeScript**
- Fully Dockerized
- Logs activity into timestamped log files
- Maintains persistent state using `flags.json` (for automatic daily runs via `cron`)
- Connects securely to **MongoDB Atlas**
- Easily configurable via `.env` file



## Local development

Everything runs against a local Mongo container, never the production Atlas database.

```bash
docker compose -f docker-compose.dev.yml up -d --build      # local mongo + api on http://localhost:3000
./scripts/seed-local.sh                                     # copy a small slice of prod (read-only): leagues 39,140
docker compose -f docker-compose.dev.yml run --rm scraper   # scraper limited to SCRAPER_LEAGUES (default 39,140)
node scripts/snapshot.mjs save baseline                     # record the API's answers
node scripts/snapshot.mjs compare baseline                  # after a change: what differs?
```

- `REQUIRE_LOCAL_DB=1` (set in the dev compose) makes the app refuse to start unless `MONGO_URI` is a local Mongo.
- `SCRAPER_LEAGUES=39,140` limits the scraper to those leagues to save API quota; a local run without it refuses to start.
- Website: in `../sports-scheduler-web` run `npx vite` (its `.env.development` points at `http://localhost:3000/v1`).

## Before every deploy

```bash
./scripts/predeploy-check.sh
```

Builds the exact production image (linux/amd64) and tests it locally with the
production memory limits: typecheck, API answers vs `snapshots/baseline`, a
600-request load test with peak memory, and a limited scraper run. Only deploy
on `PASS`.
