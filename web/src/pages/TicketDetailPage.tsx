import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import { LogoLoader } from '../components/LogoLoader';
import { RichText } from '../components/RichText';
import { RichTextEditor } from '../components/RichTextEditor';
import { allowedNextStatuses, canAddComment, canUpdateTicket } from '../permissions';
import { useLookups } from '../useLookups';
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

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  if (mins > 0) {
    return `${mins}m ${String(secs).padStart(2, '0')}s`;
  }
  return `${secs}s`;
}

function formatHistoryMessage(entry: TicketHistoryItem): string {
  const details = entry.details;
  switch (entry.action) {
    case 'created': {
      const priority = typeof details.priority === 'string' ? details.priority : 'medium';
      return `Created this ticket with priority ${priority}`;
    }
    case 'ticket_edited':
      return 'Edited ticket title or description';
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

const COMMENTS_PAGE_SIZE = 5;
const HISTORY_PAGE_SIZE = 5;

export function TicketDetailPage({ user, ticketId, refreshTick, onBack }: TicketDetailPageProps) {
  const lookups = useLookups();
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [history, setHistory] = useState<TicketHistoryItem[]>([]);
  const [activeTab, setActiveTab] = useState<'comments' | 'history'>('comments');
  const [commentsPage, setCommentsPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [highlightedCommentId, setHighlightedCommentId] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    | {
        kind: 'update';
        patch: {
          title?: string;
          description?: string;
          status?: TicketStatus;
          priority?: TicketPriority;
          assigneeId?: string | null;
        };
        title: string;
        message: string;
        variant: 'primary' | 'danger';
        confirmLabel: string;
      }
    | { kind: 'comment'; body: string }
    | null
  >(null);
  const pendingFocusRef = useRef<string | null>(null);

  const commentNumberById = useMemo(() => {
    const map = new Map<string, number>();
    comments.forEach((comment, index) => {
      map.set(comment.id, index + 1);
    });
    return map;
  }, [comments]);

  const commentsTotalPages = Math.max(1, Math.ceil(comments.length / COMMENTS_PAGE_SIZE));
  const safeCommentsPage = Math.min(commentsPage, commentsTotalPages);
  const visibleComments = comments.slice(
    (safeCommentsPage - 1) * COMMENTS_PAGE_SIZE,
    safeCommentsPage * COMMENTS_PAGE_SIZE,
  );

  const historyTotalPages = Math.max(1, Math.ceil(history.length / HISTORY_PAGE_SIZE));
  const safeHistoryPage = Math.min(historyPage, historyTotalPages);
  const visibleHistory = history.slice(
    (safeHistoryPage - 1) * HISTORY_PAGE_SIZE,
    safeHistoryPage * HISTORY_PAGE_SIZE,
  );

  useEffect(() => {
    if (activeTab !== 'comments' || !pendingFocusRef.current) {
      return;
    }
    const targetId = pendingFocusRef.current;
    const el = document.getElementById(`comment-${targetId}`);
    if (!el) {
      return;
    }
    pendingFocusRef.current = null;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.focus({ preventScroll: true });
    setHighlightedCommentId(targetId);
    const timer = window.setTimeout(() => {
      setHighlightedCommentId((current) => (current === targetId ? null : current));
    }, 2400);
    return () => window.clearTimeout(timer);
  }, [activeTab, safeCommentsPage, comments]);

  const jumpToComment = (commentId: string) => {
    const commentNum = commentNumberById.get(commentId);
    if (commentNum !== undefined) {
      setCommentsPage(Math.ceil(commentNum / COMMENTS_PAGE_SIZE));
    }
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

  useEffect(() => {
    if (!ticket?.slaDueAt && !ticket?.resolutionDueAt) {
      return;
    }
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [ticket?.slaDueAt, ticket?.resolutionDueAt]);

  const requestUpdate = (patch: {
    status?: TicketStatus;
    priority?: TicketPriority;
    assigneeId?: string | null;
  }) => {
    if (!ticket) return;
    if (patch.status !== undefined && patch.status !== ticket.status) {
      const closing = patch.status === 'closed';
      setPendingAction({
        kind: 'update',
        patch,
        title: closing ? 'Close ticket?' : 'Change ticket status?',
        message: closing
          ? 'Closing this ticket is permanent. Closed tickets cannot be edited or commented on.'
          : `Change status from ${ticket.status} to ${patch.status}?`,
        variant: closing ? 'danger' : 'primary',
        confirmLabel: closing ? 'Close ticket' : 'Update status',
      });
      return;
    }
    if (patch.priority !== undefined && patch.priority !== ticket.priority) {
      setPendingAction({
        kind: 'update',
        patch,
        title: 'Change ticket priority?',
        message: `Change priority from ${ticket.priority} to ${patch.priority}?`,
        variant: 'primary',
        confirmLabel: 'Update priority',
      });
      return;
    }
    if (patch.assigneeId !== undefined && patch.assigneeId !== ticket.assigneeId) {
      setPendingAction({
        kind: 'update',
        patch,
        title: patch.assigneeId ? 'Assign ticket to yourself?' : 'Unassign ticket?',
        message: patch.assigneeId
          ? 'Assign this ticket to you?'
          : 'Remove the current assignee from this ticket?',
        variant: 'primary',
        confirmLabel: patch.assigneeId ? 'Assign to me' : 'Unassign',
      });
    }
  };

  const handleComment = (evt: FormEvent) => {
    evt.preventDefault();
    if (!ticket || !commentBody.trim()) return;
    setError(null);
    setPendingAction({ kind: 'comment', body: commentBody.trim() });
  };

  const confirmPendingAction = async () => {
    if (!ticket || !pendingAction) return;
    setError(null);
    setSaving(true);
    try {
      if (pendingAction.kind === 'update') {
        const result = await api.updateTicket(ticket.id, pendingAction.patch);
        setTicket(result.ticket);
        if (
          pendingAction.patch.title !== undefined ||
          pendingAction.patch.description !== undefined
        ) {
          setEditing(false);
        }
      } else {
        await api.addComment(ticket.id, pendingAction.body);
        setCommentBody('');
      }
      setPendingAction(null);
      await loadData();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : pendingAction.kind === 'update'
            ? 'Failed to update ticket'
            : 'Failed to post comment',
      );
      setPendingAction(null);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <LogoLoader label="Loading ticket..." />;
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
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          {editable && !editing && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setEditTitle(ticket.title);
                setEditDescription(ticket.description);
                setEditing(true);
              }}
            >
              Edit ticket
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            Back to tickets
          </button>
        </div>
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
        {editing ? (
          <form
            className="form-grid"
            style={{ marginBottom: '1rem' }}
            onSubmit={(e) => {
              e.preventDefault();
              setPendingAction({
                kind: 'update',
                patch: { title: editTitle.trim(), description: editDescription.trim() },
                title: 'Save ticket changes?',
                message: 'Update the title and description for this ticket?',
                variant: 'primary',
                confirmLabel: 'Save changes',
              });
            }}
          >
            <label>
              Title
              <input required value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
            </label>
            <label>
              Description
              <RichTextEditor
                required
                value={editDescription}
                onChange={setEditDescription}
                minHeight={130}
              />
            </label>
            <div className="form-row">
              <button
                type="submit"
                className="btn"
                disabled={
                  saving ||
                  (editTitle.trim() === ticket.title &&
                    editDescription.trim() === ticket.description)
                }
              >
                Save changes
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={saving}
                onClick={() => setEditing(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <RichText text={ticket.description} />
        )}
        <p className="muted">
          Created by {ticket.createdByName} on {new Date(ticket.createdAt).toLocaleString()}
        </p>

        <div className="sla-strip" style={{ gap: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <span className="sla-strip-label">FRT SLA:</span>
            {ticket.slaDueAt
              ? (() => {
                  const remainingSec = Math.floor(
                    (new Date(ticket.slaDueAt).getTime() - nowMs) / 1000,
                  );
                  const absSec = Math.abs(remainingSec);
                  const mins = Math.floor(absSec / 60);
                  const secs = String(absSec % 60).padStart(2, '0');
                  return (
                    <>
                      <span
                        className={`badge ${remainingSec <= 0 ? 'badge-status-in_progress' : 'badge-status-open'}`}
                      >
                        {remainingSec <= 0 ? `Elapsed +${mins}:${secs}` : `${mins}:${secs} left`}
                      </span>
                      <span className="muted">
                        Due {new Date(ticket.slaDueAt).toLocaleTimeString()}
                      </span>
                    </>
                  );
                })()
              : (() => {
                  const createdMs = new Date(ticket.createdAt).getTime();
                  const stopEntry = history.find(
                    (h) =>
                      h.action === 'comment_added' ||
                      (h.action === 'status_changed' &&
                        (h.details.to === 'in_progress' ||
                          h.details.to === 'resolved' ||
                          h.details.to === 'closed')),
                  );
                  const stoppedMs = stopEntry ? new Date(stopEntry.createdAt).getTime() : null;
                  const hasResponseOrStop = comments.length > 0 || stopEntry !== undefined;
                  if (!hasResponseOrStop) {
                    return <span className="badge badge-status-closed">Not active</span>;
                  }
                  const label =
                    ticket.status === 'in_progress' ||
                    ticket.status === 'resolved' ||
                    ticket.status === 'closed'
                      ? 'Stopped'
                      : 'Responded';
                  return (
                    <>
                      <span className="badge badge-status-resolved">{label}</span>
                      {stoppedMs !== null && (
                        <span className="muted">in {formatDuration(stoppedMs - createdMs)}</span>
                      )}
                    </>
                  );
                })()}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <span className="sla-strip-label">Resolution SLA:</span>
            {ticket.overdueAt ? (
              <>
                <span className="badge badge-overdue">Breached</span>
                <span className="muted">
                  Breached at {new Date(ticket.overdueAt).toLocaleString()}
                </span>
              </>
            ) : ticket.resolutionDueAt ? (
              (() => {
                const remainingSec = Math.floor(
                  (new Date(ticket.resolutionDueAt).getTime() - nowMs) / 1000,
                );
                const absSec = Math.abs(remainingSec);
                const hours = Math.floor(absSec / 3600);
                const mins = Math.floor((absSec % 3600) / 60);
                const secs = String(absSec % 60).padStart(2, '0');
                const formatted =
                  hours > 0 ? `${hours}h ${String(mins).padStart(2, '0')}m` : `${mins}:${secs}`;
                return (
                  <>
                    <span
                      className={`badge ${remainingSec <= 0 ? 'badge-overdue' : 'badge-status-in_progress'}`}
                    >
                      {remainingSec <= 0 ? `Breached by ${formatted}` : `${formatted} left`}
                    </span>
                    <span className="muted">
                      Due {new Date(ticket.resolutionDueAt).toLocaleString()}
                    </span>
                  </>
                );
              })()
            ) : (
              (() => {
                const createdMs = new Date(ticket.createdAt).getTime();
                const resolveEntry = history.find(
                  (h) =>
                    h.action === 'status_changed' &&
                    (h.details.to === 'resolved' || h.details.to === 'closed'),
                );
                const stoppedMs = resolveEntry
                  ? new Date(resolveEntry.createdAt).getTime()
                  : new Date(ticket.updatedAt).getTime();
                return (
                  <>
                    <span className="badge badge-status-resolved">Stopped</span>
                    <span className="muted">in {formatDuration(stoppedMs - createdMs)}</span>
                  </>
                );
              })()
            )}
          </div>
        </div>

        <div className="form-row" style={{ marginTop: '1rem' }}>
          <label>
            Status
            <select
              disabled={!editable || saving}
              value={ticket.status}
              onChange={(e) => requestUpdate({ status: e.target.value as TicketStatus })}
            >
              {lookups.statuses
                .filter((s) =>
                  ticket.status === 'closed'
                    ? s.key === 'closed'
                    : statusOptions.includes(s.key) || !s.isSystem,
                )
                .map((st) => (
                  <option key={st.key} value={st.key}>
                    {st.label}
                  </option>
                ))}
            </select>
          </label>

          <label>
            Priority
            <select
              disabled={!editable || saving}
              value={ticket.priority}
              onChange={(e) => requestUpdate({ priority: e.target.value as TicketPriority })}
            >
              {lookups.priorities.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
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
                  onClick={() => requestUpdate({ assigneeId: user.id })}
                >
                  Assign to me
                </button>
              )}
              {ticket.assigneeId !== null && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving}
                  onClick={() => requestUpdate({ assigneeId: null })}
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
              <>
                <div className="comment-list">
                  {visibleComments.map((comment) => {
                    const commentNumber = commentNumberById.get(comment.id) ?? 0;
                    return (
                      <div
                        id={`comment-${comment.id}`}
                        tabIndex={-1}
                        className={`comment-item ${highlightedCommentId === comment.id ? 'comment-highlighted' : ''}`}
                        key={comment.id}
                      >
                        <div className="comment-meta">
                          <span className="comment-number">#{commentNumber}</span>
                          <strong>{comment.authorName}</strong>
                          <span className="badge">{comment.authorRole}</span>
                          <span>{new Date(comment.createdAt).toLocaleString()}</span>
                        </div>
                        <RichText text={comment.body} />
                      </div>
                    );
                  })}
                </div>

                {commentsTotalPages > 1 && (
                  <div className="pagination">
                    <span>
                      Page {safeCommentsPage} of {commentsTotalPages} ({comments.length} total)
                    </span>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={safeCommentsPage <= 1}
                        onClick={() => setCommentsPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={safeCommentsPage >= commentsTotalPages}
                        onClick={() => setCommentsPage((p) => Math.min(commentsTotalPages, p + 1))}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            {canComment ? (
              <form className="form-grid" onSubmit={handleComment}>
                <label>
                  Add comment
                  <RichTextEditor
                    required
                    value={commentBody}
                    onChange={setCommentBody}
                    placeholder="Write a reply..."
                    minHeight={100}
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
          <>
            <div className="history-list">
              {visibleHistory.map((entry) => {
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
                        {entry.action === 'comment_added' &&
                        commentId &&
                        commentNum !== undefined ? (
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

            {historyTotalPages > 1 && (
              <div className="pagination">
                <span>
                  Page {safeHistoryPage} of {historyTotalPages} ({history.length} total)
                </span>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={safeHistoryPage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={safeHistoryPage >= historyTotalPages}
                    onClick={() => setHistoryPage((p) => Math.min(historyTotalPages, p + 1))}
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <ConfirmModal
        open={pendingAction !== null}
        title={pendingAction?.kind === 'update' ? pendingAction.title : 'Post comment?'}
        message={
          pendingAction?.kind === 'update'
            ? pendingAction.message
            : 'Post this comment on the ticket? This will also clear any active SLA deadline or overdue alert.'
        }
        confirmLabel={
          pendingAction?.kind === 'update' ? pendingAction.confirmLabel : 'Post comment'
        }
        variant={pendingAction?.kind === 'update' ? pendingAction.variant : 'primary'}
        busy={saving}
        onCancel={() => setPendingAction(null)}
        onConfirm={() => void confirmPendingAction()}
      />
    </section>
  );
}
