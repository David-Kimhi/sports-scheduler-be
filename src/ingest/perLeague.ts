import type { Db, Document } from 'mongodb';
import {
  API_SOURCE_NAME, FREE_YEARS_FOOTBALL, IS_FREE_PLAN, LEAGUES_COLL_NAME, SCRAPER_MODULE, SPORT, limitLeagues,
} from '../config/index.js';
import { fetchSportData } from '../services/apiSports.service.js';
import { createLogger } from '../services/logger.service.js';
import { writeUpsert } from '../services/mongodb_writers.service.js';
import type { StepState } from './stepState.js';

const logger = createLogger(SCRAPER_MODULE, SPORT);

interface LeagueRef {
  id: number;
  name: string;
  seasons: Array<{ year: number; current?: boolean }>;
}

/** One "fetch something per league and season, then upsert it" step. */
export interface PerLeagueStep {
  /** Step name prefix and log label, e.g. "fixtures". */
  name: string;
  /** api-sports endpoint, called with `?league=&season=`. */
  endpoint: string;
  collection: string;
  /** Comma-separated fields identifying a document, for the upsert. */
  upsertKey: string;
  /** Turns the API rows into the documents to store. */
  toDocs: (rows: any[], league: LeagueRef, season: number) => Document[];
}

/** The leagues to scrape (only the fields needed; SCRAPER_LEAGUES applied). */
async function leaguesToScrape(db: Db): Promise<LeagueRef[]> {
  const docs = await db
    .collection(LEAGUES_COLL_NAME)
    .find({}, { projection: { 'league.id': 1, 'league.name': 1, 'seasons.year': 1, 'seasons.current': 1 } })
    .toArray();
  return limitLeagues(docs).map((d) => ({ id: d.league.id, name: d.league.name, seasons: d.seasons ?? [] }));
}

function seasonsFor(league: LeagueRef): number[] {
  if (IS_FREE_PLAN) return FREE_YEARS_FOOTBALL;
  const current = league.seasons.find((s) => s.current)?.year;
  return current === undefined ? [] : [current];
}

/** Runs a PerLeagueStep for every league/season; throws at the end if any failed (so it is retried). */
export async function runPerLeague(db: Db, steps: StepState, step: PerLeagueStep): Promise<void> {
  const leagues = await leaguesToScrape(db);
  const col = db.collection(step.collection);
  let failed = 0;
  let noSeason = 0;

  for (const league of leagues) {
    const seasons = seasonsFor(league);
    if (seasons.length === 0) noSeason++;
    for (const season of seasons) {
      const ok = await steps.runOnce(`${step.name}_${league.id}_${season}`, async () => {
        const rows = await fetchSportData(SPORT, step.endpoint, { league: league.id, season });
        logger.info(`${step.name}: league ${league.id} (${league.name}) season ${season}: ${rows.length}`);
        if (rows.length) await writeUpsert(col, step.toDocs(rows, league, season), step.upsertKey, API_SOURCE_NAME);
      });
      if (!ok) failed++;
    }
  }

  if (noSeason) logger.info(`${step.name}: ${noSeason} league(s) have no current season, skipped`);
  if (failed > 0) throw new Error(`${failed} ${step.name} league/season fetches failed`);
}
