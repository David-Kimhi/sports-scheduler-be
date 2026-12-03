import { sportsApi } from '../infra/sportsApi.js';
import { createLogger } from './logger.service.js';

const logger = createLogger('API-FETCHER', 'APP');

/**
 * Fetches one endpoint from api-sports.io (rate-limited by the shared client).
 * Throws QuotaExceededError when the daily quota is used up; the scraper stops
 * on that instead of the old process.exit(1).
 */
export async function fetchSportData(
  sport: string,
  endpoint: string,
  params?: Record<string | number, string | number>
) {
  try {
    const data = await sportsApi.get(sport, endpoint, params as Record<string, string | number>);
    logger.info(`Fetched ${data.length} records`);
    return data;
  } catch (err: any) {
    logger.error(`Error fetching ${endpoint}: ${err?.message ?? err}`);
    throw err;
  }
}
