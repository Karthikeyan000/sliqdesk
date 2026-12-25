import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { canCreateTicket } from '../permissions';
import type { TicketPriority, User } from '../types';

interface NewTicketPageProps {
  user: User;
  onCancel: () => void;
  onCreated: (ticketId: string) => void;
}

export function NewTicketPage({ user, onCancel, onCreated }: NewTicketPageProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('medium');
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

  const handleSubmit = async (evt: FormEvent) => {
    evt.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const result = await api.createTicket({ title, description, priority });
      onCreated(result.ticket.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create ticket');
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
        <form className="form-grid" onSubmit={(e) => void handleSubmit(e)}>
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
            <button className="btn" type="submit" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create ticket'}
            </button>
            <button type="button" className="btn btn-secondary" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
