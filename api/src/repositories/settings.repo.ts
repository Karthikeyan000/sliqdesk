import type pg from 'pg';
import type { PaginationMeta, Role, TicketPriority } from '../types.js';
import type { Queryable } from './orgs.repo.js';

export type ClockStopStatus = 'in_progress' | 'resolved' | 'closed' | (string & {});

export interface OrgClockStopConfig {
  frtStopStatus: ClockStopStatus;
  resolutionStopStatus: ClockStopStatus;
}

export interface OrgSlaPolicy {
  orgId: string;
  priority: TicketPriority;
  firstResponseSlaMinutes: number;
  resolutionSlaMinutes: number;
  updatedAt: Date;
}

export interface UpdateOrgSlaPolicyInput {
  firstResponseSlaMinutes: number;
  resolutionSlaMinutes: number;
}

export interface OrgSettingsHistoryRow {
  id: string;
  orgId: string;
  changeType: 'sla_policy' | 'clock_stop';
  priority: TicketPriority | null;
  actorId: string | null;
  actorName: string | null;
  actorRole: Role | null;
  previousFirstResponseSlaMinutes: number | null;
  firstResponseSlaMinutes: number | null;
  previousResolutionSlaMinutes: number | null;
  resolutionSlaMinutes: number | null;
  previousFrtStopStatus: ClockStopStatus | null;
  frtStopStatus: ClockStopStatus | null;
  previousResolutionStopStatus: ClockStopStatus | null;
  resolutionStopStatus: ClockStopStatus | null;
  createdAt: Date;
}

export interface SettingsHistoryResponse {
  history: OrgSettingsHistoryRow[];
  pagination: PaginationMeta;
}

interface RawPolicyRow {
  org_id: string;
  priority: TicketPriority;
  first_response_sla_minutes: number;
  resolution_sla_minutes: number;
  frt_stop_on_in_progress: boolean;
  updated_at: Date;
}

interface RawHistoryRow {
  id: string;
  org_id: string;
  change_type: 'sla_policy' | 'clock_stop';
  priority: TicketPriority | null;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: Role | null;
  previous_first_response_sla_minutes: number | null;
  first_response_sla_minutes: number | null;
  previous_resolution_sla_minutes: number | null;
  resolution_sla_minutes: number | null;
  previous_frt_stop_status: ClockStopStatus | null;
  frt_stop_status: ClockStopStatus | null;
  previous_resolution_stop_status: ClockStopStatus | null;
  resolution_stop_status: ClockStopStatus | null;
  created_at: Date;
}

const PRIORITY_ORDER: TicketPriority[] = ['urgent', 'high', 'medium', 'low'];

const DEFAULT_POLICIES: Record<
  TicketPriority,
  { firstResponseSlaMinutes: number; resolutionSlaMinutes: number }
> = {
  urgent: { firstResponseSlaMinutes: 2, resolutionSlaMinutes: 30 },
  high: { firstResponseSlaMinutes: 5, resolutionSlaMinutes: 60 },
  medium: { firstResponseSlaMinutes: 30, resolutionSlaMinutes: 240 },
  low: { firstResponseSlaMinutes: 60, resolutionSlaMinutes: 480 },
};

export async function getOrgClockStopConfig(
  orgId: string,
  db: Queryable,
): Promise<OrgClockStopConfig> {
  const result = await db.query<{
    frt_stop_status: ClockStopStatus;
    resolution_stop_status: ClockStopStatus;
  }>(
    `SELECT frt_stop_status, resolution_stop_status
     FROM organization_settings
     WHERE org_id = $1`,
    [orgId],
  );
  const row = result.rows[0];
  return {
    frtStopStatus: row?.frt_stop_status ?? 'in_progress',
    resolutionStopStatus: row?.resolution_stop_status ?? 'resolved',
  };
}

export async function updateOrgClockStopConfigWithHistory(
  orgId: string,
  actorId: string,
  input: OrgClockStopConfig,
  pool: pg.Pool,
): Promise<OrgClockStopConfig> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevResult = await client.query<{
      frt_stop_status: ClockStopStatus;
      resolution_stop_status: ClockStopStatus;
    }>(
      `SELECT frt_stop_status, resolution_stop_status
       FROM organization_settings
       WHERE org_id = $1
       FOR UPDATE`,
      [orgId],
    );
    const prev = prevResult.rows[0];
    const prevFrt = prev?.frt_stop_status ?? 'in_progress';
    const prevRes = prev?.resolution_stop_status ?? 'resolved';

    if (prev && prevFrt === input.frtStopStatus && prevRes === input.resolutionStopStatus) {
      await client.query('COMMIT');
      return {
        frtStopStatus: prevFrt,
        resolutionStopStatus: prevRes,
      };
    }

    const result = await client.query<{
      frt_stop_status: ClockStopStatus;
      resolution_stop_status: ClockStopStatus;
    }>(
      `INSERT INTO organization_settings (org_id, frt_stop_status, resolution_stop_status, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (org_id) DO UPDATE
         SET frt_stop_status = EXCLUDED.frt_stop_status,
             resolution_stop_status = EXCLUDED.resolution_stop_status,
             updated_at = now()
       RETURNING frt_stop_status, resolution_stop_status`,
      [orgId, input.frtStopStatus, input.resolutionStopStatus],
    );
    const row = result.rows[0];
    if (!row) {
      throw new Error('Failed to save clock stop configuration');
    }

    await client.query(
      `INSERT INTO organization_settings_history (
         org_id,
         change_type,
         actor_id,
         previous_frt_stop_status,
         frt_stop_status,
         previous_resolution_stop_status,
         resolution_stop_status
       )
       VALUES ($1, 'clock_stop', $2, $3, $4, $5, $6)`,
      [orgId, actorId, prevFrt, input.frtStopStatus, prevRes, input.resolutionStopStatus],
    );

    await client.query('COMMIT');
    return {
      frtStopStatus: row.frt_stop_status,
      resolutionStopStatus: row.resolution_stop_status,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function getOrgSlaPolicies(
  orgId: string,
  defaultHighUrgentFirstResponseMinutes: number,
  db: Queryable,
): Promise<OrgSlaPolicy[]> {
  const result = await db.query<RawPolicyRow>(
    `SELECT org_id, priority, first_response_sla_minutes, resolution_sla_minutes,
            frt_stop_on_in_progress, updated_at
     FROM organization_sla_policies
     WHERE org_id = $1`,
    [orgId],
  );

  const byPriority = new Map<TicketPriority, OrgSlaPolicy>();
  for (const row of result.rows) {
    byPriority.set(row.priority, {
      orgId: row.org_id,
      priority: row.priority,
      firstResponseSlaMinutes: row.first_response_sla_minutes,
      resolutionSlaMinutes: row.resolution_sla_minutes,
      updatedAt: row.updated_at,
    });
  }

  return PRIORITY_ORDER.map((priority) => {
    const existing = byPriority.get(priority);
    if (existing) {
      return existing;
    }
    const fallback = DEFAULT_POLICIES[priority] ?? {
      firstResponseSlaMinutes: 30,
      resolutionSlaMinutes: 240,
    };
    return {
      orgId,
      priority,
      firstResponseSlaMinutes:
        priority === 'urgent'
          ? defaultHighUrgentFirstResponseMinutes
          : fallback.firstResponseSlaMinutes,
      resolutionSlaMinutes: fallback.resolutionSlaMinutes,
      updatedAt: new Date(),
    };
  });
}

export async function getSlaPolicyForPriority(
  orgId: string,
  priority: TicketPriority,
  defaultMinutes: number,
  db: Queryable,
): Promise<{
  firstResponseSlaMinutes: number;
  resolutionSlaMinutes: number;
  frtStopOnInProgress: boolean;
}> {
  const result = await db.query<{
    first_response_sla_minutes: number;
    resolution_sla_minutes: number;
    frt_stop_on_in_progress: boolean;
  }>(
    `SELECT first_response_sla_minutes, resolution_sla_minutes, frt_stop_on_in_progress
     FROM organization_sla_policies
     WHERE org_id = $1 AND priority = $2`,
    [orgId, priority],
  );
  const row = result.rows[0];
  const fallback = DEFAULT_POLICIES[priority] ?? {
    firstResponseSlaMinutes: defaultMinutes,
    resolutionSlaMinutes: 240,
  };
  return {
    firstResponseSlaMinutes:
      row?.first_response_sla_minutes ??
      (priority === 'urgent' ? defaultMinutes : fallback.firstResponseSlaMinutes),
    resolutionSlaMinutes: row?.resolution_sla_minutes ?? fallback.resolutionSlaMinutes,
    frtStopOnInProgress: row?.frt_stop_on_in_progress ?? true,
  };
}

export async function updateOrgSlaPolicyWithHistory(
  orgId: string,
  actorId: string,
  priority: TicketPriority,
  input: UpdateOrgSlaPolicyInput,
  defaultHighUrgentFirstResponseMinutes: number,
  pool: pg.Pool,
): Promise<OrgSlaPolicy> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevResult = await client.query<{
      first_response_sla_minutes: number;
      resolution_sla_minutes: number;
    }>(
      `SELECT first_response_sla_minutes, resolution_sla_minutes
       FROM organization_sla_policies
       WHERE org_id = $1 AND priority = $2
       FOR UPDATE`,
      [orgId, priority],
    );
    const prev = prevResult.rows[0];
    if (
      prev &&
      prev.first_response_sla_minutes === input.firstResponseSlaMinutes &&
      prev.resolution_sla_minutes === input.resolutionSlaMinutes
    ) {
      const existing = await client.query<RawPolicyRow>(
        `SELECT org_id, priority, first_response_sla_minutes, resolution_sla_minutes,
                frt_stop_on_in_progress, updated_at
         FROM organization_sla_policies
         WHERE org_id = $1 AND priority = $2`,
        [orgId, priority],
      );
      await client.query('COMMIT');
      const existingRow = existing.rows[0];
      if (!existingRow) {
        throw new Error('Failed to load existing SLA policy');
      }
      return {
        orgId: existingRow.org_id,
        priority: existingRow.priority,
        firstResponseSlaMinutes: existingRow.first_response_sla_minutes,
        resolutionSlaMinutes: existingRow.resolution_sla_minutes,
        updatedAt: existingRow.updated_at,
      };
    }

    const fallback = DEFAULT_POLICIES[priority] ?? {
      firstResponseSlaMinutes: 30,
      resolutionSlaMinutes: 240,
    };

    const result = await client.query<RawPolicyRow>(
      `INSERT INTO organization_sla_policies (
         org_id, priority, first_response_sla_minutes, resolution_sla_minutes, updated_at
       )
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (org_id, priority) DO UPDATE
         SET first_response_sla_minutes = EXCLUDED.first_response_sla_minutes,
             resolution_sla_minutes = EXCLUDED.resolution_sla_minutes,
             updated_at = now()
       RETURNING org_id, priority, first_response_sla_minutes, resolution_sla_minutes,
                 frt_stop_on_in_progress, updated_at`,
      [orgId, priority, input.firstResponseSlaMinutes, input.resolutionSlaMinutes],
    );
    const row = result.rows[0];
    if (!row) {
      throw new Error('Failed to save SLA policy');
    }

    await client.query(
      `INSERT INTO organization_settings_history (
         org_id,
         priority,
         actor_id,
         previous_first_response_sla_minutes,
         first_response_sla_minutes,
         previous_resolution_sla_minutes,
         resolution_sla_minutes
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        orgId,
        priority,
        actorId,
        prev?.first_response_sla_minutes ??
          (priority === 'urgent'
            ? defaultHighUrgentFirstResponseMinutes
            : fallback.firstResponseSlaMinutes),
        input.firstResponseSlaMinutes,
        prev?.resolution_sla_minutes ?? fallback.resolutionSlaMinutes,
        input.resolutionSlaMinutes,
      ],
    );

    await client.query('COMMIT');
    return {
      orgId: row.org_id,
      priority: row.priority,
      firstResponseSlaMinutes: row.first_response_sla_minutes,
      resolutionSlaMinutes: row.resolution_sla_minutes,
      updatedAt: row.updated_at,
    };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function listOrgSettingsHistory(
  orgId: string,
  pagination: { page: number; pageSize: number },
  db: Queryable,
): Promise<SettingsHistoryResponse> {
  const countResult = await db.query<{ count: string }>(
    'SELECT count(*)::text AS count FROM organization_settings_history WHERE org_id = $1',
    [orgId],
  );
  const total = Number(countResult.rows[0]?.count ?? '0');
  const offset = (pagination.page - 1) * pagination.pageSize;

  const result = await db.query<RawHistoryRow>(
    `SELECT h.id, h.org_id, h.change_type, h.priority, h.actor_id,
            u.name AS actor_name, u.role AS actor_role,
            h.previous_first_response_sla_minutes,
            h.first_response_sla_minutes,
            h.previous_resolution_sla_minutes,
            h.resolution_sla_minutes,
            h.previous_frt_stop_status,
            h.frt_stop_status,
            h.previous_resolution_stop_status,
            h.resolution_stop_status,
            h.created_at
     FROM organization_settings_history h
     LEFT JOIN users u ON u.org_id = h.org_id AND u.id = h.actor_id
     WHERE h.org_id = $1
     ORDER BY h.created_at DESC, h.id DESC
     LIMIT $2 OFFSET $3`,
    [orgId, pagination.pageSize, offset],
  );

  return {
    history: result.rows.map((row) => ({
      id: row.id,
      orgId: row.org_id,
      changeType: row.change_type,
      priority: row.priority,
      actorId: row.actor_id,
      actorName: row.actor_name,
      actorRole: row.actor_role,
      previousFirstResponseSlaMinutes: row.previous_first_response_sla_minutes,
      firstResponseSlaMinutes: row.first_response_sla_minutes,
      previousResolutionSlaMinutes: row.previous_resolution_sla_minutes,
      resolutionSlaMinutes: row.resolution_sla_minutes,
      previousFrtStopStatus: row.previous_frt_stop_status,
      frtStopStatus: row.frt_stop_status,
      previousResolutionStopStatus: row.previous_resolution_stop_status,
      resolutionStopStatus: row.resolution_stop_status,
      createdAt: row.created_at,
    })),
    pagination: {
      page: pagination.page,
      pageSize: pagination.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pagination.pageSize)),
    },
  };
}
