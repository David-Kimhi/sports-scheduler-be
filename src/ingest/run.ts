import type { Db } from 'mongodb';
import { IS_PRO_PLAN, SCRAPER_MODULE, SPORT } from '../config/index.js';
import { createLogger } from '../services/logger.service.js';
import { getYesterdayBounds } from '../utils/times.utils.js';
import { rollupDay } from './analytics.js';
import {
  cleanTeams, fetchCountries, fetchLeagues, fixTextDates, fixturesStep, populateLeagueTeams, teamsStep,
} from './football.js';
import { runPerLeague } from './perLeague.js';
import { StepState } from './stepState.js';

const logger = createLogger(SCRAPER_MODULE, SPORT);

async function timed(label: string, fn: () => Promise<void>): Promise<void> {
  const started = Date.now();
  await fn();
  logger.info(`⏱️ ${label} took ${((Date.now() - started) / 1000).toFixed(1)}s`);
}

/**
 * The nightly scrape:
 *  1. fetch from the sports API (steps are skipped once done; failures retry next run)
 *  2. derive data (league team lists), then tidy (old team seasons)
 *  3. yesterday's search analytics
 * Returns the number of failed steps.
 */
export async function runScrape(db: Db, analyticsDb: Db): Promise<number> {
  // Pro plan: everything is re-fetched every night.
  const steps = await StepState.load(db, IS_PRO_PLAN);
  try {
    await timed('fetch', async () => {
      await steps.runOnce('countries', () => fetchCountries(db));
      await steps.runOnce('leagues', () => fetchLeagues(db));
      await steps.runOnce('fixtures', () => runPerLeague(db, steps, fixturesStep));
      await steps.runOnce('teams', () => runPerLeague(db, steps, teamsStep));
    });
  } finally {
    await steps.flush();
  }

  await timed('fixTextDates', () => fixTextDates(db));
  await timed('populateLeagueTeams', () => populateLeagueTeams(db));
  await timed('cleanTeams', () => cleanTeams(db));

  const { start, end } = getYesterdayBounds();
  await timed('rollupDay', () => rollupDay(analyticsDb, start, end));

  return steps.failures;
}
