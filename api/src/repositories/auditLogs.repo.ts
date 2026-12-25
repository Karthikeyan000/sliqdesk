import type { PaginationMeta, Role } from '../types.js';
import type { Queryable } from './orgs.repo.js';

export type AuditEntityType = 'status' | 'priority' | 'role' | 'member';
export type AuditAction = 'created' | 'updated' | 'deleted';

export interface AuditLogRow {
  id: string;
  orgId: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: Role | null;
  entityType: AuditEntityType;
  entityKey: string;
  action: AuditAction;
  summary: string;
  changes: Record<string, unknown> | null;
  createdAt: Date;
}

export interface InsertAuditLogInput {
  actorId: string | null;
  entityType: AuditEntityType;
  entityKey: string;
  action: AuditAction;
  summary: string;
  changes?: Record<string, unknown> | null;
}

export interface AuditLogsResponse {
  logs: AuditLogRow[];
  pagination: PaginationMeta;
}

interface RawAuditLogRow {
  id: string;
  org_id: string;
  actor_id: string | null;
  actor_name: string | null;
  actor_role: Role | null;
  entity_type: AuditEntityType;
  entity_key: string;
  action: AuditAction;
  summary: string;
  changes: Record<string, unknown> | null;
  created_at: Date;
}

export async function insertAuditLog(
  orgId: string,
  input: InsertAuditLogInput,
  db: Queryable,
): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (org_id, actor_id, entity_type, entity_key, action, summary, changes)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      orgId,
      input.actorId,
      input.entityType,
      input.entityKey,
      input.action,
      input.summary,
      input.changes ? JSON.stringify(input.changes) : null,
    ],
  );
}

export async function listAuditLogs(
  orgId: string,
  options: { entityType?: AuditEntityType; page: number; pageSize: number },
  db: Queryable,
): Promise<AuditLogsResponse> {
  const params: unknown[] = [orgId];
  let where = 'a.org_id = $1';
  if (options.entityType) {
    params.push(options.entityType);
    where += ` AND a.entity_type = $${params.length}`;
  }

  const countResult = await db.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM audit_logs a WHERE ${where}`,
    params,
  );
  const total = Number(countResult.rows[0]?.count ?? '0');
  const offset = (options.page - 1) * options.pageSize;

  const listParams = [...params, options.pageSize, offset];
  const result = await db.query<RawAuditLogRow>(
    `SELECT a.id, a.org_id, a.actor_id, u.name AS actor_name, u.role AS actor_role,
            a.entity_type, a.entity_key, a.action, a.summary, a.changes, a.created_at
     FROM audit_logs a
     LEFT JOIN users u ON u.org_id = a.org_id AND u.id = a.actor_id
     WHERE ${where}
     ORDER BY a.created_at DESC, a.id DESC
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return {
    logs: result.rows.map((row) => ({
      id: row.id,
      orgId: row.org_id,
      actorId: row.actor_id,
      actorName: row.actor_name,
      actorRole: row.actor_role,
      entityType: row.entity_type,
      entityKey: row.entity_key,
      action: row.action,
      summary: row.summary,
      changes: row.changes,
      createdAt: row.created_at,
    })),
    pagination: {
      page: options.page,
      pageSize: options.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / options.pageSize)),
    },
  };
}
