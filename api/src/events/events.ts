import type { Queryable } from '../repositories/orgs.repo.js';

export const EVENTS_CHANNEL = 'sliqdesk_events';

export type DomainEventType =
  | 'ticket.created'
  | 'ticket.updated'
  | 'ticket.overdue'
  | 'comment.created'
  | 'member.updated'
  | 'member.removed'
  | 'session.revoked';

export interface DomainEvent {
  type: DomainEventType;
  orgId: string;
  ticketId?: string;
  commentId?: string;
  userId?: string;
}

// Publishes IDs and event type only inside the same transaction as the write,
// so listeners only receive notifications for committed changes.
export async function publishEvent(db: Queryable, event: DomainEvent): Promise<void> {
  await db.query('SELECT pg_notify($1, $2)', [EVENTS_CHANNEL, JSON.stringify(event)]);
}
