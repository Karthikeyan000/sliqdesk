import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../errors.js';
import { createRequireAuth, getAuthContext } from '../middleware/auth.js';
import { requirePermission } from '../middleware/authorize.js';
import { canAddComment, canCreateTicket, canViewTickets } from '../permissions.js';
import type { AuthService } from '../services/auth.service.js';
import type { CommentsService } from '../services/comments.service.js';
import type { TicketsService } from '../services/tickets.service.js';

const uuidSchema = z.string().uuid();
const lookupKeySchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,39}$/);
const statusSchema = lookupKeySchema;
const prioritySchema = lookupKeySchema;

const listTicketsQuerySchema = z.object({
  status: statusSchema.optional(),
  priority: prioritySchema.optional(),
  assigneeId: z.union([z.literal('unassigned'), uuidSchema]).optional(),
  search: z.string().trim().max(200).optional(),
  sortBy: z.enum(['createdAt', 'title', 'status', 'priority', 'assignee', 'sla']).optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const createTicketSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(5000),
  priority: prioritySchema.default('medium'),
  assigneeId: uuidSchema.nullable().optional(),
});

const updateTicketSchema = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().trim().min(1).max(5000).optional(),
    status: statusSchema.optional(),
    priority: prioritySchema.optional(),
    assigneeId: uuidSchema.nullable().optional(),
  })
  .refine(
    (data) =>
      data.title !== undefined ||
      data.description !== undefined ||
      data.status !== undefined ||
      data.priority !== undefined ||
      data.assigneeId !== undefined,
    { message: 'At least one field must be provided' },
  );

const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

export interface TicketsRouterOptions {
  authService: AuthService;
  ticketsService: TicketsService;
  commentsService: CommentsService;
}

function parseInput<T>(
  schema: z.ZodType<T, z.ZodTypeDef, unknown>,
  raw: unknown,
  message: string,
): T {
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', message, result.error.flatten());
  }
  return result.data;
}

function parseTicketId(raw: unknown): string {
  const result = uuidSchema.safeParse(raw);
  if (!result.success) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid ticket ID');
  }
  return result.data;
}

export function createTicketsRouter(options: TicketsRouterOptions): Router {
  const router = Router();
  const requireAuth = createRequireAuth(options.authService);

  router.use(requireAuth);

  router.get('/', requirePermission(canViewTickets), async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const query = parseInput(listTicketsQuerySchema, req.query, 'Invalid query parameters');
      const result = await options.ticketsService.listTickets(
        auth.orgId,
        {
          status: query.status,
          priority: query.priority,
          assigneeId: query.assigneeId,
          search: query.search,
          sortBy: query.sortBy,
          sortDir: query.sortDir,
        },
        {
          page: query.page,
          pageSize: query.pageSize,
        },
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requirePermission(canCreateTicket), async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const input = parseInput(createTicketSchema, req.body, 'Invalid request body');
      const ticket = await options.ticketsService.createTicket(auth, input);
      res.status(201).json({ ticket });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requirePermission(canViewTickets), async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const ticketId = parseTicketId(req.params.id);
      const ticket = await options.ticketsService.getTicket(auth.orgId, ticketId);
      res.json({ ticket });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const ticketId = parseTicketId(req.params.id);
      const input = parseInput(updateTicketSchema, req.body, 'Invalid request body');
      const ticket = await options.ticketsService.updateTicket(auth, ticketId, input);
      res.json({ ticket });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/comments', requirePermission(canViewTickets), async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const ticketId = parseTicketId(req.params.id);
      const comments = await options.commentsService.listComments(auth.orgId, ticketId);
      res.json({ comments });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/history', requirePermission(canViewTickets), async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const ticketId = parseTicketId(req.params.id);
      const history = await options.commentsService.listHistory(auth.orgId, ticketId);
      res.json({ history });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/comments', requirePermission(canAddComment), async (req, res, next) => {
    try {
      const auth = getAuthContext(req);
      const ticketId = parseTicketId(req.params.id);
      const input = parseInput(createCommentSchema, req.body, 'Invalid request body');
      const comment = await options.commentsService.addComment(auth, ticketId, input.body);
      res.status(201).json({ comment });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
