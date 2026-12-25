import { Router } from 'express';
import type pg from 'pg';
import { z } from 'zod';
import { lookupsCacheKey, type CacheClient } from '../cache/redis.js';
import { AppError } from '../errors.js';
import { createRequireAuth, getAuthContext } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorize.js';
import { canManageMembers } from '../permissions.js';
import { listAuditLogs, type AuditEntityType } from './../repositories/auditLogs.repo.js';
import {
  LOOKUP_COLORS,
  createOrgPriority,
  createOrgRole,
  createOrgStatus,
  deleteOrgPriority,
  deleteOrgRole,
  deleteOrgStatus,
  getOrgLookups,
  normalizeLookupKey,
  updateOrgPriority,
  updateOrgRole,
  updateOrgStatus,
} from '../repositories/lookups.repo.js';
import type { AuthService } from '../services/auth.service.js';

const keyRegex = /^[a-z][a-z0-9_]{1,39}$/;
const colorSchema = z.enum(LOOKUP_COLORS);

const createStatusSchema = z.object({
  key: z.string().trim().min(1).max(40).optional(),
  label: z.string().trim().min(1).max(40),
  color: colorSchema.default('slate'),
  isClosed: z.boolean().default(false),
  sortOrder: z.coerce.number().int().min(0).max(999).default(10),
});

const updateStatusSchema = z.object({
  label: z.string().trim().min(1).max(40).optional(),
  color: colorSchema.optional(),
  isClosed: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
});

const createPrioritySchema = z.object({
  key: z.string().trim().min(1).max(40).optional(),
  label: z.string().trim().min(1).max(40),
  color: colorSchema.default('slate'),
  sortOrder: z.coerce.number().int().min(0).max(999).default(10),
});

const updatePrioritySchema = z.object({
  label: z.string().trim().min(1).max(40).optional(),
  color: colorSchema.optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
});

const createRoleSchema = z.object({
  key: z.string().trim().min(1).max(40).optional(),
  label: z.string().trim().min(1).max(40),
  canCreateTickets: z.boolean().default(false),
  canUpdateAnyTicket: z.boolean().default(false),
  canUpdateAssignedTicket: z.boolean().default(false),
  canManageMembers: z.boolean().default(false),
});

const updateRoleSchema = z.object({
  label: z.string().trim().min(1).max(40).optional(),
  canCreateTickets: z.boolean().optional(),
  canUpdateAnyTicket: z.boolean().optional(),
  canUpdateAssignedTicket: z.boolean().optional(),
  canManageMembers: z.boolean().optional(),
});

const auditQuerySchema = z.object({
  entityType: z.enum(['status', 'priority', 'role', 'member']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
});

function resolveKey(rawKey: string | undefined, label: string): string {
  const key = normalizeLookupKey(rawKey && rawKey.length > 0 ? rawKey : label);
  if (!keyRegex.test(key)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Key must start with a letter and use lowercase letters, numbers, or underscores (2-40 chars).',
    );
  }
  return key;
}

export interface LookupsRouterOptions {
  authService: AuthService;
  pool: pg.Pool;
  cache?: CacheClient;
}

export function createPublicLookupsRouter(options: LookupsRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authService);
  router.use(requireAuth);

  router.get('/', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const cacheKey = lookupsCacheKey(auth.orgId);
      const cached = await options.cache?.getJson(cacheKey);
      if (cached) {
        res.json(cached);
        return;
      }
      const lookups = await getOrgLookups(auth.orgId, options.pool);
      await options.cache?.setJson(cacheKey, lookups);
      res.json(lookups);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

export function createAdminLookupsRouter(options: LookupsRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authService);
  const requireAdmin = requirePermission(canManageMembers);
  router.use(requireAuth, requireAdmin);

  router.get('/lookups', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const lookups = await getOrgLookups(auth.orgId, options.pool);
      res.json(lookups);
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-logs', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = auditQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid audit log query',
          parsed.error.flatten(),
        );
      }
      const data = await listAuditLogs(
        auth.orgId,
        {
          entityType: parsed.data.entityType as AuditEntityType | undefined,
          page: parsed.data.page,
          pageSize: parsed.data.pageSize,
        },
        options.pool,
      );
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  router.post('/lookups/statuses', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = createStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid status data', parsed.error.flatten());
      }
      const key = resolveKey(parsed.data.key, parsed.data.label);
      const status = await createOrgStatus(
        auth.orgId,
        auth.userId,
        {
          key,
          label: parsed.data.label,
          color: parsed.data.color,
          isClosed: parsed.data.isClosed,
          sortOrder: parsed.data.sortOrder,
        },
        options.pool,
      );
      await options.cache?.del(lookupsCacheKey(auth.orgId));
      res.status(201).json({ status });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/lookups/statuses/:key', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = updateStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid status data', parsed.error.flatten());
      }
      const key = String(req.params.key ?? '');
      const status = await updateOrgStatus(auth.orgId, auth.userId, key, parsed.data, options.pool);
      await options.cache?.del(lookupsCacheKey(auth.orgId));
      res.json({ status });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/lookups/statuses/:key', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const key = String(req.params.key ?? '');
      await deleteOrgStatus(auth.orgId, auth.userId, key, options.pool);
      await options.cache?.del(lookupsCacheKey(auth.orgId));
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.post('/lookups/priorities', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = createPrioritySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid priority data',
          parsed.error.flatten(),
        );
      }
      const key = resolveKey(parsed.data.key, parsed.data.label);
      const priority = await createOrgPriority(
        auth.orgId,
        auth.userId,
        {
          key,
          label: parsed.data.label,
          color: parsed.data.color,
          sortOrder: parsed.data.sortOrder,
        },
        options.pool,
      );
      await options.cache?.del(lookupsCacheKey(auth.orgId));
      res.status(201).json({ priority });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/lookups/priorities/:key', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = updatePrioritySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid priority data',
          parsed.error.flatten(),
        );
      }
      const key = String(req.params.key ?? '');
      const priority = await updateOrgPriority(
        auth.orgId,
        auth.userId,
        key,
        parsed.data,
        options.pool,
      );
      await options.cache?.del(lookupsCacheKey(auth.orgId));
      res.json({ priority });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/lookups/priorities/:key', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const key = String(req.params.key ?? '');
      await deleteOrgPriority(auth.orgId, auth.userId, key, options.pool);
      await options.cache?.del(lookupsCacheKey(auth.orgId));
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  router.post('/lookups/roles', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = createRoleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid role data', parsed.error.flatten());
      }
      const key = resolveKey(parsed.data.key, parsed.data.label);
      const role = await createOrgRole(
        auth.orgId,
        auth.userId,
        {
          key,
          label: parsed.data.label,
          canCreateTickets: parsed.data.canCreateTickets,
          canUpdateAnyTicket: parsed.data.canUpdateAnyTicket,
          canUpdateAssignedTicket: parsed.data.canUpdateAssignedTicket,
          canManageMembers: parsed.data.canManageMembers,
        },
        options.pool,
      );
      await options.cache?.del(lookupsCacheKey(auth.orgId));
      res.status(201).json({ role });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/lookups/roles/:key', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const parsed = updateRoleSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid role data', parsed.error.flatten());
      }
      const key = String(req.params.key ?? '');
      const role = await updateOrgRole(auth.orgId, auth.userId, key, parsed.data, options.pool);
      await options.cache?.del(lookupsCacheKey(auth.orgId));
      res.json({ role });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/lookups/roles/:key', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const key = String(req.params.key ?? '');
      await deleteOrgRole(auth.orgId, auth.userId, key, options.pool);
      await options.cache?.del(lookupsCacheKey(auth.orgId));
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
