import type pg from 'pg';
import { AppError } from '../errors.js';
import { publishEvent } from '../events/events.js';
import { canAddComment } from '../permissions.js';
import {
  createComment as createCommentRepo,
  listComments as listCommentsRepo,
} from '../repositories/comments.repo.js';
import {
  listTicketHistory as listTicketHistoryRepo,
  recordTicketHistory,
} from '../repositories/ticketHistory.repo.js';
import {
  clearTicketSlaOnComment,
  findTicketById,
  lockTicketById,
} from '../repositories/tickets.repo.js';
import type { AuthContext, CommentRow, TicketHistoryRow } from '../types.js';

export interface CommentsService {
  listComments(orgId: string, ticketId: string): Promise<CommentRow[]>;
  listHistory(orgId: string, ticketId: string): Promise<TicketHistoryRow[]>;
  addComment(actor: AuthContext, ticketId: string, body: string): Promise<CommentRow>;
}

export function createCommentsService(pool: pg.Pool): CommentsService {
  return {
    async listComments(orgId: string, ticketId: string): Promise<CommentRow[]> {
      const ticket = await findTicketById(orgId, ticketId, pool);
      if (!ticket) {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
      }
      return listCommentsRepo(orgId, ticketId, pool);
    },

    async listHistory(orgId: string, ticketId: string): Promise<TicketHistoryRow[]> {
      const ticket = await findTicketById(orgId, ticketId, pool);
      if (!ticket) {
        throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
      }
      return listTicketHistoryRepo(orgId, ticketId, pool);
    },

    async addComment(actor: AuthContext, ticketId: string, body: string): Promise<CommentRow> {
      if (!canAddComment(actor.role)) {
        throw new AppError(403, 'FORBIDDEN', 'You do not have permission to add comments');
      }

      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const ticket = await lockTicketById(actor.orgId, ticketId, client);
        if (!ticket) {
          throw new AppError(404, 'TICKET_NOT_FOUND', 'Ticket not found');
        }
        if (ticket.status === 'closed') {
          throw new AppError(409, 'TICKET_CLOSED', 'Cannot comment on a closed ticket');
        }

        const comment = await createCommentRepo(actor.orgId, ticketId, actor.userId, body, client);
        // Only Admin/Agent can comment, so every accepted comment clears SLA deadline and overdue flag.
        await clearTicketSlaOnComment(actor.orgId, ticketId, client);
        await recordTicketHistory(
          actor.orgId,
          {
            ticketId,
            actorId: actor.userId,
            action: 'comment_added',
            details: { commentId: comment.id },
          },
          client,
        );
        await publishEvent(client, {
          type: 'comment.created',
          orgId: actor.orgId,
          ticketId,
          commentId: comment.id,
        });
        await client.query('COMMIT');
        return comment;
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }
    },
  };
}
