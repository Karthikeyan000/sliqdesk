import type pg from 'pg';
import { AppError } from '../errors.js';
import { publishEvent } from '../events/events.js';
import { canBeAssignee, canCreateTicket, canUpdateTicket } from '../permissions.js';
import type { Queryable } from '../repositories/orgs.repo.js';
import { getOrgClockStopConfig, getSlaPolicyForPriority } from '../repositories/settings.repo.js';
import { recordTicketHistory } from '../repositories/ticketHistory.repo.js';
import {
  createTicket as createTicketRepo,
  findTicketById,
  listTickets as listTicketsRepo,
  lockTicketById,
  updateOpenTicket,
  type PaginationInput,
  type TicketFilters,
} from '../repositories/tickets.repo.js';
import { findActiveUserById } from '../repositories/users.repo.js';
import { canTransitionStatus, computeSlaOnCreate, computeSlaOnUpdate } from '../tickets.rules.js';
import type {
  AuthContext,
  PaginationMeta,
  TicketPriority,
  TicketRow,
  TicketStatus,
} from '../types.js';

export interface CreateTicketInput {
  title: string;
  description: string;
  priority: TicketPriority;
  assigneeId?: string | null;
}

export interface UpdateTicketInput {
  title?: string;
  description?: string;
  status?: TicketStatus;
  priority?: TicketPriority;
  assigneeId?: string | null;
}

export interface ListTicketsResponse {
  tickets: TicketRow[];
  pagination: PaginationMeta;
}

export interface TicketsService {
  listTickets(
    orgId: string,
    filters: TicketFilters,
    pagination: PaginationInput,
  ): Promise<ListTicketsResponse>;
  getTicket(orgId: string, ticketId: string): Promise<TicketRow>;
  createTicket(actor: AuthContext, input: CreateTicketInput): Promise<TicketRow>;
  updateTicket(actor: AuthContext, ticketId: string, input: UpdateTicketInput): Promise<TicketRow>;
}

async function assertValidAssignee(
  orgId: string,
  assigneeId: string,
  db: Queryable,
): Promise<void> {
  const assignee = await findActiveUserById(orgId, assigneeId, db);
  if (!assignee) {
    throw new AppError(404, 'ASSIGNEE_NOT_FOUND', 'Assignee not found in this organization');
  }
  if (!canBeAssignee(assignee.role)) {
    throw new AppError(400, 'INVALID_ASSIGNEE', 'Viewers cannot be assigned tickets');
  }
}

export function createTicketsService(pool: pg.Pool, slaMinutes: number): TicketsService {
  return {
    async listTickets(
      orgId: string,
      filters: TicketFilters,
      pagination: PaginationInput,
    ): Promise<ListTicketsResponse> {
      const { items, total } = await listTicketsRepo(orgId, filters, pagination, pool);
      const totalPages = Math.max(1, Math.ceil(total / pagination.pageSize));
      return {
        tickets: items,
        pagination: {
          page: pagination.page,
          pageSize: pagination.pageSize,
          total,
          totalPages,
        },
      };
    },

    async getTicket(orgId: string, ticketId: string): Promise<TicketRow> {
      const ticket = await findTicketById(orgId, ticketId, pool);
      if (!ticket) {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
      }
      return ticket;
    },

    async createTicket(actor: AuthContext, input: CreateTicketInput): Promise<TicketRow> {
      if (!canCreateTicket(actor.role)) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to create tickets');
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const assigneeId = input.assigneeId ?? null;
        if (assigneeId !== null) {
          await assertValidAssignee(actor.orgId, assigneeId, client);
        }

        const now = new Date();
        const policy = await getSlaPolicyForPriority(
          actor.orgId,
          input.priority,
          slaMinutes,
          client,
        );
        const slaDueAt = computeSlaOnCreate(input.priority, now, policy.firstResponseSlaMinutes);
        const resolutionDueAt = new Date(now.getTime() + policy.resolutionSlaMinutes * 60 * 1000);
        const ticket = await createTicketRepo(
          actor.orgId,
          {
            title: input.title,
            description: input.description,
            priority: input.priority,
            assigneeId,
            createdBy: actor.userId,
            slaDueAt,
            resolutionDueAt,
          },
          client,
        );
        await recordTicketHistory(
          actor.orgId,
          {
            ticketId: ticket.id,
            actorId: actor.userId,
            action: 'created',
            details: {
              priority: ticket.priority,
              status: ticket.status,
              assigneeName: ticket.assigneeName,
            },
          },
          client,
        );
        await publishEvent(client, {
          type: 'ticket.created',
          orgId: actor.orgId,
          ticketId: ticket.id,
        });
        await client.query('COMMIT');
        return ticket;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },

    async updateTicket(
      actor: AuthContext,
      ticketId: string,
      input: UpdateTicketInput,
    ): Promise<TicketRow> {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const existing = await lockTicketById(actor.orgId, ticketId, client);
        if (!existing) {
          throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
        }

        if (!canUpdateTicket(actor, existing)) {
          throw new AppError(403, 'FORBIDDEN', 'You do not have permission to update this ticket');
        }

        if (existing.status === 'closed') {
          throw new AppError(409, 'TICKET_CLOSED', 'Closed tickets cannot be modified');
        }

        const nextStatus = input.status ?? existing.status;
        if (!canTransitionStatus(existing.status, nextStatus)) {
          throw new AppError(
            409,
            'INVALID_STATUS_TRANSITION',
            `Cannot transition ticket from ${existing.status} to ${nextStatus}`,
          );
        }

        const nextPriority = input.priority ?? existing.priority;
        const nextAssigneeId =
          input.assigneeId !== undefined ? input.assigneeId : existing.assigneeId;

        if (nextAssigneeId !== null && nextAssigneeId !== existing.assigneeId) {
          await assertValidAssignee(actor.orgId, nextAssigneeId, client);
        }

        const [policy, clockStop] = await Promise.all([
          getSlaPolicyForPriority(actor.orgId, nextPriority, slaMinutes, client),
          getOrgClockStopConfig(actor.orgId, client),
        ]);
        const slaDueAt = computeSlaOnUpdate({
          currentStatus: existing.status,
          currentPriority: existing.priority,
          currentSlaDueAt: existing.slaDueAt,
          nextStatus,
          nextPriority,
          now: new Date(),
          slaMinutes: policy.firstResponseSlaMinutes,
          frtStopStatus: clockStop.frtStopStatus,
        });

        const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
        const nextDescription =
          input.description !== undefined ? input.description.trim() : existing.description;

        const statusOrder: Record<string, number> = {
          open: 0,
          in_progress: 1,
          resolved: 2,
          closed: 3,
        };
        const nextStage = statusOrder[nextStatus];
        const stopStage = statusOrder[clockStop.resolutionStopStatus];
        const shouldStopResolution =
          nextStatus === clockStop.resolutionStopStatus ||
          nextStatus === 'resolved' ||
          nextStatus === 'closed' ||
          (nextStage !== undefined && stopStage !== undefined && nextStage >= stopStage);
        const resolutionDueAt = shouldStopResolution ? null : existing.resolutionDueAt;

        const updated = await updateOpenTicket(
          actor.orgId,
          ticketId,
          {
            title: nextTitle,
            description: nextDescription,
            status: nextStatus,
            priority: nextPriority,
            assigneeId: nextAssigneeId,
            slaDueAt,
            resolutionDueAt,
          },
          client,
        );
        if (!updated) {
          throw new AppError(409, 'TICKET_CLOSED', 'Closed tickets cannot be modified');
        }

        if (existing.title !== updated.title || existing.description !== updated.description) {
          await recordTicketHistory(
            actor.orgId,
            {
              ticketId: updated.id,
              actorId: actor.userId,
              action: 'ticket_edited',
              details: {
                titleChanged: existing.title !== updated.title,
                descriptionChanged: existing.description !== updated.description,
              },
            },
            client,
          );
        }

        if (existing.status !== updated.status) {
          await recordTicketHistory(
            actor.orgId,
            {
              ticketId: updated.id,
              actorId: actor.userId,
              action: 'status_changed',
              details: { from: existing.status, to: updated.status },
            },
            client,
          );
        }

        if (existing.priority !== updated.priority) {
          await recordTicketHistory(
            actor.orgId,
            {
              ticketId: updated.id,
              actorId: actor.userId,
              action: 'priority_changed',
              details: { from: existing.priority, to: updated.priority },
            },
            client,
          );
        }

        if (existing.assigneeId !== updated.assigneeId) {
          await recordTicketHistory(
            actor.orgId,
            {
              ticketId: updated.id,
              actorId: actor.userId,
              action: 'assignee_changed',
              details: {
                fromId: existing.assigneeId,
                toId: updated.assigneeId,
                toName: updated.assigneeName,
              },
            },
            client,
          );
        }

        await publishEvent(client, {
          type: 'ticket.updated',
          orgId: actor.orgId,
          ticketId: updated.id,
        });
        await client.query('COMMIT');
        return updated;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}
