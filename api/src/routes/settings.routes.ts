import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { slaSettingsCacheKey, type CacheClient } from '../cache/redis.js';
import { AppError } from '../errors.js';
import { createRequireAuth, getAuthContext } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorize.js';
import { canManageMembers } from '../permissions.js';
import {
  getOrgClockStopConfig,
  getOrgSlaPolicies,
  listOrgSettingsHistory,
  updateOrgClockStopConfigWithHistory,
  updateOrgSlaPolicyWithHistory,
  type OrgClockStopConfig,
  type OrgSlaPolicy,
  type SettingsHistoryResponse,
  type UpdateOrgSlaPolicyInput,
} from '../repositories/settings.repo.js';
import type { AuthService } from '../services/auth.service.js';
import type { TicketPriority } from '../types.js';

const lookupKeySchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,39}$/);
const prioritySchema = lookupKeySchema;
const clockStopStatusSchema = lookupKeySchema;

const updatePolicySchema = z.object({
  firstResponseSlaMinutes: z.coerce.number().int().min(1).max(10080),
  resolutionSlaMinutes: z.coerce.number().int().min(1).max(43200),
});

const updateClockStopSchema = z.object({
  frtStopStatus: clockStopStatusSchema,
  resolutionStopStatus: clockStopStatusSchema,
});

const historyQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

export interface SettingsRouterOptions {
  authService: AuthService;
  cache?: CacheClient;
  getPolicies: (orgId: string) => Promise<OrgSlaPolicy[]>;
  updatePolicy: (
    orgId: string,
    actorId: string,
    priority: TicketPriority,
    input: UpdateOrgSlaPolicyInput,
  ) => Promise<OrgSlaPolicy>;
  getClockStop: (orgId: string) => Promise<OrgClockStopConfig>;
  updateClockStop: (
    orgId: string,
    actorId: string,
    input: OrgClockStopConfig,
  ) => Promise<OrgClockStopConfig>;
  listHistory: (
    orgId: string,
    pagination: { page: number; pageSize: number },
  ) => Promise<SettingsHistoryResponse>;
}

export function createPoolSettingsHandlers(pool: pg.Pool, defaultFirstResponseMinutes: number) {
  return {
    getPolicies: (orgId: string) => getOrgSlaPolicies(orgId, defaultFirstResponseMinutes, pool),
    updatePolicy: (
      orgId: string,
      actorId: string,
      priority: TicketPriority,
      input: UpdateOrgSlaPolicyInput,
    ) =>
      updateOrgSlaPolicyWithHistory(
        orgId,
        actorId,
        priority,
        input,
        defaultFirstResponseMinutes,
        pool,
      ),
    getClockStop: (orgId: string) => getOrgClockStopConfig(orgId, pool),
    updateClockStop: (orgId: string, actorId: string, input: OrgClockStopConfig) =>
      updateOrgClockStopConfigWithHistory(orgId, actorId, input, pool),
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
      const cacheKey = slaSettingsCacheKey(auth.orgId);
      const cached = await options.cache?.getJson<{
        policies: OrgSlaPolicy[];
        clockStop: OrgClockStopConfig;
      }>(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
      const [policies, clockStop] = await Promise.all([
        options.getPolicies(auth.orgId),
        options.getClockStop(auth.orgId),
      ]);
      const payload = { policies, clockStop };
      await options.cache?.setJson(cacheKey, payload);
      res.json(payload);
    } catch (err) {
      next(err);
    }
  });

  router.patch('/clock-stop', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = updateClockStopSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid clock stop configuration',
          parsed.error.flatten(),
        );
      }
      const clockStop = await options.updateClockStop(auth.orgId, auth.userId, parsed.data);
      await options.cache?.del(slaSettingsCacheKey(auth.orgId));
      res.json({ clockStop });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:priority', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsedPriority = prioritySchema.safeParse(req.params.priority);
      if (!parsedPriority.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid priority');
      }
      const parsedBody = updatePolicySchema.safeParse(req.body);
      if (!parsedBody.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid settings body',
          parsedBody.error.flatten(),
        );
      }
      const policy = await options.updatePolicy(
        auth.orgId,
        auth.userId,
        parsedPriority.data,
        parsedBody.data,
      );
      await options.cache?.del(slaSettingsCacheKey(auth.orgId));
      res.json({ policy });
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
