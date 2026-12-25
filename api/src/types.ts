export type Role = 'admin' | 'agent' | 'viewer' | (string & {});
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed' | (string & {});
export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent' | (string & {});

export interface AuthContext {
  userId: string;
  orgId: string;
  orgName: string;
  role: Role;
  email: string;
  name: string;
}

export interface OrganizationRow {
  id: string;
  name: string;
  createdAt: Date;
}

export interface UserRow {
  id: string;
  orgId: string;
  email: string;
  name: string;
  role: Role;
  deactivatedAt: Date | null;
  createdAt: Date;
}

export interface UserLoginRow extends UserRow {
  passwordHash: string;
  orgName: string;
}

export interface SessionWithUserRow {
  tokenHash: string;
  expiresAt: Date;
  userId: string;
  orgId: string;
  orgName: string;
  email: string;
  name: string;
  role: Role;
  deactivatedAt: Date | null;
}

export interface PublicUser {
  id: string;
  orgId: string;
  orgName?: string;
  email: string;
  name: string;
  role: Role;
}

export interface TicketRow {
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
  slaDueAt: Date | null;
  resolutionDueAt: Date | null;
  resolutionSlaMinutes: number | null;
  resolvedAt: Date | null;
  overdueAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface CommentRow {
  id: string;
  orgId: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  body: string;
  createdAt: Date;
}

export type TicketHistoryAction =
  | 'created'
  | 'ticket_edited'
  | 'status_changed'
  | 'priority_changed'
  | 'assignee_changed'
  | 'comment_added'
  | 'sla_overdue';

export interface TicketHistoryRow {
  id: string;
  orgId: string;
  ticketId: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: Role | null;
  action: TicketHistoryAction;
  details: Record<string, unknown>;
  createdAt: Date;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export function toPublicUser(
  user: Pick<UserRow, 'id' | 'orgId' | 'email' | 'name' | 'role'>,
): PublicUser {
  return {
    id: user.id,
    orgId: user.orgId,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}
