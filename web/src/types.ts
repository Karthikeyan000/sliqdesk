export type Role = 'admin' | 'agent' | 'viewer' | (string & {});
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed' | (string & {});
export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent' | (string & {});

export type LookupColor = 'slate' | 'blue' | 'amber' | 'green' | 'red' | 'purple' | 'gray';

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
  createdAt: string;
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
  createdAt: string;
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
  createdAt: string;
  usageCount: number;
  usagePlaces: LookupUsagePlace[];
}

export interface OrgLookups {
  statuses: OrgStatusItem[];
  priorities: OrgPriorityItem[];
  roles: OrgRoleItem[];
}

export type AuditEntityType = 'status' | 'priority' | 'role' | 'member';

export interface AuditLogItem {
  id: string;
  orgId: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: Role | null;
  entityType: AuditEntityType;
  entityKey: string;
  action: 'created' | 'updated' | 'deleted';
  summary: string;
  changes: Record<string, unknown> | null;
  createdAt: string;
}

export interface User {
  id: string;
  orgId: string;
  orgName?: string;
  email: string;
  name: string;
  role: Role;
}

export interface Ticket {
  id: string;
  orgId: string;
  title: string;
  description: string;
  status: TicketStatus;
  priority: TicketPriority;
  assigneeId: string | null;
  assigneeName: string | null;
  createdBy: string;
  createdByName: string;
  slaDueAt: string | null;
  resolutionDueAt: string | null;
  resolutionSlaMinutes: number | null;
  resolvedAt: string | null;
  overdueAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CommentItem {
  id: string;
  orgId: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  body: string;
  createdAt: string;
}

export type TicketHistoryAction =
  | 'created'
  | 'ticket_edited'
  | 'status_changed'
  | 'priority_changed'
  | 'assignee_changed'
  | 'comment_added'
  | 'sla_overdue';

export interface TicketHistoryItem {
  id: string;
  orgId: string;
  ticketId: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: Role | null;
  action: TicketHistoryAction;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface SseEventPayload {
  type: string;
  ticketId?: string;
  commentId?: string;
  userId?: string;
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

export type ClockStopStatus = 'in_progress' | 'resolved' | 'closed';

export interface OrgClockStopConfig {
  frtStopStatus: ClockStopStatus;
  resolutionStopStatus: ClockStopStatus;
}

export interface OrgSlaPolicy {
  orgId: string;
  priority: TicketPriority;
  firstResponseSlaMinutes: number;
  resolutionSlaMinutes: number;
  updatedAt: string;
}

export interface OrgSettingsHistoryItem {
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
  createdAt: string;
}

export interface DashboardData {
  year: number;
  month: number | null;
  assigneeId: string | null;
  summary: {
    totalTickets: number;
    openTickets: number;
    closedTickets: number;
    assignedToMe: number;
    openAssignedToMe: number;
    closedByMe: number;
  };
  monthly: MonthlyMetric[];
  sla: {
    withinSla: number;
    breached: number;
    pending: number;
    totalTracked: number;
  };
  assigneePerformance: AssigneeMetric[];
}
