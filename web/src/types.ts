export type Role = 'admin' | 'agent' | 'viewer';
export type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';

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
