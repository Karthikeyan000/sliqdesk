import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import type pino from 'pino';
import { createErrorHandler, notFoundHandler } from './errors.js';
import { requireJsonContentType, requireSameOrigin } from './middleware/security.js';
import { createAuthRouter, type AuthRouterOptions } from './routes/auth.routes.js';
import { createDashboardRouter, type DashboardRouterOptions } from './routes/dashboard.routes.js';
import { createEventsRouter, type EventsRouterOptions } from './routes/events.routes.js';
import {
  createAdminLookupsRouter,
  createPublicLookupsRouter,
  type LookupsRouterOptions,
} from './routes/lookups.routes.js';
import { createMembersRouter, type MembersRouterOptions } from './routes/members.routes.js';
import { createSettingsRouter, type SettingsRouterOptions } from './routes/settings.routes.js';
import { createTicketsRouter, type TicketsRouterOptions } from './routes/tickets.routes.js';
import { createUploadsRouter, type UploadsRouterOptions } from './routes/uploads.routes.js';

export interface AppDependencies {
  logger: pino.Logger;
  checkHealth: () => Promise<void>;
  corsOrigin: string;
  auth?: AuthRouterOptions;
  members?: MembersRouterOptions;
  tickets?: TicketsRouterOptions;
  events?: EventsRouterOptions;
  dashboard?: DashboardRouterOptions;
  settings?: SettingsRouterOptions;
  lookups?: LookupsRouterOptions;
  uploads?: UploadsRouterOptions;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(cookieParser());
  app.use(requireSameOrigin(deps.corsOrigin));
  app.use(requireJsonContentType());
  app.use(express.json({ limit: '4mb' }));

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

  if (deps.auth) {
    app.use('/api/auth', createAuthRouter(deps.auth));
  }

  if (deps.members) {
    app.use('/api/members', createMembersRouter(deps.members));
  }

  if (deps.tickets) {
    app.use('/api/tickets', createTicketsRouter(deps.tickets));
  }

  if (deps.events) {
    app.use('/api/events', createEventsRouter(deps.events));
  }

  if (deps.dashboard) {
    app.use('/api/dashboard', createDashboardRouter(deps.dashboard));
  }

  if (deps.settings) {
    app.use('/api/settings', createSettingsRouter(deps.settings));
  }

  if (deps.lookups) {
    app.use('/api/lookups', createPublicLookupsRouter(deps.lookups));
    app.use('/api/settings', createAdminLookupsRouter(deps.lookups));
  }

  if (deps.uploads) {
    app.use('/api/uploads', createUploadsRouter(deps.uploads));
  }

  app.use(notFoundHandler);
  app.use(createErrorHandler(deps.logger));

  return app;
}
