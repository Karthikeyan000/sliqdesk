import type pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { EVENTS_CHANNEL } from '../events/events.js';
import { flagOverdueTickets } from './sla.service.js';

function makeMockPool(
  queryImpl: (sql: string, params?: unknown[]) => Promise<{ rows: unknown[] }>,
) {
  const client = {
    query: vi.fn(queryImpl),
    release: vi.fn(),
  };
  const pool = {
    connect: vi.fn(async () => client),
  } as unknown as pg.Pool;
  return { pool, client };
}

describe('flagOverdueTickets', () => {
  it('commits without publishing notifications when no tickets are overdue', async () => {
    const { pool, client } = makeMockPool(async () => ({ rows: [] }));

    const result = await flagOverdueTickets(pool);

    expect(result).toEqual([]);
    const calls = client.query.mock.calls.map(([sql]) => String(sql));
    expect(calls[0]).toBe('BEGIN');
    expect(calls[1]).toContain('UPDATE tickets');
    expect(calls[1]).toContain('resolution_due_at <= now()');
    expect(calls[2]).toBe('COMMIT');
    expect(calls.some((sql) => sql.includes('pg_notify'))).toBe(false);
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('flags overdue tickets atomically and publishes ticket.overdue in the same transaction', async () => {
    const { pool, client } = makeMockPool(async (sql) => {
      if (sql.includes('UPDATE tickets')) {
        return {
          rows: [
            { id: 'ticket-1', org_id: 'org-a' },
            { id: 'ticket-2', org_id: 'org-b' },
          ],
        };
      }
      return { rows: [] };
    });

    const result = await flagOverdueTickets(pool);

    expect(result).toEqual([
      { id: 'ticket-1', orgId: 'org-a' },
      { id: 'ticket-2', orgId: 'org-b' },
    ]);

    const notifyCalls = client.query.mock.calls.filter(([sql]) =>
      String(sql).includes('pg_notify'),
    );
    expect(notifyCalls).toHaveLength(2);
    expect(notifyCalls[0]?.[1]).toEqual([
      EVENTS_CHANNEL,
      JSON.stringify({ type: 'ticket.overdue', orgId: 'org-a', ticketId: 'ticket-1' }),
    ]);
    expect(notifyCalls[1]?.[1]).toEqual([
      EVENTS_CHANNEL,
      JSON.stringify({ type: 'ticket.overdue', orgId: 'org-b', ticketId: 'ticket-2' }),
    ]);
    expect(client.query.mock.calls.at(-1)?.[0]).toBe('COMMIT');
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('rolls back and releases client if query fails', async () => {
    const { pool, client } = makeMockPool(async (sql) => {
      if (sql.includes('UPDATE tickets')) {
        throw new Error('db error');
      }
      return { rows: [] };
    });

    await expect(flagOverdueTickets(pool)).rejects.toThrow('db error');
    expect(client.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
    expect(client.release).toHaveBeenCalledTimes(1);
  });
});
