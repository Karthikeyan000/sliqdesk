import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import { RichTextEditor } from '../components/RichTextEditor';
import { canCreateTicket } from '../permissions';
import type { TicketPriority, User } from '../types';
import { useLookups } from '../useLookups';

interface NewTicketPageProps {
  user: User;
  onCancel: () => void;
  onCreated: (ticketId: string) => void;
}

export function NewTicketPage({ user, onCancel, onCreated }: NewTicketPageProps) {
  const lookups = useLookups();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('medium');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!canCreateTicket(user.role)) {
    return (
      <section>
        <div className="section-header">
          <h2>New ticket</h2>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            Back to tickets
          </button>
        </div>
        <div className="alert alert-error">Viewers do not have permission to create tickets.</div>
      </section>
    );
  }

  const handleSubmit = (evt: FormEvent) => {
    evt.preventDefault();
    setError(null);
    setConfirmOpen(true);
  };

  const confirmCreate = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const result = await api.createTicket({ title, description, priority });
      setConfirmOpen(false);
      onCreated(result.ticket.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create ticket');
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section>
      <div className="section-header">
        <h2>New ticket</h2>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Back to tickets
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <form className="form-grid" onSubmit={handleSubmit}>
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
            <RichTextEditor
              required
              value={description}
              onChange={setDescription}
              placeholder="Describe what happened and how to reproduce it"
              minHeight={130}
            />
          </label>
          <div className="form-row">
            <label>
              Priority
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TicketPriority)}
              >
                {lookups.priorities.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn" type="submit" disabled={submitting}>
              Create ticket
            </button>
            <button type="button" className="btn btn-secondary" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </form>
      </div>

      <ConfirmModal
        open={confirmOpen}
        title="Create ticket?"
        message={`Create ticket "${title.trim()}" with priority ${priority}?`}
        confirmLabel="Create ticket"
        busy={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmCreate()}
      />
    </section>
  );
}
