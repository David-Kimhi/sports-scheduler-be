import type { SearchEventRepo } from '../repositories/index.js';

export interface SearchEventRequest {
  body: any;
  ip?: string;
  userAgent?: string;
}

export function createAnalyticsService(searchEvents: SearchEventRepo) {
  return {
    /** Stores one search event as sent by the website (shape unchanged). */
    async recordSearch({ body, ip, userAgent }: SearchEventRequest): Promise<void> {
      const p = body ?? {};
      await searchEvents.record({
        ts: p.ts ? new Date(p.ts) : undefined,
        query: p.query,
        filters: p.filters,
        stage: p.stage,
        city: p.clientLoc?.city,
        country: p.clientLoc?.country,
        countryCode: p.clientLoc?.countryCode,
        region: p.clientLoc?.region,
        postcode: p.clientLoc?.postcode,
        loc: p.clientLoc?.geo,
        numOfRecords: p.numOfRecords,
        elapsedMs: p.elapsedMS,
        ip,
        ua: userAgent,
        sessionId: p.sessionId,
        userId: p.userId,
      });
    },
  };
}

export type AnalyticsService = ReturnType<typeof createAnalyticsService>;
