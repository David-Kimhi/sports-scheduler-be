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

## Deploy

Push to `main`. GitHub Actions typechecks and builds the image for each repo
(`ghcr.io/david-kimhi/sports-scheduler-api` / `-web`, tagged `sha-<commit>` and
`latest`). The VPS never builds; it only pulls. Then, with the local dev stack up
(`docker compose -f docker-compose.dev.yml up -d`):

```bash
./scripts/deploy.sh          # or: api | web
```

1. Waits for the CI build of `main` in both repos.
2. Runs `scripts/predeploy-check.sh` on that exact image: production memory limits,
   API answers vs `snapshots/baseline`, a 600-request load test with peak memory,
   a limited scraper run (and the website check in `../sports-scheduler-web`).
3. On the server: refuses if under 500 MB is free, pulls both checkouts and the
   image, keeps the running image as `:rollback`, restarts the service and waits for
   its health check; if it fails, it puts the previous image back.
4. Runs `scripts/smoke-prod.sh` against the live site.

Manual rollback: `docker tag ghcr.io/david-kimhi/sports-scheduler-api:rollback
ghcr.io/david-kimhi/sports-scheduler-api:latest && docker compose up -d --no-deps api`.
