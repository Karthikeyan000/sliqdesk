import type { TicketPriority, TicketRow, TicketStatus } from '../types.js';
import type { Queryable } from './orgs.repo.js';

interface RawTicketRow {
  id: string;
  org_id: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  assignee_id: string | null;
  assignee_name: string | null;
  created_by: string;
  created_by_name: string;
  sla_due_at: Date | null;
  resolution_due_at: Date | null;
  resolution_sla_minutes: number | null;
  resolved_at: Date | null;
  overdue_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function mapTicket(row: RawTicketRow): TicketRow {
  return {
    id: row.id,
    orgId: row.org_id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    assigneeId: row.assignee_id,
    assigneeName: row.assignee_name,
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    slaDueAt: row.sla_due_at,
    resolutionDueAt: row.resolution_due_at,
    resolutionSlaMinutes: row.resolution_sla_minutes,
    resolvedAt: row.resolved_at,
    overdueAt: row.overdue_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const TICKET_SELECT_WITH_NAMES = `
  SELECT t.id, t.org_id, t.title, t.description, t.status, t.priority,
         t.assignee_id, a.name AS assignee_name,
         t.created_by, c.name AS created_by_name,
         t.sla_due_at, t.resolution_due_at,
         COALESCE(p.resolution_sla_minutes, 60) AS resolution_sla_minutes,
         CASE
           WHEN t.status IN ('resolved', 'closed') THEN COALESCE(
             (
               SELECT min(h.created_at)
               FROM ticket_history h
               WHERE h.org_id = t.org_id
                 AND h.ticket_id = t.id
                 AND h.action = 'status_changed'
                 AND h.details->>'to' IN ('resolved', 'closed')
             ),
             t.updated_at
           )
           ELSE NULL
         END AS resolved_at,
         t.overdue_at, t.created_at, t.updated_at
  FROM tickets t
  INNER JOIN users c ON c.org_id = t.org_id AND c.id = t.created_by
  LEFT JOIN users a ON a.org_id = t.org_id AND a.id = t.assignee_id
  LEFT JOIN organization_sla_policies p ON p.org_id = t.org_id AND p.priority = t.priority
`;

export type TicketSortBy = 'createdAt' | 'title' | 'status' | 'priority' | 'assignee' | 'sla';
export type SortDirection = 'asc' | 'desc';

export interface TicketFilters {
  status?: TicketStatus;
  priority?: TicketPriority;
  assigneeId?: string | 'unassigned';
  search?: string;
  sortBy?: TicketSortBy;
  sortDir?: SortDirection;
}

const SORT_EXPRESSIONS: Record<TicketSortBy, string> = {
  createdAt: 't.created_at',
  title: 'lower(t.title)',
  status: 't.status',
  priority:
    "CASE t.priority WHEN 'low' THEN 1 WHEN 'medium' THEN 2 WHEN 'high' THEN 3 WHEN 'urgent' THEN 4 END",
  assignee: "lower(coalesce(a.name, ''))",
  sla: 'coalesce(t.overdue_at, t.sla_due_at)',
};

export interface PaginationInput {
  page: number;
  pageSize: number;
}

export interface ListTicketsResult {
  items: TicketRow[];
  total: number;
}

export async function listTickets(
  orgId: string,
  filters: TicketFilters,
  pagination: PaginationInput,
  db: Queryable,
): Promise<ListTicketsResult> {
  const conditions: string[] = ['t.org_id = $1'];
  const params: unknown[] = [orgId];

  if (filters.status !== undefined) {
    params.push(filters.status);
    conditions.push(`t.status = $${params.length}`);
  }

  if (filters.priority !== undefined) {
    params.push(filters.priority);
    conditions.push(`t.priority = $${params.length}`);
  }

  if (filters.assigneeId === 'unassigned') {
    conditions.push('t.assignee_id IS NULL');
  } else if (filters.assigneeId !== undefined) {
    params.push(filters.assigneeId);
    conditions.push(`t.assignee_id = $${params.length}`);
  }

  const trimmedSearch = filters.search?.trim();
  if (trimmedSearch) {
    params.push(`%${trimmedSearch}%`);
    conditions.push(`(t.title ILIKE $${params.length} OR t.description ILIKE $${params.length})`);
  }

  const whereClause = conditions.join(' AND ');

  const countResult = await db.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM tickets t WHERE ${whereClause}`,
    params,
  );
  const total = Number(countResult.rows[0]?.count ?? '0');

  const sortBy: TicketSortBy = filters.sortBy ?? 'createdAt';
  const sortDir: SortDirection = filters.sortDir ?? 'desc';
  const sortExpr = SORT_EXPRESSIONS[sortBy];
  const sqlDir = sortDir === 'asc' ? 'ASC' : 'DESC';
  const orderBy =
    sortBy === 'sla'
      ? `${sortExpr} ${sqlDir} NULLS LAST, t.id DESC`
      : `${sortExpr} ${sqlDir}, t.id DESC`;

  const offset = (pagination.page - 1) * pagination.pageSize;
  const pageParams = [...params, pagination.pageSize, offset];

  const result = await db.query<RawTicketRow>(
    `${TICKET_SELECT_WITH_NAMES}
     WHERE ${whereClause}
     ORDER BY ${orderBy}
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    pageParams,
  );

  return {
    items: result.rows.map(mapTicket),
    total,
  };
}

export async function findTicketById(
  orgId: string,
  ticketId: string,
  db: Queryable,
): Promise<TicketRow | null> {
  const result = await db.query<RawTicketRow>(
    `${TICKET_SELECT_WITH_NAMES}
     WHERE t.org_id = $1 AND t.id = $2`,
    [orgId, ticketId],
  );
  const row = result.rows[0];
  return row ? mapTicket(row) : null;
}

export interface LockedTicketRow {
  id: string;
  orgId: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string | null;
  slaDueAt: Date | null;
  resolutionDueAt: Date | null;
  overdueAt: Date | null;
}

export async function lockTicketById(
  orgId: string,
  ticketId: string,
  db: Queryable,
): Promise<LockedTicketRow | null> {
  const result = await db.query<{
    id: string;
    org_id: string;
    title: string;
    description: string;
    status: TicketStatus;
    priority: TicketPriority;
    assignee_id: string | null;
    sla_due_at: Date | null;
    resolution_due_at: Date | null;
    overdue_at: Date | null;
  }>(
    `SELECT id, org_id, title, description, status, priority, assignee_id,
            sla_due_at, resolution_due_at, overdue_at
     FROM tickets
     WHERE org_id = $1 AND id = $2
     FOR UPDATE`,
    [orgId, ticketId],
  );
  const row = result.rows[0];
  if (!row) {
    return null;
  }
  return {
    id: row.id,
    orgId: row.org_id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    assigneeId: row.assignee_id,
    slaDueAt: row.sla_due_at,
    resolutionDueAt: row.resolution_due_at,
    overdueAt: row.overdue_at,
  };
}

export interface CreateTicketRecordInput {
  title: string;
  description: string;
  priority: TicketPriority;
  assigneeId: string | null;
  createdBy: string;
  slaDueAt: Date | null;
  resolutionDueAt: Date | null;
}

export async function createTicket(
  orgId: string,
  input: CreateTicketRecordInput,
  db: Queryable,
): Promise<TicketRow> {
  const inserted = await db.query<{ id: string }>(
    `INSERT INTO tickets (org_id, title, description, priority, assignee_id, created_by, sla_due_at, resolution_due_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING id`,
    [
      orgId,
      input.title.trim(),
      input.description.trim(),
      input.priority,
      input.assigneeId,
      input.createdBy,
      input.slaDueAt,
      input.resolutionDueAt,
    ],
  );
  const id = inserted.rows[0]?.id;
  if (!id) {
    throw new Error('Failed to create ticket');
  }
  const ticket = await findTicketById(orgId, id, db);
  if (!ticket) {
    throw new Error('Failed to load created ticket');
  }
  return ticket;
}

export interface UpdateTicketRecordInput {
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string | null;
  slaDueAt: Date | null;
  resolutionDueAt: Date | null;
}

// Guarding status <> 'closed' in the UPDATE condition prevents races where a
// ticket is closed concurrently with another edit request.
export async function updateOpenTicket(
  orgId: string,
  ticketId: string,
  input: UpdateTicketRecordInput,
  db: Queryable,
): Promise<TicketRow | null> {
  const updated = await db.query<{ id: string }>(
    `UPDATE tickets
     SET title = $3,
         description = $4,
         status = $5,
         priority = $6,
         assignee_id = $7,
         sla_due_at = $8,
         resolution_due_at = $9,
         updated_at = now()
     WHERE org_id = $1 AND id = $2 AND status <> 'closed'
     RETURNING id`,
    [
      orgId,
      ticketId,
      input.title.trim(),
      input.description.trim(),
      input.status,
      input.priority,
      input.assigneeId,
      input.slaDueAt,
      input.resolutionDueAt,
    ],
  );
  if ((updated.rowCount ?? 0) === 0) {
    return null;
  }
  return findTicketById(orgId, ticketId, db);
}

export async function clearTicketSlaOnComment(
  orgId: string,
  ticketId: string,
  db: Queryable,
): Promise<void> {
  await db.query(
    `UPDATE tickets
     SET sla_due_at = NULL,
         overdue_at = NULL,
         updated_at = now()
     WHERE org_id = $1 AND id = $2 AND status <> 'closed'`,
    [orgId, ticketId],
  );
}
