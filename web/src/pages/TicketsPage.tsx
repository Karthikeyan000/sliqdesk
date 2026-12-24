import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { canCreateTicket } from '../permissions';
import type { PaginationMeta, Ticket, TicketPriority, TicketStatus, User } from '../types';

interface TicketsPageProps {
  user: User;
  refreshTick: number;
  onSelectTicket: (ticketId: string) => void;
}

export function TicketsPage({ user, refreshTick, onSelectTicket }: TicketsPageProps) {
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
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('medium');
  const [creating, setCreating] = useState(false);

  const loadTickets = useCallback(async () => {
    setError(null);
    try {
      const result = await api.listTickets({
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        assigneeId: assigneeFilter || undefined,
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
  }, [statusFilter, priorityFilter, assigneeFilter, page]);

  useEffect(() => {
    void loadTickets();
  }, [loadTickets, refreshTick]);

  const handleCreate = async (evt: FormEvent) => {
    evt.preventDefault();
    setError(null);
    setCreating(true);
    try {
      const result = await api.createTicket({ title, description, priority });
      setTitle('');
      setDescription('');
      setPriority('medium');
      setShowCreate(false);
      onSelectTicket(result.ticket.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create ticket');
    } finally {
      setCreating(false);
    }
  };

  return (
    <section>
      <div className="section-header">
        <h2>Tickets</h2>
        {canCreateTicket(user.role) && (
          <button
            type="button"
            className="btn btn-accent"
            onClick={() => setShowCreate((prev) => !prev)}
          >
            {showCreate ? 'Cancel' : 'New ticket'}
          </button>
        )}
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {showCreate && canCreateTicket(user.role) && (
        <div className="card">
          <form className="form-grid" onSubmit={(e) => void handleCreate(e)}>
            <label>
              Title
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Brief summary of the issue"
              />
            </label>
            <label>
              Description
              <textarea
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe what happened and how to reproduce it"
              />
            </label>
            <div className="form-row">
              <label>
                Priority
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as TicketPriority)}
                >
                  <option value="low">low</option>
                  <option value="medium">medium</option>
                  <option value="high">high</option>
                  <option value="urgent">urgent</option>
                </select>
              </label>
              <button className="btn" type="submit" disabled={creating}>
                {creating ? 'Creating...' : 'Create ticket'}
              </button>
            </div>
          </form>
        </div>
      )}

      <div className="card">
        <div className="form-row" style={{ marginBottom: '1rem' }}>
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
              <option value="open">open</option>
              <option value="in_progress">in_progress</option>
              <option value="resolved">resolved</option>
              <option value="closed">closed</option>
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
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
              <option value="urgent">urgent</option>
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
          <p className="muted">Loading tickets...</p>
        ) : tickets.length === 0 ? (
          <p className="muted">No tickets match the current filters.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Title</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Assignee</th>
                <th>SLA</th>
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
                  <td>
                    {ticket.overdueAt ? (
                      <span className="badge badge-overdue">Overdue</span>
                    ) : ticket.slaDueAt ? (
                      <span className="muted">
                        Due {new Date(ticket.slaDueAt).toLocaleTimeString()}
                      </span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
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
