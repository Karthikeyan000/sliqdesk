import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import type { Role } from '../types';
import { useLookups } from '../useLookups';

interface NewMemberPageProps {
  onCancel: () => void;
  onCreated: (memberId: string) => void;
}

export function NewMemberPage({ onCancel, onCreated }: NewMemberPageProps) {
  const lookups = useLookups();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('agent');
  const [password, setPassword] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (evt: FormEvent) => {
    evt.preventDefault();
    setError(null);
    setConfirmOpen(true);
  };

  const confirmCreate = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const result = await api.addMember({ name, email, role, password });
      setConfirmOpen(false);
      onCreated(result.member.id);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add member');
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section>
      <div className="section-header">
        <h2>New member</h2>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Back to members
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <form className="form-grid" onSubmit={handleSubmit}>
          <label>
            Name
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name"
            />
          </label>
          <label>
            Email
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="member@company.com"
            />
          </label>
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              {lookups.roles.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            Temporary password
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 characters"
            />
          </label>
          <div className="form-row">
            <button className="btn" type="submit" disabled={submitting}>
              Add member
            </button>
            <button type="button" className="btn btn-secondary" onClick={onCancel}>
              Cancel
            </button>
          </div>
        </form>
      </div>

      <ConfirmModal
        open={confirmOpen}
        title="Add new member?"
        message={`Add ${name.trim()} (${email.trim()}) as ${role}?`}
        confirmLabel="Add member"
        busy={submitting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmCreate()}
      />
    </section>
  );
}
