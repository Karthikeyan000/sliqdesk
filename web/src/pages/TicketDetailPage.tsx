import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { allowedNextStatuses, canAddComment, canUpdateTicket } from '../permissions';
import type {
  CommentItem,
  Ticket,
  TicketHistoryItem,
  TicketPriority,
  TicketStatus,
  User,
} from '../types';

interface TicketDetailPageProps {
  user: User;
  ticketId: string;
  refreshTick: number;
  onBack: () => void;
}

function formatHistoryMessage(entry: TicketHistoryItem): string {
  const details = entry.details;
  switch (entry.action) {
    case 'created': {
      const priority = typeof details.priority === 'string' ? details.priority : 'medium';
      return `Created this ticket with priority ${priority}`;
    }
    case 'status_changed':
      return `Changed status from ${String(details.from ?? '')} to ${String(details.to ?? '')}`;
    case 'priority_changed':
      return `Changed priority from ${String(details.from ?? '')} to ${String(details.to ?? '')}`;
    case 'assignee_changed': {
      const toName = typeof details.toName === 'string' ? details.toName : null;
      return toName ? `Assigned ticket to ${toName}` : 'Unassigned ticket';
    }
    case 'comment_added':
      return 'Added a comment';
    case 'sla_overdue':
      return 'Ticket SLA breached — flagged as overdue';
    default:
      return entry.action;
  }
}

export function TicketDetailPage({ user, ticketId, refreshTick, onBack }: TicketDetailPageProps) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [history, setHistory] = useState<TicketHistoryItem[]>([]);
  const [activeTab, setActiveTab] = useState<'comments' | 'history'>('comments');
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null);
  const [commentBody, setCommentBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pendingFocusRef = useRef<string | null>(null);

  const commentNumberById = useMemo(() => {
    const map = new Map<string, number>();
    comments.forEach((comment, index) => {
      map.set(comment.id, index + 1);
    });
    return map;
  }, [comments]);

  useEffect(() => {
    if (activeTab !== 'comments' || !pendingFocusRef.current) {
      return;
    }
    const targetId = pendingFocusRef.current;
    pendingFocusRef.current = null;
    const el = document.getElementById(`comment-${targetId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus({ preventScroll: true });
    }
    setHighlightedCommentId(targetId);
    const timer = window.setTimeout(() => {
      setHighlightedCommentId((current) => (current === targetId ? null : current));
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [activeTab, comments]);

  const jumpToComment = (commentId: string) => {
    pendingFocusRef.current = commentId;
    setActiveTab('comments');
  };

  const loadData = useCallback(async () => {
    setError(null);
    try {
      const [ticketRes, commentsRes, historyRes] = await Promise.all([
        api.getTicket(ticketId),
        api.listComments(ticketId),
        api.listHistory(ticketId),
      ]);
      setTicket(ticketRes.ticket);
      setComments(commentsRes.comments);
      setHistory(historyRes.history);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load ticket');
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  const handleUpdate = async (patch: {
    status?: TicketStatus;
    priority?: TicketPriority;
    assigneeId?: string | null;
  }) => {
    if (!ticket) return;
    setError(null);
    setSaving(true);
    try {
      const result = await api.updateTicket(ticket.id, patch);
      setTicket(result.ticket);
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update ticket');
    } finally {
      setSaving(false);
    }
  };

  const handleComment = async (evt: FormEvent) => {
    evt.preventDefault();
    if (!ticket || !commentBody.trim()) return;
    setError(null);
    setSaving(true);
    try {
      await api.addComment(ticket.id, commentBody.trim());
      setCommentBody('');
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to post comment');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="muted">Loading ticket...</p>;
  }

  if (!ticket) {
    return (
      <div className="card">
        {error && <div className="alert alert-error">{error}</div>}
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Back to tickets
        </button>
      </div>
    );
  }

  const editable = canUpdateTicket(user, ticket);
  const canComment = canAddComment(user.role) && ticket.status !== 'closed';
  const statusOptions = allowedNextStatuses(ticket.status);

  return (
    <section>
      <div className="section-header">
        <h2>{ticket.title}</h2>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Back to tickets
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {ticket.overdueAt && (
        <div className="alert alert-sla">
          <span>
            <strong>SLA overdue</strong> — flagged at {new Date(ticket.overdueAt).toLocaleString()}.
            Add an Admin or Agent comment to clear it.
          </span>
        </div>
      )}

      <div className="card">
        <p style={{ marginTop: 0, whiteSpace: 'pre-wrap' }}>{ticket.description}</p>
        <p className="muted">
          Created by {ticket.createdByName} on {new Date(ticket.createdAt).toLocaleString()}
          {ticket.slaDueAt && ` • SLA due ${new Date(ticket.slaDueAt).toLocaleString()}`}
        </p>

        <div className="form-row" style={{ marginTop: '1rem' }}>
          <label>
            Status
            <select
              disabled={!editable || saving}
              value={ticket.status}
              onChange={(e) => void handleUpdate({ status: e.target.value as TicketStatus })}
            >
              {statusOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </label>

          <label>
            Priority
            <select
              disabled={!editable || saving}
              value={ticket.priority}
              onChange={(e) => void handleUpdate({ priority: e.target.value as TicketPriority })}
            >
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
              <option value="urgent">urgent</option>
            </select>
          </label>

          <label>
            Assignee
            <span className="muted" style={{ padding: '0.45rem 0' }}>
              {ticket.assigneeName ?? 'Unassigned'}
            </span>
          </label>

          {editable && (
            <>
              {ticket.assigneeId !== user.id && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving}
                  onClick={() => void handleUpdate({ assigneeId: user.id })}
                >
                  Assign to me
                </button>
              )}
              {ticket.assigneeId !== null && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving}
                  onClick={() => void handleUpdate({ assigneeId: null })}
                >
                  Unassign
                </button>
              )}
            </>
          )}
        </div>

        {ticket.status === 'closed' && (
          <p className="muted" style={{ marginBottom: 0 }}>
            This ticket is closed and cannot be modified.
          </p>
        )}
      </div>

      <div className="card">
        <div className="tab-bar" role="tablist" aria-label="Ticket activity">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'comments'}
            className={`tab-btn ${activeTab === 'comments' ? 'active' : ''}`}
            onClick={() => setActiveTab('comments')}
          >
            Comments ({comments.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'history'}
            className={`tab-btn ${activeTab === 'history' ? 'active' : ''}`}
            onClick={() => setActiveTab('history')}
          >
            History ({history.length})
          </button>
        </div>

        {activeTab === 'comments' ? (
          <>
            {comments.length === 0 ? (
              <p className="muted">No comments yet.</p>
            ) : (
              <div className="comment-list">
                {comments.map((comment, index) => (
                  <div
                    id={`comment-${comment.id}`}
                    tabIndex={-1}
                    className={`comment-item ${highlightedCommentId === comment.id ? 'comment-highlighted' : ''}`}
                    key={comment.id}
                  >
                    <div className="comment-meta">
                      <span className="comment-number">#{index + 1}</span>
                      <strong>{comment.authorName}</strong>
                      <span className="badge">{comment.authorRole}</span>
                      <span>{new Date(comment.createdAt).toLocaleString()}</span>
                    </div>
                    <div style={{ whiteSpace: 'pre-wrap' }}>{comment.body}</div>
                  </div>
                ))}
              </div>
            )}

            {canComment ? (
              <form className="form-grid" onSubmit={(e) => void handleComment(e)}>
                <label>
                  Add comment
                  <textarea
                    required
                    value={commentBody}
                    onChange={(e) => setCommentBody(e.target.value)}
                    placeholder="Write a reply..."
                  />
                </label>
                <div>
                  <button className="btn" type="submit" disabled={saving}>
                    {saving ? 'Posting...' : 'Post comment'}
                  </button>
                </div>
              </form>
            ) : (
              <p className="muted" style={{ marginBottom: 0 }}>
                {ticket.status === 'closed'
                  ? 'Comments are disabled on closed tickets.'
                  : 'Viewers cannot post comments.'}
              </p>
            )}
          </>
        ) : history.length === 0 ? (
          <p className="muted">No history entries yet.</p>
        ) : (
          <div className="history-list">
            {history.map((entry) => {
              const commentId =
                entry.action === 'comment_added' && typeof entry.details.commentId === 'string'
                  ? entry.details.commentId
                  : null;
              const commentNum = commentId ? commentNumberById.get(commentId) : undefined;

              return (
                <div
                  className={`history-item ${entry.action === 'sla_overdue' ? 'history-item-sla' : ''}`}
                  key={entry.id}
                >
                  <span className="history-dot" aria-hidden="true" />
                  <div className="history-content">
                    <div className="comment-meta">
                      <strong>{entry.actorName ?? 'System'}</strong>
                      {entry.actorRole && <span className="badge">{entry.actorRole}</span>}
                      <span>{new Date(entry.createdAt).toLocaleString()}</span>
                    </div>
                    <div>
                      {entry.action === 'comment_added' && commentId && commentNum !== undefined ? (
                        <>
                          Added comment{' '}
                          <button
                            type="button"
                            className="comment-ref-link"
                            onClick={() => jumpToComment(commentId)}
                          >
                            #{commentNum}
                          </button>
                        </>
                      ) : (
                        formatHistoryMessage(entry)
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
