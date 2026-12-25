import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { createRequireAuth, getAuthContext } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorize.js';
import { canManageMembers } from '../permissions.js';
import type { AuthService } from '../services/auth.service.js';
import type { MembersService } from '../services/members.service.js';

const roleSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,39}$/);
const uuidSchema = z.string().uuid();

const addMemberSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(255),
  role: roleSchema,
  password: z.string().min(8).max(128),
});

const updateRoleSchema = z.object({
  role: roleSchema,
});

export interface MembersRouterOptions {
  authService: AuthService;
  membersService: MembersService;
}

function parseBody<T>(schema: z.ZodType<T>, raw: unknown): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid request body', result.error.flatten());
  }
  return result.data;
}

function parseMemberId(raw: string | undefined): string {
  const result = uuidSchema.safeParse(raw);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid member ID');
  }
  return result.data;
}

export function createMembersRouter(options: MembersRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authService);
  const requireAdmin = requirePermission(canManageMembers);

  router.use(requireAuth, requireAdmin);

  router.get('/', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const members = await options.membersService.listMembers(auth.orgId);
      res.json({ members });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const input = parseBody(addMemberSchema, req.body);
      const member = await options.membersService.addMember(auth.orgId, input);
      res.status(201).json({ member });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const memberId = parseMemberId(req.params.id);
      const input = parseBody(updateRoleSchema, req.body);
      const member = await options.membersService.changeMemberRole(
        auth.orgId,
        memberId,
        input.role,
      );
      res.json({ member });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const memberId = parseMemberId(req.params.id);
      await options.membersService.removeMember(auth.orgId, memberId);
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}
