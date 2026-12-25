import type { Role, TicketHistoryAction, TicketHistoryRow } from '../types.js';
import type { Queryable } from './orgs.repo.js';

interface RawTicketHistoryRow {
  id: string;
  org_id: string;
  ticket_id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: Role | null;
  action: TicketHistoryAction;
  details: Record<string, unknown>;
  created_at: Date;
}

function mapHistoryRow(row: RawTicketHistoryRow): TicketHistoryRow {
  return {
    id: row.id,
    orgId: row.org_id,
    ticketId: row.ticket_id,
    actorId: row.actor_id,
    actorName: row.actor_name,
    actorRole: row.actor_role,
    action: row.action,
    details: row.details,
    createdAt: row.created_at,
  };
}

export interface RecordTicketHistoryInput {
  ticketId: string;
  actorId: string | null;
  action: TicketHistoryAction;
  details?: Record<string, unknown>;
}

export async function recordTicketHistory(
  orgId: string,
  input: RecordTicketHistoryInput,
  db: Queryable,
): Promise<void> {
  await db.query(
    `INSERT INTO ticket_history (org_id, ticket_id, actor_id, action, details)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [orgId, input.ticketId, input.actorId, input.action, JSON.stringify(input.details ?? {})],
  );
}

export async function listTicketHistory(
  orgId: string,
  ticketId: string,
  db: Queryable,
): Promise<TicketHistoryRow[]> {
  const result = await db.query<RawTicketHistoryRow>(
    `SELECT h.id, h.org_id, h.ticket_id, h.actor_id,
            u.name AS actor_name, u.role AS actor_role,
            h.action, h.details, h.created_at
     FROM ticket_history h
     LEFT JOIN users u ON u.org_id = h.org_id AND u.id = h.actor_id
     WHERE h.org_id = $1 AND h.ticket_id = $2
     ORDER BY h.created_at ASC, h.id ASC`,
    [orgId, ticketId],
  );
  return result.rows.map(mapHistoryRow);
}
