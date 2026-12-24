import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type pino from 'pino';
import { createErrorHandler, notFoundHandler } from './errors.js';

export interface AppDependencies {
  logger: pino.Logger;
  checkHealth: () => Promise<void>;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      deps.logger.info(
        {
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - start,
        },
        'http request',
      );
    });
    next();
  });

  app.get('/api/health', async (_req, res) => {
    try {
      await deps.checkHealth();
      res.json({ status: 'ok', database: 'ok' });
    } catch (err) {
      deps.logger.error({ err }, 'health check failed');
      res.status(503).json({
        error: {
          code: 'SERVICE_UNAVAILABLE',
          message: 'Database is unavailable',
          details: null,
        },
      });
    }
  });

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));

  return app;
}
