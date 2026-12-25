import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { createRequireAuth, getAuthContext } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorize.js';
import { canManageMembers } from '../permissions.js';
import {
  getOrgSettings,
  listOrgSettingsHistory,
  updateOrgSettingsWithHistory,
  type OrgSettings,
  type SettingsHistoryResponse,
  type UpdateOrgSettingsInput,
} from '../repositories/settings.repo.js';
import type { AuthService } from '../services/auth.service.js';

const updateSettingsSchema = z.object({
  firstResponseSlaMinutes: z.coerce.number().int().min(1).max(10080),
  resolutionSlaMinutes: z.coerce.number().int().min(1).max(43200),
});

const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

export interface SettingsRouterOptions {
  authService: AuthService;
  getSettings: (orgId: string) => Promise<OrgSettings>;
  updateSettings: (
    orgId: string,
    actorId: string,
    input: UpdateOrgSettingsInput,
  ) => Promise<OrgSettings>;
  listHistory: (
    orgId: string,
    pagination: { page: number; pageSize: number },
  ) => Promise<SettingsHistoryResponse>;
}

export function createPoolSettingsHandlers(pool: pg.Pool, defaultFirstResponseMinutes: number) {
  return {
    getSettings: (orgId: string) => getOrgSettings(orgId, defaultFirstResponseMinutes, pool),
    updateSettings: (orgId: string, actorId: string, input: UpdateOrgSettingsInput) =>
      updateOrgSettingsWithHistory(orgId, actorId, input, defaultFirstResponseMinutes, pool),
    listHistory: (orgId: string, pagination: { page: number; pageSize: number }) =>
      listOrgSettingsHistory(orgId, pagination, pool),
  };
}

export function createSettingsRouter(options: SettingsRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authService);
  const requireAdmin = requirePermission(canManageMembers);

  router.use(requireAuth, requireAdmin);

  router.get('/', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const settings = await options.getSettings(auth.orgId);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = updateSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid settings body',
          parsed.error.flatten(),
        );
      }
      const settings = await options.updateSettings(auth.orgId, auth.userId, parsed.data);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  router.get('/history', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = historyQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid query parameters',
          parsed.error.flatten(),
        );
      }
      const result = await options.listHistory(auth.orgId, parsed.data);
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
