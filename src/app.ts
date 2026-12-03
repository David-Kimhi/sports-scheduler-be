import cors from 'cors';
import express, { type Request, type Response } from 'express';

import { LOCAL_PORT_FRONTEND } from './config/index.js';
import { createAnalyticsRouter } from './api/analytics.router.js';
import { createFootballRouter } from './api/football.router.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/requestLogger.js';
import type { AnalyticsService } from './services/analytics.service.js';
import type { FootballService } from './services/football.service.js';

export interface AppServices {
  football: FootballService;
  analytics: AnalyticsService;
}

export function createApp(services: AppServices) {
  const app = express();

  app.disable('x-powered-by');

  app.use(cors({
    origin: [
      `http://localhost:${LOCAL_PORT_FRONTEND}`,
      'https://sport-scheduler.com',
      'https://www.sport-scheduler.com'
    ],
    credentials: true,
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization']
  }));

  app.use(express.json());
  app.use(requestLogger);

  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', time: new Date().toISOString() });
  });

  app.use('/v1/football', createFootballRouter(services.football));
  app.use('/v1/analytics', createAnalyticsRouter(services.analytics));

  app.use(errorHandler);

  return app;
}
