import { config } from '../infra/config.js';

export const FREE_YEARS_FOOTBALL = [2021, 2022, 2023];
export const API_SOURCE_NAME = 'SPORTS_API';
export const SCRAPER_MODULE = 'SCRAPER';
export const IS_FREE_PLAN = (config.API_PLAN === 'FREE');
export const IS_PRO_PLAN = (config.API_PLAN === 'PRO');
export const FREE_RPM = 10;
export const PRO_RPM = 300;

/**
 * Optional league ids from SCRAPER_LEAGUES (e.g. "39,140"). When set, the
 * scraper only fetches fixtures/teams for these leagues, to save API quota
 * while developing. null = all leagues (production behaviour).
 */
export const SCRAPER_LEAGUES: number[] | null = config.SCRAPER_LEAGUES;

/** Keeps only the leagues listed in SCRAPER_LEAGUES (all of them when unset). */
export function limitLeagues<T>(leagues: T[]): T[] {
  if (!SCRAPER_LEAGUES) return leagues;
  return leagues.filter((l: any) => SCRAPER_LEAGUES.includes(Number(l?.league?.id)));
}

