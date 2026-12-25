import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { createRequireAuth, getAuthContext } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorize.js';
import { canViewTickets } from '../permissions.js';
import { getDashboardData, type DashboardData } from '../repositories/dashboard.repo.js';
import type { AuthService } from '../services/auth.service.js';
import type pg from 'pg';

const dashboardQuerySchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100).default(new Date().getFullYear()),
  month: z.coerce.number().int().min(1).max(12).optional(),
  assigneeId: z.string().uuid().optional(),
});

export interface DashboardRouterOptions {
  authService: AuthService;
  loadDashboard: (
    actor: ReturnType<typeof getAuthContext>,
    query: { year: number; month?: number; assigneeId?: string },
  ) => Promise<DashboardData>;
}

export function createPoolDashboardLoader(pool: pg.Pool): DashboardRouterOptions['loadDashboard'] {
  return (actor, query) => getDashboardData(actor, query, pool);
}

export function createDashboardRouter(options: DashboardRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authService);

  router.get('/', requireAuth, requirePermission(canViewTickets), async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = dashboardQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid query parameters',
          parsed.error.flatten(),
        );
      }

      const data = await options.loadDashboard(auth, parsed.data);
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
