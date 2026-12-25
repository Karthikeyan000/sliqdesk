import type pg from 'pg';
import { publishEvent } from '../events/events.js';
import { recordTicketHistory } from '../repositories/ticketHistory.repo.js';

export interface FlaggedTicket {
  id: string;
  orgId: string;
}

// Single atomic UPDATE prevents duplicate overdue alerts when restarting or running
// multiple worker instances concurrently, and clears sla_due_at in the same step.
export async function flagOverdueTickets(pool: pg.Pool): Promise<FlaggedTicket[]> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await client.query<{ id: string; org_id: string }>(
      `UPDATE tickets
       SET overdue_at = now(),
           resolution_due_at = NULL,
           updated_at = now()
       WHERE resolution_due_at IS NOT NULL
         AND resolution_due_at <= now()
         AND status NOT IN ('resolved', 'closed')
       RETURNING id, org_id`,
    );

    const flagged: FlaggedTicket[] = [];
    for (const row of result.rows) {
      flagged.push({ id: row.id, orgId: row.org_id });
      await recordTicketHistory(
        row.org_id,
        {
          ticketId: row.id,
          actorId: null,
          action: 'sla_overdue',
          details: {},
        },
        client,
      );
      await publishEvent(client, {
        type: 'ticket.overdue',
        orgId: row.org_id,
        ticketId: row.id,
      });
    }

    await client.query('COMMIT');
    return flagged;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
