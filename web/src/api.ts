import type {
  CommentItem,
  DashboardData,
  OrgClockStopConfig,
  OrgSettingsHistoryItem,
  OrgSlaPolicy,
  PaginationMeta,
  Role,
  Ticket,
  TicketHistoryItem,
  TicketPriority,
  TicketStatus,
  User,
} from './types';

interface ApiErrorShape {
  error?: {
    code?: string;
    message?: string;
  };
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const body = (await res.json().catch(() => null)) as T | ApiErrorShape | null;

  if (!res.ok) {
    const errObj = (body as ApiErrorShape | null)?.error;
    throw new ApiError(
      res.status,
      errObj?.code ?? 'REQUEST_FAILED',
      errObj?.message ?? `Request failed (${res.status})`,
    );
  }

  return body as T;
}

export interface TicketFiltersQuery {
  status?: TicketStatus;
  priority?: TicketPriority;
  assigneeId?: string;
  search?: string;
  sortBy?: 'createdAt' | 'title' | 'status' | 'priority' | 'assignee' | 'sla';
  sortDir?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export const api = {
  me(): Promise<{ user: User }> {
    return request('/api/auth/me');
  },
  signup(input: {
    orgName: string;
    name: string;
    email: string;
    password: string;
  }): Promise<{ user: User }> {
    return request('/api/auth/signup', { method: 'POST', body: JSON.stringify(input) });
  },
  login(input: { email: string; password: string }): Promise<{ user: User }> {
    return request('/api/auth/login', { method: 'POST', body: JSON.stringify(input) });
  },
  logout(): Promise<void> {
    return request('/api/auth/logout', { method: 'POST' });
  },
  listMembers(): Promise<{ members: User[] }> {
    return request('/api/members');
  },
  addMember(input: {
    name: string;
    email: string;
    role: Role;
    password: string;
  }): Promise<{ member: User }> {
    return request('/api/members', { method: 'POST', body: JSON.stringify(input) });
  },
  updateMemberRole(id: string, role: Role): Promise<{ member: User }> {
    return request(`/api/members/${id}`, { method: 'PATCH', body: JSON.stringify({ role }) });
  },
  removeMember(id: string): Promise<void> {
    return request(`/api/members/${id}`, { method: 'DELETE' });
  },
  listTickets(
    query: TicketFiltersQuery,
  ): Promise<{ tickets: Ticket[]; pagination: PaginationMeta }> {
    const params = new URLSearchParams();
    if (query.status) params.set('status', query.status);
    if (query.priority) params.set('priority', query.priority);
    if (query.assigneeId) params.set('assigneeId', query.assigneeId);
    if (query.search) params.set('search', query.search);
    if (query.sortBy) params.set('sortBy', query.sortBy);
    if (query.sortDir) params.set('sortDir', query.sortDir);
    if (query.page) params.set('page', String(query.page));
    if (query.pageSize) params.set('pageSize', String(query.pageSize));
    const qs = params.toString();
    return request(`/api/tickets${qs ? `?${qs}` : ''}`);
  },
  getTicket(id: string): Promise<{ ticket: Ticket }> {
    return request(`/api/tickets/${id}`);
  },
  createTicket(input: {
    title: string;
    description: string;
    priority: TicketPriority;
    assigneeId?: string | null;
  }): Promise<{ ticket: Ticket }> {
    return request('/api/tickets', { method: 'POST', body: JSON.stringify(input) });
  },
  updateTicket(
    id: string,
    input: {
      title?: string;
      description?: string;
      status?: TicketStatus;
      priority?: TicketPriority;
      assigneeId?: string | null;
    },
  ): Promise<{ ticket: Ticket }> {
    return request(`/api/tickets/${id}`, { method: 'PATCH', body: JSON.stringify(input) });
  },
  listComments(ticketId: string): Promise<{ comments: CommentItem[] }> {
    return request(`/api/tickets/${ticketId}/comments`);
  },
  listHistory(ticketId: string): Promise<{ history: TicketHistoryItem[] }> {
    return request(`/api/tickets/${ticketId}/history`);
  },
  addComment(ticketId: string, body: string): Promise<{ comment: CommentItem }> {
    return request(`/api/tickets/${ticketId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  },
  getDashboard(query: {
    year: number;
    month?: number;
    assigneeId?: string;
  }): Promise<DashboardData> {
    const params = new URLSearchParams();
    params.set('year', String(query.year));
    if (query.month) params.set('month', String(query.month));
    if (query.assigneeId) params.set('assigneeId', query.assigneeId);
    return request(`/api/dashboard?${params.toString()}`);
  },
  getSettings(): Promise<{ policies: OrgSlaPolicy[]; clockStop: OrgClockStopConfig }> {
    return request('/api/settings');
  },
  updateSlaPolicy(
    priority: TicketPriority,
    input: { firstResponseSlaMinutes: number; resolutionSlaMinutes: number },
  ): Promise<{ policy: OrgSlaPolicy }> {
    return request(`/api/settings/${priority}`, { method: 'PATCH', body: JSON.stringify(input) });
  },
  updateClockStop(input: OrgClockStopConfig): Promise<{ clockStop: OrgClockStopConfig }> {
    return request('/api/settings/clock-stop', { method: 'PATCH', body: JSON.stringify(input) });
  },
  listSettingsHistory(query: {
    page?: number;
    pageSize?: number;
  }): Promise<{ history: OrgSettingsHistoryItem[]; pagination: PaginationMeta }> {
    const params = new URLSearchParams();
    if (query.page) params.set('page', String(query.page));
    if (query.pageSize) params.set('pageSize', String(query.pageSize));
    return request(`/api/settings/history?${params.toString()}`);
  },
};
