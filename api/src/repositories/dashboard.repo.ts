import type { AuthContext } from '../types.js';
import type { Queryable } from './orgs.repo.js';

export interface DashboardQuery {
  year: number;
  month?: number;
  assigneeId?: string;
}

export interface MonthlyMetric {
  month: number;
  total: number;
  resolved: number;
  resolutionRate: number;
}

export interface AssigneeMetric {
  assigneeId: string | null;
  assigneeName: string;
  total: number;
  open: number;
  closed: number;
  withinSla: number;
  breached: number;
}

export interface SlaMetric {
  withinSla: number;
  breached: number;
  pending: number;
  totalTracked: number;
}

export interface DashboardSummary {
  totalTickets: number;
  openTickets: number;
  closedTickets: number;
  assignedToMe: number;
  openAssignedToMe: number;
  closedByMe: number;
}

export interface DashboardData {
  year: number;
  month: number | null;
  assigneeId: string | null;
  summary: DashboardSummary;
  monthly: MonthlyMetric[];
  sla: SlaMetric;
  assigneePerformance: AssigneeMetric[];
}

export async function getDashboardData(
  actor: AuthContext,
  query: DashboardQuery,
  db: Queryable,
): Promise<DashboardData> {
  const effectiveAssigneeId = actor.role === 'admin' ? (query.assigneeId ?? null) : null;

  const baseConditions: string[] = ['t.org_id = $1', 'EXTRACT(YEAR FROM t.created_at) = $2'];
  const baseParams: unknown[] = [actor.orgId, query.year];

  if (query.month !== undefined) {
    baseParams.push(query.month);
    baseConditions.push(`EXTRACT(MONTH FROM t.created_at) = $${baseParams.length}`);
  }

  if (effectiveAssigneeId !== null) {
    baseParams.push(effectiveAssigneeId);
    baseConditions.push(`t.assignee_id = $${baseParams.length}`);
  }

  const whereClause = baseConditions.join(' AND ');

  const summaryParams = [...baseParams, actor.userId];
  const userIdx = summaryParams.length;

  const summaryResult = await db.query<{
    total_tickets: string;
    open_tickets: string;
    closed_tickets: string;
    assigned_to_me: string;
    open_assigned_to_me: string;
    closed_by_me: string;
    within_sla: string;
    breached_sla: string;
    pending_sla: string;
  }>(
    `SELECT
       count(*)::text AS total_tickets,
       count(*) FILTER (WHERE t.status IN ('open', 'in_progress'))::text AS open_tickets,
       count(*) FILTER (WHERE t.status IN ('resolved', 'closed'))::text AS closed_tickets,
       count(*) FILTER (WHERE t.assignee_id = $${userIdx})::text AS assigned_to_me,
       count(*) FILTER (
         WHERE t.assignee_id = $${userIdx} AND t.status IN ('open', 'in_progress')
       )::text AS open_assigned_to_me,
       count(*) FILTER (
         WHERE t.status = 'closed' AND (
           t.assignee_id = $${userIdx} OR EXISTS (
             SELECT 1 FROM ticket_history h
             WHERE h.org_id = t.org_id
               AND h.ticket_id = t.id
               AND h.action = 'status_changed'
               AND h.details->>'to' = 'closed'
               AND h.actor_id = $${userIdx}
           )
         )
       )::text AS closed_by_me,
       count(*) FILTER (
         WHERE t.status IN ('resolved', 'closed')
           AND t.overdue_at IS NULL
           AND t.updated_at <= COALESCE(
             t.resolution_due_at,
             t.created_at + make_interval(mins => COALESCE(p.resolution_sla_minutes, 60))
           )
       )::text AS within_sla,
       count(*) FILTER (
         WHERE t.overdue_at IS NOT NULL
           OR (
             t.status IN ('resolved', 'closed')
             AND t.updated_at > COALESCE(
               t.resolution_due_at,
               t.created_at + make_interval(mins => COALESCE(p.resolution_sla_minutes, 60))
             )
           )
           OR (
             t.status NOT IN ('resolved', 'closed')
             AND now() > COALESCE(
               t.resolution_due_at,
               t.created_at + make_interval(mins => COALESCE(p.resolution_sla_minutes, 60))
             )
           )
       )::text AS breached_sla,
       count(*) FILTER (
         WHERE t.status NOT IN ('resolved', 'closed')
           AND t.overdue_at IS NULL
           AND now() <= COALESCE(
             t.resolution_due_at,
             t.created_at + make_interval(mins => COALESCE(p.resolution_sla_minutes, 60))
           )
       )::text AS pending_sla
     FROM tickets t
     LEFT JOIN organization_sla_policies p ON p.org_id = t.org_id AND p.priority = t.priority
     WHERE ${whereClause}`,
    summaryParams,
  );

  const s = summaryResult.rows[0];
  const withinSla = Number(s?.within_sla ?? '0');
  const breached = Number(s?.breached_sla ?? '0');
  const pending = Number(s?.pending_sla ?? '0');

  const monthlyConditions: string[] = ['t.org_id = $1', 'EXTRACT(YEAR FROM t.created_at) = $2'];
  const monthlyParams: unknown[] = [actor.orgId, query.year];
  if (effectiveAssigneeId !== null) {
    monthlyParams.push(effectiveAssigneeId);
    monthlyConditions.push(`t.assignee_id = $${monthlyParams.length}`);
  }

  const monthlyResult = await db.query<{
    month: string;
    total: string;
    resolved: string;
  }>(
    `SELECT
       EXTRACT(MONTH FROM t.created_at)::int::text AS month,
       count(*)::text AS total,
       count(*) FILTER (WHERE t.status IN ('resolved', 'closed'))::text AS resolved
     FROM tickets t
     WHERE ${monthlyConditions.join(' AND ')}
     GROUP BY 1
     ORDER BY 1 ASC`,
    monthlyParams,
  );

  const monthlyMap = new Map<number, { total: number; resolved: number }>();
  for (const row of monthlyResult.rows) {
    monthlyMap.set(Number(row.month), {
      total: Number(row.total),
      resolved: Number(row.resolved),
    });
  }

  const monthly: MonthlyMetric[] = Array.from({ length: 12 }, (_, idx) => {
    const m = idx + 1;
    const entry = monthlyMap.get(m) ?? { total: 0, resolved: 0 };
    const resolutionRate = entry.total === 0 ? 0 : Math.round((entry.resolved / entry.total) * 100);
    return {
      month: m,
      total: entry.total,
      resolved: entry.resolved,
      resolutionRate,
    };
  });

  const assigneeResult = await db.query<{
    assignee_id: string | null;
    assignee_name: string | null;
    total: string;
    open: string;
    closed: string;
    within_sla: string;
    breached: string;
  }>(
    `SELECT
       t.assignee_id,
       u.name AS assignee_name,
       count(*)::text AS total,
       count(*) FILTER (WHERE t.status IN ('open', 'in_progress'))::text AS open,
       count(*) FILTER (WHERE t.status IN ('resolved', 'closed'))::text AS closed,
       count(*) FILTER (
         WHERE t.status IN ('resolved', 'closed')
           AND t.overdue_at IS NULL
           AND t.updated_at <= COALESCE(
             t.resolution_due_at,
             t.created_at + make_interval(mins => COALESCE(p.resolution_sla_minutes, 60))
           )
       )::text AS within_sla,
       count(*) FILTER (
         WHERE t.overdue_at IS NOT NULL
           OR (
             t.status IN ('resolved', 'closed')
             AND t.updated_at > COALESCE(
               t.resolution_due_at,
               t.created_at + make_interval(mins => COALESCE(p.resolution_sla_minutes, 60))
             )
           )
           OR (
             t.status NOT IN ('resolved', 'closed')
             AND now() > COALESCE(
               t.resolution_due_at,
               t.created_at + make_interval(mins => COALESCE(p.resolution_sla_minutes, 60))
             )
           )
       )::text AS breached
     FROM tickets t
     LEFT JOIN users u ON u.org_id = t.org_id AND u.id = t.assignee_id
     LEFT JOIN organization_sla_policies p ON p.org_id = t.org_id AND p.priority = t.priority
     WHERE ${whereClause}
     GROUP BY t.assignee_id, u.name
     ORDER BY count(*) DESC, coalesce(u.name, 'Unassigned') ASC`,
    baseParams,
  );

  return {
    year: query.year,
    month: query.month ?? null,
    assigneeId: effectiveAssigneeId,
    summary: {
      totalTickets: Number(s?.total_tickets ?? '0'),
      openTickets: Number(s?.open_tickets ?? '0'),
      closedTickets: Number(s?.closed_tickets ?? '0'),
      assignedToMe: Number(s?.assigned_to_me ?? '0'),
      openAssignedToMe: Number(s?.open_assigned_to_me ?? '0'),
      closedByMe: Number(s?.closed_by_me ?? '0'),
    },
    monthly,
    sla: {
      withinSla,
      breached,
      pending,
      totalTracked: withinSla + breached + pending,
    },
    assigneePerformance: assigneeResult.rows.map((row) => ({
      assigneeId: row.assignee_id,
      assigneeName: row.assignee_name ?? 'Unassigned',
      total: Number(row.total),
      open: Number(row.open),
      closed: Number(row.closed),
      withinSla: Number(row.within_sla),
      breached: Number(row.breached),
    })),
  };
}
