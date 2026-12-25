import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import { LogoLoader } from '../components/LogoLoader';
import { canCreateTicket } from '../permissions';
import type { PaginationMeta, Ticket, TicketPriority, TicketStatus, User } from '../types';
import { useLookups } from '../useLookups';

interface TicketsPageProps {
  user: User;
  refreshTick: number;
  onNewTicket: () => void;
  onSelectTicket: (ticketId: string) => void;
}

type SortColumn = 'title' | 'status' | 'priority' | 'assignee' | 'sla';

function formatSlaDuration(ms: number): string {
  const absSec = Math.max(0, Math.floor(Math.abs(ms) / 1000));
  const days = Math.floor(absSec / 86400);
  const hours = Math.floor((absSec % 86400) / 3600);
  const mins = Math.floor((absSec % 3600) / 60);
  const secs = absSec % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, '0')}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, '0')}s`;
  return `${secs}s`;
}

function renderTicketSla(ticket: Ticket, nowMs: number) {
  const createdMs = new Date(ticket.createdAt).getTime();
  const targetMs = (ticket.resolutionSlaMinutes ?? 60) * 60_000;
  const deadlineMs = ticket.resolutionDueAt
    ? new Date(ticket.resolutionDueAt).getTime()
    : createdMs + targetMs;

  if (ticket.status === 'resolved' || ticket.status === 'closed') {
    const resolvedMs = ticket.resolvedAt
      ? new Date(ticket.resolvedAt).getTime()
      : new Date(ticket.updatedAt).getTime();
    const diffMs = deadlineMs - resolvedMs;
    if (diffMs >= 0) {
      return (
        <span
          className="badge badge-status-resolved"
          title={`Resolved in ${formatSlaDuration(resolvedMs - createdMs)} (target ${ticket.resolutionSlaMinutes ?? 60}m)`}
        >
          {formatSlaDuration(diffMs)} left
        </span>
      );
    }
    return (
      <span
        className="badge badge-overdue"
        title={`Resolved in ${formatSlaDuration(resolvedMs - createdMs)} (target ${ticket.resolutionSlaMinutes ?? 60}m)`}
      >
        -{formatSlaDuration(diffMs)}
      </span>
    );
  }

  const remainingMs = deadlineMs - nowMs;
  if (remainingMs >= 0) {
    return (
      <span className="badge badge-status-in_progress">{formatSlaDuration(remainingMs)} left</span>
    );
  }
  return <span className="badge badge-overdue">-{formatSlaDuration(remainingMs)}</span>;
}

export function TicketsPage({ user, refreshTick, onNewTicket, onSelectTicket }: TicketsPageProps) {
  const lookups = useLookups();
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 10,
    total: 0,
    totalPages: 1,
  });
  const [statusFilter, setStatusFilter] = useState<TicketStatus | ''>('');
  const [priorityFilter, setPriorityFilter] = useState<TicketPriority | ''>('');
  const [assigneeFilter, setAssigneeFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortColumn | 'createdAt'>('createdAt');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const toggleSort = (col: SortColumn) => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
    setPage(1);
  };

  const sortIndicator = (col: SortColumn): string => {
    if (sortBy !== col) return '↕';
    return sortDir === 'asc' ? '↑' : '↓';
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
      setPage(1);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadTickets = useCallback(async () => {
    setError(null);
    try {
      const result = await api.listTickets({
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        assigneeId: assigneeFilter || undefined,
        search: searchQuery || undefined,
        sortBy,
        sortDir,
        page,
        pageSize: 10,
      });
      setTickets(result.tickets);
      setPagination(result.pagination);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load tickets');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, assigneeFilter, searchQuery, sortBy, sortDir, page]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets, refreshTick]);

  return (
    <section>
      <div className="section-header">
        <h2>Tickets</h2>
        {canCreateTicket(user.role) && (
          <button type="button" className="btn btn-accent" onClick={onNewTicket}>
            New ticket
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <div className="form-row" style={{ marginBottom: '1rem' }}>
          <label className="search-field">
            Search
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search title or description..."
            />
          </label>

          <label>
            Status
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as TicketStatus | '');
                setPage(1);
              }}
            >
              <option value="">All</option>
              {lookups.statuses.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Priority
            <select
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as TicketPriority | '');
                setPage(1);
              }}
            >
              <option value="">All</option>
              {lookups.priorities.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            Assignee
            <select
              value={assigneeFilter}
              onChange={(e) => {
                setAssigneeFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">All</option>
              <option value="unassigned">Unassigned</option>
              <option value={user.id}>Assigned to me</option>
            </select>
          </label>
        </div>

        {loading ? (
          <LogoLoader label="Loading tickets..." />
        ) : tickets.length === 0 ? (
          <p className="muted">No tickets match the current filters.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('title')}>
                    Title <span className="sort-icon">{sortIndicator('title')}</span>
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('status')}>
                    Status <span className="sort-icon">{sortIndicator('status')}</span>
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('priority')}>
                    Priority <span className="sort-icon">{sortIndicator('priority')}</span>
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('assignee')}>
                    Assignee <span className="sort-icon">{sortIndicator('assignee')}</span>
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('sla')}>
                    SLA <span className="sort-icon">{sortIndicator('sla')}</span>
                  </button>
                </th>
              </tr>
            </thead>
            <tbody>
              {tickets.map((ticket) => (
                <tr key={ticket.id}>
                  <td>
                    <button
                      type="button"
                      className="ticket-link"
                      onClick={() => onSelectTicket(ticket.id)}
                    >
                      {ticket.title}
                    </button>
                  </td>
                  <td>
                    <span className={`badge badge-status-${ticket.status}`}>{ticket.status}</span>
                  </td>
                  <td>
                    <span className={`badge badge-priority-${ticket.priority}`}>
                      {ticket.priority}
                    </span>
                  </td>
                  <td>{ticket.assigneeName ?? 'Unassigned'}</td>
                  <td>{renderTicketSla(ticket, nowMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="pagination">
          <span>
            Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={pagination.page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
