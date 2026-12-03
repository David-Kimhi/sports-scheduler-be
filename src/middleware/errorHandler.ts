import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError.js';
import { isMongoUnavailable } from '../infra/mongo.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {})
      }
    });
    return;
  }

  // Database unreachable: a temporary condition, not a bug in the request.
  if (isMongoUnavailable(err)) {
    console.error(`[${req.requestId ?? 'no-id'}] Database unavailable:`, (err as Error).message);
    res.status(503).json({ error: { code: 'DB_UNAVAILABLE', message: 'Service temporarily unavailable' } });
    return;
  }

  const message = err instanceof Error ? err.message : 'Unknown error';
  console.error(`[${req.requestId ?? 'no-id'}] Unhandled error:`, message);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
}
