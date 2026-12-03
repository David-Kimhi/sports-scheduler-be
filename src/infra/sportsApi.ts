import axios from 'axios';
import { config } from './config.js';

/** The API answered that today's request quota is used up. Stops the whole scraper run. */
export class QuotaExceededError extends Error {
  constructor(details: unknown) {
    super(`Sports API request limit reached: ${JSON.stringify(details)}`);
    this.name = 'QuotaExceededError';
  }
}

/** The API answered with an `errors` object (bad params, plan limits, ...). */
export class SportsApiError extends Error {
  constructor(endpoint: string, details: unknown) {
    super(`(API error) ${endpoint}: ${JSON.stringify(details)}`);
    this.name = 'SportsApiError';
  }
}

const REQUESTS_PER_MINUTE = config.API_PLAN === 'PRO' ? 300 : 10;
const MIN_GAP_MS = 60_000 / REQUESTS_PER_MINUTE;

const KEYS: Record<string, string | undefined> = {
  football: config.APIFOOTBALL_API_KEY,
};

/**
 * Client for api-sports.io. Requests are spaced at least MIN_GAP_MS apart
 * (10/min on the free plan, 300/min on pro), across the whole process.
 */
class SportsApiClient {
  private nextSlot = 0;
  private queue: Promise<void> = Promise.resolve();

  /** Waits for this request's turn; calls are served in order. */
  private waitTurn(): Promise<void> {
    const turn = this.queue.then(async () => {
      const wait = this.nextSlot - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.nextSlot = Date.now() + MIN_GAP_MS;
    });
    this.queue = turn.catch(() => {});
    return turn;
  }

  async get<T = any>(sport: string, endpoint: string, params?: Record<string, string | number>): Promise<T[]> {
    const key = KEYS[sport.toLowerCase()];
    if (!key) throw new Error(`No API key configured for sport: ${sport}`);
    const host = `v3.${sport.toLowerCase()}.api-sports.io`;

    await this.waitTurn();
    const response = await axios.get(`https://${host}/${endpoint}`, {
      headers: { 'x-rapidapi-key': key, 'x-rapidapi-host': host },
      params,
      timeout: 30_000,
    });

    // api-sports reports errors in the body with HTTP 200; `errors` is [] or {} when fine.
    const errors = response.data?.errors ?? {};
    if (Object.keys(errors).length > 0) {
      if (String(errors.requests ?? '').includes('request limit')) throw new QuotaExceededError(errors);
      throw new SportsApiError(endpoint, errors);
    }
    return response.data.response as T[];
  }
}

export const sportsApi = new SportsApiClient();
