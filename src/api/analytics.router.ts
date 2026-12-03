import express, { type Request, type Response } from 'express';
import type { AnalyticsService } from '../services/analytics.service.js';

/** /v1/analytics/*: fire-and-forget events from the website. */
export function createAnalyticsRouter(analytics: AnalyticsService) {
  const router = express.Router();

  const recordSearch = async (req: Request, res: Response) => {
    try {
      const forwarded = (req.headers['x-forwarded-for'] as string) ?? '';
      await analytics.recordSearch({
        body: req.body,
        ip: forwarded.split(',')[0].trim() || req.socket.remoteAddress,
        userAgent: req.headers['user-agent'],
      });
      res.status(204).end();
    } catch {
      // Never block the client because of a failed analytics write
      res.status(200).json({ ok: true });
    }
  };

  router.post('/events', recordSearch);
  // Legacy path used by web builds before the fix; keep until cached bundles age out.
  router.post('/searchEvent', recordSearch);

  return router;
}
