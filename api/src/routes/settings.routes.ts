import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { createRequireAuth, getAuthContext } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorize.js';
import { canManageMembers } from '../permissions.js';
import {
  getOrgSettings,
  upsertOrgSettings,
  type OrgSettings,
  type UpdateOrgSettingsInput,
} from '../repositories/settings.repo.js';
import type { AuthService } from '../services/auth.service.js';

const updateSettingsSchema = z.object({
  firstResponseSlaMinutes: z.coerce.number().int().min(1).max(10080),
  resolutionSlaMinutes: z.coerce.number().int().min(1).max(43200),
});

export interface SettingsRouterOptions {
  authService: AuthService;
  getSettings: (orgId: string) => Promise<OrgSettings>;
  updateSettings: (orgId: string, input: UpdateOrgSettingsInput) => Promise<OrgSettings>;
}

export function createPoolSettingsHandlers(pool: pg.Pool, defaultFirstResponseMinutes: number) {
  return {
    getSettings: (orgId: string) => getOrgSettings(orgId, defaultFirstResponseMinutes, pool),
    updateSettings: (orgId: string, input: UpdateOrgSettingsInput) =>
      upsertOrgSettings(orgId, input, pool),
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
      const settings = await options.updateSettings(auth.orgId, parsed.data);
      res.json({ settings });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
