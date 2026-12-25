import type {
  AuditEntityType,
  AuditLogItem,
  CommentItem,
  DashboardData,
  LookupColor,
  OrgClockStopConfig,
  OrgLookups,
  OrgPriorityItem,
  OrgRoleItem,
  OrgSettingsHistoryItem,
  OrgSlaPolicy,
  OrgStatusItem,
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
  getLookups(): Promise<OrgLookups> {
    return request('/api/lookups');
  },
  getAdminLookups(): Promise<OrgLookups> {
    return request('/api/settings/lookups');
  },
  createStatus(input: {
    key?: string;
    label: string;
    color: LookupColor;
    isClosed: boolean;
    sortOrder: number;
  }): Promise<{ status: OrgStatusItem }> {
    return request('/api/settings/lookups/statuses', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateStatus(
    key: string,
    input: { label?: string; color?: LookupColor; isClosed?: boolean; sortOrder?: number },
  ): Promise<{ status: OrgStatusItem }> {
    return request(`/api/settings/lookups/statuses/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  deleteStatus(key: string): Promise<void> {
    return request(`/api/settings/lookups/statuses/${encodeURIComponent(key)}`, {
      method: 'DELETE',
    });
  },
  createPriority(input: {
    key?: string;
    label: string;
    color: LookupColor;
    sortOrder: number;
  }): Promise<{ priority: OrgPriorityItem }> {
    return request('/api/settings/lookups/priorities', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updatePriority(
    key: string,
    input: { label?: string; color?: LookupColor; sortOrder?: number },
  ): Promise<{ priority: OrgPriorityItem }> {
    return request(`/api/settings/lookups/priorities/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  deletePriority(key: string): Promise<void> {
    return request(`/api/settings/lookups/priorities/${encodeURIComponent(key)}`, {
      method: 'DELETE',
    });
  },
  createRole(input: {
    key?: string;
    label: string;
    canCreateTickets: boolean;
    canUpdateAnyTicket: boolean;
    canUpdateAssignedTicket: boolean;
    canManageMembers: boolean;
  }): Promise<{ role: OrgRoleItem }> {
    return request('/api/settings/lookups/roles', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateRole(
    key: string,
    input: {
      label?: string;
      canCreateTickets?: boolean;
      canUpdateAnyTicket?: boolean;
      canUpdateAssignedTicket?: boolean;
      canManageMembers?: boolean;
    },
  ): Promise<{ role: OrgRoleItem }> {
    return request(`/api/settings/lookups/roles/${encodeURIComponent(key)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
  deleteRole(key: string): Promise<void> {
    return request(`/api/settings/lookups/roles/${encodeURIComponent(key)}`, {
      method: 'DELETE',
    });
  },
  listAuditLogs(query: {
    entityType?: AuditEntityType;
    page?: number;
    pageSize?: number;
  }): Promise<{ logs: AuditLogItem[]; pagination: PaginationMeta }> {
    const params = new URLSearchParams();
    if (query.entityType) params.set('entityType', query.entityType);
    if (query.page) params.set('page', String(query.page));
    if (query.pageSize) params.set('pageSize', String(query.pageSize));
    return request(`/api/settings/audit-logs?${params.toString()}`);
  },
  async uploadImage(file: File): Promise<{ id: string; url: string }> {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
    if (!allowed.includes(file.type)) {
      throw new ApiError(
        400,
        'INVALID_IMAGE_TYPE',
        'Only PNG, JPEG, WebP, or GIF images are allowed',
      );
    }
    if (file.size === 0 || file.size > 2 * 1024 * 1024) {
      throw new ApiError(400, 'INVALID_IMAGE_SIZE', 'Image must be 2 MB or smaller');
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(new Error('Failed to read image file'));
      reader.readAsDataURL(file);
    });
    const base64 = dataUrl.includes(',') ? (dataUrl.split(',')[1] ?? '') : '';
    return request('/api/uploads', {
      method: 'POST',
      body: JSON.stringify({ mimeType: file.type, dataBase64: base64 }),
    });
  },
};
