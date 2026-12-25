import type pg from 'pg';
import type { PaginationMeta, Role } from '../types.js';
import type { Queryable } from './orgs.repo.js';

export interface OrgSettings {
  orgId: string;
  firstResponseSlaMinutes: number;
  resolutionSlaMinutes: number;
  updatedAt: Date;
}

export interface UpdateOrgSettingsInput {
  firstResponseSlaMinutes: number;
  resolutionSlaMinutes: number;
}

export interface OrgSettingsHistoryRow {
  id: string;
  orgId: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: Role | null;
  previousFirstResponseSlaMinutes: number | null;
  firstResponseSlaMinutes: number;
  previousResolutionSlaMinutes: number | null;
  resolutionSlaMinutes: number;
  createdAt: Date;
}

export interface SettingsHistoryResponse {
  history: OrgSettingsHistoryRow[];
  pagination: PaginationMeta;
}

interface RawSettingsRow {
  org_id: string;
  first_response_sla_minutes: number;
  resolution_sla_minutes: number;
  updated_at: Date;
}

interface RawHistoryRow {
  id: string;
  org_id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: Role | null;
  previous_first_response_sla_minutes: number | null;
  first_response_sla_minutes: number;
  previous_resolution_sla_minutes: number | null;
  resolution_sla_minutes: number;
  created_at: Date;
}

const DEFAULT_RESOLUTION_SLA_MINUTES = 60;

export async function getOrgSettings(
  orgId: string,
  defaultFirstResponseMinutes: number,
  db: Queryable,
): Promise<OrgSettings> {
  const result = await db.query<RawSettingsRow>(
    `SELECT org_id, first_response_sla_minutes, resolution_sla_minutes, updated_at
     FROM organization_settings
     WHERE org_id = $1`,
    [orgId],
  );
  const row = result.rows[0];
  if (!row) {
    return {
      orgId,
      firstResponseSlaMinutes: defaultFirstResponseMinutes,
      resolutionSlaMinutes: DEFAULT_RESOLUTION_SLA_MINUTES,
      updatedAt: new Date(),
    };
  }
  return {
    orgId: row.org_id,
    firstResponseSlaMinutes: row.first_response_sla_minutes,
    resolutionSlaMinutes: row.resolution_sla_minutes,
    updatedAt: row.updated_at,
  };
}

export async function updateOrgSettingsWithHistory(
  orgId: string,
  actorId: string,
  input: UpdateOrgSettingsInput,
  defaultFirstResponseMinutes: number,
  pool: pg.Pool,
): Promise<OrgSettings> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevResult = await client.query<{
      first_response_sla_minutes: number;
      resolution_sla_minutes: number;
    }>(
      `SELECT first_response_sla_minutes, resolution_sla_minutes
       FROM organization_settings
       WHERE org_id = $1
       FOR UPDATE`,
      [orgId],
    );
    const prev = prevResult.rows[0];

    const result = await client.query<RawSettingsRow>(
      `INSERT INTO organization_settings (org_id, first_response_sla_minutes, resolution_sla_minutes, updated_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (org_id) DO UPDATE
         SET first_response_sla_minutes = EXCLUDED.first_response_sla_minutes,
             resolution_sla_minutes = EXCLUDED.resolution_sla_minutes,
             updated_at = now()
       RETURNING org_id, first_response_sla_minutes, resolution_sla_minutes, updated_at`,
      [orgId, input.firstResponseSlaMinutes, input.resolutionSlaMinutes],
    );
    const row = result.rows[0];
    if (!row) {
      throw new Error('Failed to save organization settings');
    }

    await client.query(
      `INSERT INTO organization_settings_history (
         org_id,
         actor_id,
         previous_first_response_sla_minutes,
         first_response_sla_minutes,
         previous_resolution_sla_minutes,
         resolution_sla_minutes
       )
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        orgId,
        actorId,
        prev?.first_response_sla_minutes ?? defaultFirstResponseMinutes,
        input.firstResponseSlaMinutes,
        prev?.resolution_sla_minutes ?? DEFAULT_RESOLUTION_SLA_MINUTES,
        input.resolutionSlaMinutes,
      ],
    );

    await client.query('COMMIT');
    return {
      orgId: row.org_id,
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
    `SELECT h.id, h.org_id, h.actor_id,
            u.name AS actor_name, u.role AS actor_role,
            h.previous_first_response_sla_minutes,
            h.first_response_sla_minutes,
            h.previous_resolution_sla_minutes,
            h.resolution_sla_minutes,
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
      actorId: row.actor_id,
      actorName: row.actor_name,
      actorRole: row.actor_role,
      previousFirstResponseSlaMinutes: row.previous_first_response_sla_minutes,
      firstResponseSlaMinutes: row.first_response_sla_minutes,
      previousResolutionSlaMinutes: row.previous_resolution_sla_minutes,
      resolutionSlaMinutes: row.resolution_sla_minutes,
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
