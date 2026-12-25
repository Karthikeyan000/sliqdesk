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

interface RawSettingsRow {
  org_id: string;
  first_response_sla_minutes: number;
  resolution_sla_minutes: number;
  updated_at: Date;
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

export async function upsertOrgSettings(
  orgId: string,
  input: UpdateOrgSettingsInput,
  db: Queryable,
): Promise<OrgSettings> {
  const result = await db.query<RawSettingsRow>(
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
  return {
    orgId: row.org_id,
    firstResponseSlaMinutes: row.first_response_sla_minutes,
    resolutionSlaMinutes: row.resolution_sla_minutes,
    updatedAt: row.updated_at,
  };
}
