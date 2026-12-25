import type pg from 'pg';
import { AppError } from '../errors.js';
import { insertAuditLog } from './auditLogs.repo.js';
import type { Queryable } from './orgs.repo.js';

export const LOOKUP_COLORS = ['slate', 'blue', 'amber', 'green', 'red', 'purple', 'gray'] as const;
export type LookupColor = (typeof LOOKUP_COLORS)[number];
export type LookupKind = 'statuses' | 'priorities' | 'roles';

export interface LookupUsagePlace {
  place: string;
  count: number;
}

export interface OrgStatusItem {
  orgId: string;
  key: string;
  label: string;
  color: LookupColor;
  isClosed: boolean;
  sortOrder: number;
  isSystem: boolean;
  createdAt: Date;
  usageCount: number;
  usagePlaces: LookupUsagePlace[];
}

export interface OrgPriorityItem {
  orgId: string;
  key: string;
  label: string;
  color: LookupColor;
  sortOrder: number;
  isSystem: boolean;
  createdAt: Date;
  usageCount: number;
  usagePlaces: LookupUsagePlace[];
}

export interface OrgRoleItem {
  orgId: string;
  key: string;
  label: string;
  canCreateTickets: boolean;
  canUpdateAnyTicket: boolean;
  canUpdateAssignedTicket: boolean;
  canManageMembers: boolean;
  isSystem: boolean;
  createdAt: Date;
  usageCount: number;
  usagePlaces: LookupUsagePlace[];
}

export interface OrgLookups {
  statuses: OrgStatusItem[];
  priorities: OrgPriorityItem[];
  roles: OrgRoleItem[];
}

const PROTECTED_KEYS: Record<LookupKind, ReadonlySet<string>> = {
  statuses: new Set(['open', 'closed']),
  priorities: new Set([]),
  roles: new Set(['admin']),
};

export function normalizeLookupKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function formatUsageWarning(
  singularLabel: string,
  key: string,
  places: LookupUsagePlace[],
): string {
  const nonZero = places.filter((p) => p.count > 0);
  const parts = nonZero.map((p) => `${p.count} ${p.place}${p.count === 1 ? '' : 's'}`);
  return `Cannot delete ${singularLabel} "${key}" because it is already used in ${parts.join(' and ')}.`;
}

export function isProtectedLookupKey(kind: LookupKind, key: string): boolean {
  return PROTECTED_KEYS[kind].has(key);
}

export async function seedDefaultLookupsForOrg(orgId: string, db: Queryable): Promise<void> {
  await db.query(
    `INSERT INTO org_statuses (org_id, key, label, color, is_closed, sort_order, is_system)
     VALUES
       ($1, 'open', 'Open', 'blue', false, 1, true),
       ($1, 'in_progress', 'In Progress', 'amber', false, 2, true),
       ($1, 'resolved', 'Resolved', 'green', false, 3, true),
       ($1, 'closed', 'Closed', 'gray', true, 4, true)
     ON CONFLICT (org_id, key) DO NOTHING`,
    [orgId],
  );

  await db.query(
    `INSERT INTO org_priorities (org_id, key, label, color, sort_order, is_system)
     VALUES
       ($1, 'low', 'Low', 'gray', 1, true),
       ($1, 'medium', 'Medium', 'purple', 2, true),
       ($1, 'high', 'High', 'amber', 3, true),
       ($1, 'urgent', 'Urgent', 'red', 4, true)
     ON CONFLICT (org_id, key) DO NOTHING`,
    [orgId],
  );

  await db.query(
    `INSERT INTO org_roles (
       org_id, key, label,
       can_create_tickets, can_update_any_ticket, can_update_assigned_ticket, can_manage_members,
       is_system
     )
     VALUES
       ($1, 'admin', 'Admin', true, true, true, true, true),
       ($1, 'agent', 'Agent', true, false, true, false, true),
       ($1, 'viewer', 'Viewer', false, false, false, false, true)
     ON CONFLICT (org_id, key) DO NOTHING`,
    [orgId],
  );
}

interface RawStatusRow {
  org_id: string;
  key: string;
  label: string;
  color: LookupColor;
  is_closed: boolean;
  sort_order: number;
  is_system: boolean;
  created_at: Date;
  ticket_count: string;
  frt_stop_count: string;
  res_stop_count: string;
}

interface RawPriorityRow {
  org_id: string;
  key: string;
  label: string;
  color: LookupColor;
  sort_order: number;
  is_system: boolean;
  created_at: Date;
  ticket_count: string;
  sla_policy_count: string;
}

interface RawRoleRow {
  org_id: string;
  key: string;
  label: string;
  can_create_tickets: boolean;
  can_update_any_ticket: boolean;
  can_update_assigned_ticket: boolean;
  can_manage_members: boolean;
  is_system: boolean;
  created_at: Date;
  user_count: string;
}

function mapStatusRow(row: RawStatusRow): OrgStatusItem {
  const ticketCount = Number(row.ticket_count);
  const stopCount = Number(row.frt_stop_count) + Number(row.res_stop_count);
  const places: LookupUsagePlace[] = [];
  if (ticketCount > 0) places.push({ place: 'ticket', count: ticketCount });
  if (stopCount > 0) places.push({ place: 'SLA clock-stop rule', count: stopCount });
  return {
    orgId: row.org_id,
    key: row.key,
    label: row.label,
    color: row.color,
    isClosed: row.is_closed,
    sortOrder: row.sort_order,
    isSystem: row.is_system,
    createdAt: row.created_at,
    usageCount: ticketCount + stopCount,
    usagePlaces: places,
  };
}

function mapPriorityRow(row: RawPriorityRow): OrgPriorityItem {
  const ticketCount = Number(row.ticket_count);
  const slaPolicyCount = Number(row.sla_policy_count);
  const places: LookupUsagePlace[] = [];
  if (ticketCount > 0) places.push({ place: 'ticket', count: ticketCount });
  if (slaPolicyCount > 0) places.push({ place: 'SLA policy', count: slaPolicyCount });
  return {
    orgId: row.org_id,
    key: row.key,
    label: row.label,
    color: row.color,
    sortOrder: row.sort_order,
    isSystem: row.is_system,
    createdAt: row.created_at,
    usageCount: ticketCount + slaPolicyCount,
    usagePlaces: places,
  };
}

function mapRoleRow(row: RawRoleRow): OrgRoleItem {
  const userCount = Number(row.user_count);
  const places: LookupUsagePlace[] = [];
  if (userCount > 0) places.push({ place: 'member', count: userCount });
  return {
    orgId: row.org_id,
    key: row.key,
    label: row.label,
    canCreateTickets: row.can_create_tickets,
    canUpdateAnyTicket: row.can_update_any_ticket,
    canUpdateAssignedTicket: row.can_update_assigned_ticket,
    canManageMembers: row.can_manage_members,
    isSystem: row.is_system,
    createdAt: row.created_at,
    usageCount: userCount,
    usagePlaces: places,
  };
}

export async function listOrgStatuses(orgId: string, db: Queryable): Promise<OrgStatusItem[]> {
  const result = await db.query<RawStatusRow>(
    `SELECT s.org_id, s.key, s.label, s.color, s.is_closed, s.sort_order, s.is_system, s.created_at,
            (SELECT count(*)::text FROM tickets t WHERE t.org_id = s.org_id AND t.status = s.key) AS ticket_count,
            (SELECT count(*)::text FROM organization_settings os WHERE os.org_id = s.org_id AND os.frt_stop_status = s.key) AS frt_stop_count,
            (SELECT count(*)::text FROM organization_settings os WHERE os.org_id = s.org_id AND os.resolution_stop_status = s.key) AS res_stop_count
     FROM org_statuses s
     WHERE s.org_id = $1
     ORDER BY s.sort_order ASC, s.key ASC`,
    [orgId],
  );
  return result.rows.map(mapStatusRow);
}

export async function listOrgPriorities(orgId: string, db: Queryable): Promise<OrgPriorityItem[]> {
  const result = await db.query<RawPriorityRow>(
    `SELECT p.org_id, p.key, p.label, p.color, p.sort_order, p.is_system, p.created_at,
            (SELECT count(*)::text FROM tickets t WHERE t.org_id = p.org_id AND t.priority = p.key) AS ticket_count,
            (SELECT count(*)::text FROM organization_sla_policies sp WHERE sp.org_id = p.org_id AND sp.priority = p.key) AS sla_policy_count
     FROM org_priorities p
     WHERE p.org_id = $1
     ORDER BY p.sort_order ASC, p.key ASC`,
    [orgId],
  );
  return result.rows.map(mapPriorityRow);
}

export async function listOrgRoles(orgId: string, db: Queryable): Promise<OrgRoleItem[]> {
  const result = await db.query<RawRoleRow>(
    `SELECT r.org_id, r.key, r.label,
            r.can_create_tickets, r.can_update_any_ticket, r.can_update_assigned_ticket, r.can_manage_members,
            r.is_system, r.created_at,
            (SELECT count(*)::text FROM users u WHERE u.org_id = r.org_id AND u.role = r.key AND u.deactivated_at IS NULL) AS user_count
     FROM org_roles r
     WHERE r.org_id = $1
     ORDER BY r.is_system DESC, r.key ASC`,
    [orgId],
  );
  return result.rows.map(mapRoleRow);
}

export async function getOrgLookups(orgId: string, db: Queryable): Promise<OrgLookups> {
  const [statuses, priorities, roles] = await Promise.all([
    listOrgStatuses(orgId, db),
    listOrgPriorities(orgId, db),
    listOrgRoles(orgId, db),
  ]);
  return { statuses, priorities, roles };
}

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

function isForeignKeyViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23503'
  );
}

export async function createOrgStatus(
  orgId: string,
  actorId: string,
  input: { key: string; label: string; color: LookupColor; isClosed: boolean; sortOrder: number },
  pool: pg.Pool,
): Promise<OrgStatusItem> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO org_statuses (org_id, key, label, color, is_closed, sort_order, is_system)
       VALUES ($1, $2, $3, $4, $5, $6, false)`,
      [orgId, input.key, input.label, input.color, input.isClosed, input.sortOrder],
    );
    await insertAuditLog(
      orgId,
      {
        actorId,
        entityType: 'status',
        entityKey: input.key,
        action: 'created',
        summary: `Created status "${input.label}" (${input.key})`,
        changes: { after: input },
      },
      client,
    );
    const items = await listOrgStatuses(orgId, client);
    await client.query('COMMIT');
    const created = items.find((i) => i.key === input.key);
    if (!created) throw new Error('Failed to load created status');
    return created;
  } catch (err) {
    await client.query('ROLLBACK');
    if (isUniqueViolation(err)) {
      throw new AppError(409, 'LOOKUP_EXISTS', `Status "${input.key}" already exists`);
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function updateOrgStatus(
  orgId: string,
  actorId: string,
  key: string,
  input: { label?: string; color?: LookupColor; isClosed?: boolean; sortOrder?: number },
  pool: pg.Pool,
): Promise<OrgStatusItem> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevResult = await client.query<{
      label: string;
      color: LookupColor;
      is_closed: boolean;
      sort_order: number;
    }>(
      `SELECT label, color, is_closed, sort_order FROM org_statuses WHERE org_id = $1 AND key = $2 FOR UPDATE`,
      [orgId, key],
    );
    const prev = prevResult.rows[0];
    if (!prev) {
      throw new AppError(404, 'NOT_FOUND', `Status "${key}" not found`);
    }
    if (key === 'closed' && input.isClosed === false) {
      throw new AppError(409, 'PROTECTED_SYSTEM_ITEM', 'The "closed" status must remain closed');
    }
    const next = {
      label: input.label ?? prev.label,
      color: input.color ?? prev.color,
      isClosed: input.isClosed ?? prev.is_closed,
      sortOrder: input.sortOrder ?? prev.sort_order,
    };
    if (
      next.label !== prev.label ||
      next.color !== prev.color ||
      next.isClosed !== prev.is_closed ||
      next.sortOrder !== prev.sort_order
    ) {
      await client.query(
        `UPDATE org_statuses SET label = $3, color = $4, is_closed = $5, sort_order = $6
         WHERE org_id = $1 AND key = $2`,
        [orgId, key, next.label, next.color, next.isClosed, next.sortOrder],
      );
      await insertAuditLog(
        orgId,
        {
          actorId,
          entityType: 'status',
          entityKey: key,
          action: 'updated',
          summary: `Updated status "${next.label}" (${key})`,
          changes: {
            before: {
              label: prev.label,
              color: prev.color,
              isClosed: prev.is_closed,
              sortOrder: prev.sort_order,
            },
            after: next,
          },
        },
        client,
      );
    }
    const items = await listOrgStatuses(orgId, client);
    await client.query('COMMIT');
    const updated = items.find((i) => i.key === key);
    if (!updated) throw new Error('Failed to load updated status');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteOrgStatus(
  orgId: string,
  actorId: string,
  key: string,
  pool: pg.Pool,
): Promise<void> {
  if (isProtectedLookupKey('statuses', key)) {
    throw new AppError(
      409,
      'PROTECTED_SYSTEM_ITEM',
      `Status "${key}" is a core workflow status and cannot be deleted.`,
    );
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const items = await listOrgStatuses(orgId, client);
    const existing = items.find((i) => i.key === key);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Status "${key}" not found`);
    }
    if (existing.usageCount > 0) {
      throw new AppError(
        409,
        'LOOKUP_IN_USE',
        formatUsageWarning('status', key, existing.usagePlaces),
        { usagePlaces: existing.usagePlaces, usageCount: existing.usageCount },
      );
    }
    await client.query(`DELETE FROM org_statuses WHERE org_id = $1 AND key = $2`, [orgId, key]);
    await insertAuditLog(
      orgId,
      {
        actorId,
        entityType: 'status',
        entityKey: key,
        action: 'deleted',
        summary: `Deleted status "${existing.label}" (${key})`,
        changes: { before: { label: existing.label, color: existing.color } },
      },
      client,
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (isForeignKeyViolation(err)) {
      throw new AppError(
        409,
        'LOOKUP_IN_USE',
        `Cannot delete status "${key}" because it is currently in use.`,
      );
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function createOrgPriority(
  orgId: string,
  actorId: string,
  input: { key: string; label: string; color: LookupColor; sortOrder: number },
  pool: pg.Pool,
): Promise<OrgPriorityItem> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO org_priorities (org_id, key, label, color, sort_order, is_system)
       VALUES ($1, $2, $3, $4, $5, false)`,
      [orgId, input.key, input.label, input.color, input.sortOrder],
    );
    await insertAuditLog(
      orgId,
      {
        actorId,
        entityType: 'priority',
        entityKey: input.key,
        action: 'created',
        summary: `Created priority "${input.label}" (${input.key})`,
        changes: { after: input },
      },
      client,
    );
    const items = await listOrgPriorities(orgId, client);
    await client.query('COMMIT');
    const created = items.find((i) => i.key === input.key);
    if (!created) throw new Error('Failed to load created priority');
    return created;
  } catch (err) {
    await client.query('ROLLBACK');
    if (isUniqueViolation(err)) {
      throw new AppError(409, 'LOOKUP_EXISTS', `Priority "${input.key}" already exists`);
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function updateOrgPriority(
  orgId: string,
  actorId: string,
  key: string,
  input: { label?: string; color?: LookupColor; sortOrder?: number },
  pool: pg.Pool,
): Promise<OrgPriorityItem> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevResult = await client.query<{
      label: string;
      color: LookupColor;
      sort_order: number;
    }>(
      `SELECT label, color, sort_order FROM org_priorities WHERE org_id = $1 AND key = $2 FOR UPDATE`,
      [orgId, key],
    );
    const prev = prevResult.rows[0];
    if (!prev) {
      throw new AppError(404, 'NOT_FOUND', `Priority "${key}" not found`);
    }
    const next = {
      label: input.label ?? prev.label,
      color: input.color ?? prev.color,
      sortOrder: input.sortOrder ?? prev.sort_order,
    };
    if (
      next.label !== prev.label ||
      next.color !== prev.color ||
      next.sortOrder !== prev.sort_order
    ) {
      await client.query(
        `UPDATE org_priorities SET label = $3, color = $4, sort_order = $5
         WHERE org_id = $1 AND key = $2`,
        [orgId, key, next.label, next.color, next.sortOrder],
      );
      await insertAuditLog(
        orgId,
        {
          actorId,
          entityType: 'priority',
          entityKey: key,
          action: 'updated',
          summary: `Updated priority "${next.label}" (${key})`,
          changes: {
            before: { label: prev.label, color: prev.color, sortOrder: prev.sort_order },
            after: next,
          },
        },
        client,
      );
    }
    const items = await listOrgPriorities(orgId, client);
    await client.query('COMMIT');
    const updated = items.find((i) => i.key === key);
    if (!updated) throw new Error('Failed to load updated priority');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteOrgPriority(
  orgId: string,
  actorId: string,
  key: string,
  pool: pg.Pool,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const items = await listOrgPriorities(orgId, client);
    const existing = items.find((i) => i.key === key);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Priority "${key}" not found`);
    }
    if (existing.usageCount > 0) {
      throw new AppError(
        409,
        'LOOKUP_IN_USE',
        formatUsageWarning('priority', key, existing.usagePlaces),
        { usagePlaces: existing.usagePlaces, usageCount: existing.usageCount },
      );
    }
    await client.query(`DELETE FROM org_priorities WHERE org_id = $1 AND key = $2`, [orgId, key]);
    await insertAuditLog(
      orgId,
      {
        actorId,
        entityType: 'priority',
        entityKey: key,
        action: 'deleted',
        summary: `Deleted priority "${existing.label}" (${key})`,
        changes: { before: { label: existing.label, color: existing.color } },
      },
      client,
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (isForeignKeyViolation(err)) {
      throw new AppError(
        409,
        'LOOKUP_IN_USE',
        `Cannot delete priority "${key}" because it is currently in use.`,
      );
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function createOrgRole(
  orgId: string,
  actorId: string,
  input: {
    key: string;
    label: string;
    canCreateTickets: boolean;
    canUpdateAnyTicket: boolean;
    canUpdateAssignedTicket: boolean;
    canManageMembers: boolean;
  },
  pool: pg.Pool,
): Promise<OrgRoleItem> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO org_roles (
         org_id, key, label,
         can_create_tickets, can_update_any_ticket, can_update_assigned_ticket, can_manage_members,
         is_system
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, false)`,
      [
        orgId,
        input.key,
        input.label,
        input.canCreateTickets,
        input.canUpdateAnyTicket,
        input.canUpdateAssignedTicket,
        input.canManageMembers,
      ],
    );
    await insertAuditLog(
      orgId,
      {
        actorId,
        entityType: 'role',
        entityKey: input.key,
        action: 'created',
        summary: `Created role "${input.label}" (${input.key})`,
        changes: { after: input },
      },
      client,
    );
    const items = await listOrgRoles(orgId, client);
    await client.query('COMMIT');
    const created = items.find((i) => i.key === input.key);
    if (!created) throw new Error('Failed to load created role');
    return created;
  } catch (err) {
    await client.query('ROLLBACK');
    if (isUniqueViolation(err)) {
      throw new AppError(409, 'LOOKUP_EXISTS', `Role "${input.key}" already exists`);
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function updateOrgRole(
  orgId: string,
  actorId: string,
  key: string,
  input: {
    label?: string;
    canCreateTickets?: boolean;
    canUpdateAnyTicket?: boolean;
    canUpdateAssignedTicket?: boolean;
    canManageMembers?: boolean;
  },
  pool: pg.Pool,
): Promise<OrgRoleItem> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const prevResult = await client.query<{
      label: string;
      can_create_tickets: boolean;
      can_update_any_ticket: boolean;
      can_update_assigned_ticket: boolean;
      can_manage_members: boolean;
    }>(
      `SELECT label, can_create_tickets, can_update_any_ticket, can_update_assigned_ticket, can_manage_members
       FROM org_roles WHERE org_id = $1 AND key = $2 FOR UPDATE`,
      [orgId, key],
    );
    const prev = prevResult.rows[0];
    if (!prev) {
      throw new AppError(404, 'NOT_FOUND', `Role "${key}" not found`);
    }
    if (key === 'admin' && input.canManageMembers === false) {
      throw new AppError(
        409,
        'PROTECTED_SYSTEM_ITEM',
        'The "admin" role must keep member management permission.',
      );
    }
    const next = {
      label: input.label ?? prev.label,
      canCreateTickets: input.canCreateTickets ?? prev.can_create_tickets,
      canUpdateAnyTicket: input.canUpdateAnyTicket ?? prev.can_update_any_ticket,
      canUpdateAssignedTicket: input.canUpdateAssignedTicket ?? prev.can_update_assigned_ticket,
      canManageMembers: input.canManageMembers ?? prev.can_manage_members,
    };
    const changed =
      next.label !== prev.label ||
      next.canCreateTickets !== prev.can_create_tickets ||
      next.canUpdateAnyTicket !== prev.can_update_any_ticket ||
      next.canUpdateAssignedTicket !== prev.can_update_assigned_ticket ||
      next.canManageMembers !== prev.can_manage_members;
    if (changed) {
      await client.query(
        `UPDATE org_roles
         SET label = $3,
             can_create_tickets = $4,
             can_update_any_ticket = $5,
             can_update_assigned_ticket = $6,
             can_manage_members = $7
         WHERE org_id = $1 AND key = $2`,
        [
          orgId,
          key,
          next.label,
          next.canCreateTickets,
          next.canUpdateAnyTicket,
          next.canUpdateAssignedTicket,
          next.canManageMembers,
        ],
      );
      await insertAuditLog(
        orgId,
        {
          actorId,
          entityType: 'role',
          entityKey: key,
          action: 'updated',
          summary: `Updated role "${next.label}" (${key})`,
          changes: {
            before: {
              label: prev.label,
              canCreateTickets: prev.can_create_tickets,
              canUpdateAnyTicket: prev.can_update_any_ticket,
              canUpdateAssignedTicket: prev.can_update_assigned_ticket,
              canManageMembers: prev.can_manage_members,
            },
            after: next,
          },
        },
        client,
      );
    }
    const items = await listOrgRoles(orgId, client);
    await client.query('COMMIT');
    const updated = items.find((i) => i.key === key);
    if (!updated) throw new Error('Failed to load updated role');
    return updated;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export async function deleteOrgRole(
  orgId: string,
  actorId: string,
  key: string,
  pool: pg.Pool,
): Promise<void> {
  if (isProtectedLookupKey('roles', key)) {
    throw new AppError(
      409,
      'PROTECTED_SYSTEM_ITEM',
      `Role "${key}" is a core role and cannot be deleted.`,
    );
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const items = await listOrgRoles(orgId, client);
    const existing = items.find((i) => i.key === key);
    if (!existing) {
      throw new AppError(404, 'NOT_FOUND', `Role "${key}" not found`);
    }
    if (existing.usageCount > 0) {
      throw new AppError(
        409,
        'LOOKUP_IN_USE',
        formatUsageWarning('role', key, existing.usagePlaces),
        { usagePlaces: existing.usagePlaces, usageCount: existing.usageCount },
      );
    }
    // Check deactivated users too because FK restricts deletion.
    const anyUserRes = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM users WHERE org_id = $1 AND role = $2`,
      [orgId, key],
    );
    const totalUserCount = Number(anyUserRes.rows[0]?.count ?? '0');
    if (totalUserCount > 0) {
      throw new AppError(
        409,
        'LOOKUP_IN_USE',
        formatUsageWarning('role', key, [{ place: 'member record', count: totalUserCount }]),
        {
          usagePlaces: [{ place: 'member record', count: totalUserCount }],
          usageCount: totalUserCount,
        },
      );
    }
    await client.query(`DELETE FROM org_roles WHERE org_id = $1 AND key = $2`, [orgId, key]);
    await insertAuditLog(
      orgId,
      {
        actorId,
        entityType: 'role',
        entityKey: key,
        action: 'deleted',
        summary: `Deleted role "${existing.label}" (${key})`,
        changes: { before: { label: existing.label } },
      },
      client,
    );
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    if (isForeignKeyViolation(err)) {
      throw new AppError(
        409,
        'LOOKUP_IN_USE',
        `Cannot delete role "${key}" because it is currently in use.`,
      );
    }
    throw err;
  } finally {
    client.release();
  }
}
