import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { SESSION_COOKIE_NAME } from '../auth/tokens.js';
import { AppError } from '../errors.js';
import { createLogger } from '../logger.js';
import type { AuthService } from '../services/auth.service.js';
import type { CommentsService } from '../services/comments.service.js';
import type { TicketsService } from '../services/tickets.service.js';
import type { Role, TicketRow } from '../types.js';

const silentLogger = createLogger('silent');
const CORS_ORIGIN = 'http://localhost:8080';
const ORG_A = '11111111-1111-1111-1111-111111111111';
const USER_ID = '22222222-2222-2222-2222-222222222222';
const TICKET_ID = '33333333-3333-3333-3333-333333333333';
const OTHER_ORG_TICKET_ID = '44444444-4444-4444-4444-444444444444';
const COMMENT_ID = '55555555-5555-5555-5555-555555555555';

const sampleTicket: TicketRow = {
  id: TICKET_ID,
  orgId: ORG_A,
  title: 'Login broken',
  description: 'Users cannot sign in',
  status: 'open',
  priority: 'high',
  assigneeId: null,
  assigneeName: null,
  createdBy: USER_ID,
  createdByName: 'Alice',
  slaDueAt: new Date('2026-01-01T10:02:00.000Z'),
  resolutionDueAt: new Date('2026-01-01T11:00:00.000Z'),
  resolutionSlaMinutes: 60,
  resolvedAt: null,
  overdueAt: null,
  createdAt: new Date('2026-01-01T10:00:00.000Z'),
  updatedAt: new Date('2026-01-01T10:00:00.000Z'),
};

function makeAuthService(roleByToken: Record<string, Role>): AuthService {
  return {
    signup: vi.fn(),
    login: vi.fn(),
    logout: vi.fn(),
    authenticate: vi.fn(async (token) => {
      if (!token || !(token in roleByToken)) {
        return null;
      }
      return {
        userId: USER_ID,
        orgId: ORG_A,
        orgName: 'Org A',
        role: roleByToken[token] as Role,
        email: 'user@org-a.example',
        name: 'Alice',
      };
    }),
  };
}

function makeTicketsService(overrides: Partial<TicketsService> = {}): TicketsService {
  return {
    listTickets: vi.fn(async (_orgId, _filters, pagination) => ({
      tickets: [sampleTicket],
      pagination: {
        page: pagination.page,
        pageSize: pagination.pageSize,
        total: 1,
        totalPages: 1,
      },
    })),
    getTicket: vi.fn(async (_orgId, ticketId) => {
      if (ticketId === OTHER_ORG_TICKET_ID) {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
      }
      return sampleTicket;
    }),
    createTicket: vi.fn(async (_actor, input) => ({
      ...sampleTicket,
      title: input.title,
      description: input.description,
      priority: input.priority,
    })),
    updateTicket: vi.fn(async (_actor, ticketId, input) => {
      if (ticketId === OTHER_ORG_TICKET_ID) {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
      }
      return {
        ...sampleTicket,
        status: input.status ?? sampleTicket.status,
        priority: input.priority ?? sampleTicket.priority,
      };
    }),
    ...overrides,
  };
}

function makeCommentsService(overrides: Partial<CommentsService> = {}): CommentsService {
  return {
    listComments: vi.fn(async (_orgId, ticketId) => {
      if (ticketId === OTHER_ORG_TICKET_ID) {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
      }
      return [
        {
          id: COMMENT_ID,
          orgId: ORG_A,
          ticketId,
          authorId: USER_ID,
          authorName: 'Alice',
          authorRole: 'agent',
          body: 'Investigating now',
          createdAt: new Date('2026-01-01T10:01:00.000Z'),
        },
      ];
    }),
    listHistory: vi.fn(async (_orgId, ticketId) => {
      if (ticketId === OTHER_ORG_TICKET_ID) {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
      }
      return [
        {
          id: '66666666-6666-6666-6666-666666666666',
          orgId: ORG_A,
          ticketId,
          actorId: USER_ID,
          actorName: 'Alice',
          actorRole: 'agent',
          action: 'created',
          details: { priority: 'high', status: 'open' },
          createdAt: new Date('2026-01-01T10:00:00.000Z'),
        },
      ];
    }),
    addComment: vi.fn(async (actor, ticketId, body) => {
      if (ticketId === OTHER_ORG_TICKET_ID) {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
      }
      return {
        id: COMMENT_ID,
        orgId: actor.orgId,
        ticketId,
        authorId: actor.userId,
        authorName: actor.name,
        authorRole: actor.role,
        body,
        createdAt: new Date('2026-01-01T10:01:00.000Z'),
      };
    }),
    ...overrides,
  };
}

describe('tickets and comments routes', () => {
  const authService = makeAuthService({
    'admin-token': 'admin',
    'agent-token': 'agent',
    'viewer-token': 'viewer',
  });

  it('returns 401 when unauthenticated', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      tickets: {
        authService,
        ticketsService: makeTicketsService(),
        commentsService: makeCommentsService(),
      },
    });

    expect((await request(app).get('/api/tickets')).status).toBe(401);
  });

  it('enforces Viewer read-only access on tickets and comments', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      tickets: {
        authService,
        ticketsService: makeTicketsService({
          updateTicket: vi.fn(async () => {
            throw new AppError(
              403,
              'FORBIDDEN',
              'You do not have permission to update this ticket',
            );
          }),
        }),
        commentsService: makeCommentsService(),
      },
    });
    const cookie = `${SESSION_COOKIE_NAME}=viewer-token`;

    expect((await request(app).get('/api/tickets').set('Cookie', cookie)).status).toBe(200);
    expect((await request(app).get(`/api/tickets/${TICKET_ID}`).set('Cookie', cookie)).status).toBe(
      200,
    );
    expect(
      (await request(app).get(`/api/tickets/${TICKET_ID}/comments`).set('Cookie', cookie)).status,
    ).toBe(200);
    expect(
      (await request(app).get(`/api/tickets/${TICKET_ID}/history`).set('Cookie', cookie)).status,
    ).toBe(200);

    expect(
      (
        await request(app)
          .post('/api/tickets')
          .set('Origin', CORS_ORIGIN)
          .set('Cookie', cookie)
          .send({ title: 'Test', description: 'Body', priority: 'low' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .patch(`/api/tickets/${TICKET_ID}`)
          .set('Origin', CORS_ORIGIN)
          .set('Cookie', cookie)
          .send({ status: 'in_progress' })
      ).status,
    ).toBe(403);

    expect(
      (
        await request(app)
          .post(`/api/tickets/${TICKET_ID}/comments`)
          .set('Origin', CORS_ORIGIN)
          .set('Cookie', cookie)
          .send({ body: 'Should fail' })
      ).status,
    ).toBe(403);
  });

  it('passes filters and pagination scoped to session orgId and caps pageSize at 100', async () => {
    const ticketsService = makeTicketsService();
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      tickets: { authService, ticketsService, commentsService: makeCommentsService() },
    });
    const cookie = `${SESSION_COOKIE_NAME}=agent-token`;

    const okRes = await request(app)
      .get(
        '/api/tickets?status=open&priority=high&assigneeId=unassigned&search=login&sortBy=priority&sortDir=desc&page=2&pageSize=10',
      )
      .set('Cookie', cookie);
    expect(okRes.status).toBe(200);
    expect(ticketsService.listTickets).toHaveBeenCalledWith(
      ORG_A,
      {
        status: 'open',
        priority: 'high',
        assigneeId: 'unassigned',
        search: 'login',
        sortBy: 'priority',
        sortDir: 'desc',
      },
      { page: 2, pageSize: 10 },
    );

    const tooBig = await request(app).get('/api/tickets?pageSize=101').set('Cookie', cookie);
    expect(tooBig.status).toBe(400);
    expect(tooBig.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 for cross-org ticket and comment access', async () => {
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      tickets: {
        authService,
        ticketsService: makeTicketsService(),
        commentsService: makeCommentsService(),
      },
    });
    const cookie = `${SESSION_COOKIE_NAME}=admin-token`;

    expect(
      (await request(app).get(`/api/tickets/${OTHER_ORG_TICKET_ID}`).set('Cookie', cookie)).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch(`/api/tickets/${OTHER_ORG_TICKET_ID}`)
          .set('Origin', CORS_ORIGIN)
          .set('Cookie', cookie)
          .send({ status: 'resolved' })
      ).status,
    ).toBe(404);
    expect(
      (await request(app).get(`/api/tickets/${OTHER_ORG_TICKET_ID}/comments`).set('Cookie', cookie))
        .status,
    ).toBe(404);
    expect(
      (await request(app).get(`/api/tickets/${OTHER_ORG_TICKET_ID}/history`).set('Cookie', cookie))
        .status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/tickets/${OTHER_ORG_TICKET_ID}/comments`)
          .set('Origin', CORS_ORIGIN)
          .set('Cookie', cookie)
          .send({ body: 'Hi' })
      ).status,
    ).toBe(404);
  });

  it('rejects empty PATCH body and surfaces 409 for closed ticket / invalid transition', async () => {
    const ticketsService = makeTicketsService({
      updateTicket: vi.fn(async () => {
        throw new AppError(409, 'TICKET_CLOSED', 'Closed tickets cannot be modified');
      }),
    });
    const app = createApp({
      logger: silentLogger,
      checkHealth: async () => undefined,
      corsOrigin: CORS_ORIGIN,
      tickets: { authService, ticketsService, commentsService: makeCommentsService() },
    });
    const cookie = `${SESSION_COOKIE_NAME}=agent-token`;

    const emptyPatch = await request(app)
      .patch(`/api/tickets/${TICKET_ID}`)
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({});
    expect(emptyPatch.status).toBe(400);

    const closedPatch = await request(app)
      .patch(`/api/tickets/${TICKET_ID}`)
      .set('Origin', CORS_ORIGIN)
      .set('Cookie', cookie)
      .send({ status: 'open' });
    expect(closedPatch.status).toBe(409);
    expect(closedPatch.body.error.code).toBe('TICKET_CLOSED');
  });
});
