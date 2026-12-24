import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import type { Role, User } from '../types';

interface MembersPageProps {
  refreshTick: number;
}

export function MembersPage({ refreshTick }: MembersPageProps) {
  const [members, setMembers] = useState<User[]>([]);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('agent');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadMembers = useCallback(async () => {
    setError(null);
    try {
      const result = await api.listMembers();
      setMembers(result.members);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load members');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers, refreshTick]);

  const handleAdd = async (evt: FormEvent) => {
    evt.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await api.addMember({ name, email, role, password });
      setName('');
      setEmail('');
      setRole('agent');
      setPassword('');
      await loadMembers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add member');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (memberId: string, nextRole: Role) => {
    setError(null);
    try {
      await api.updateMemberRole(memberId, nextRole);
      await loadMembers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update role');
    }
  };

  const handleRemove = async (memberId: string) => {
    setError(null);
    try {
      await api.removeMember(memberId);
      await loadMembers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to remove member');
    }
  };

  return (
    <section>
      <div className="section-header">
        <h2>Members</h2>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        <h3 style={{ marginTop: 0, color: 'var(--aubergine)' }}>Add member</h3>
        <form className="form-row" onSubmit={(e) => void handleAdd(e)}>
          <label>
            Name
            <input required value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Email
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
              <option value="admin">admin</option>
              <option value="agent">agent</option>
              <option value="viewer">viewer</option>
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
            />
          </label>
          <button className="btn" type="submit" disabled={submitting}>
            {submitting ? 'Adding...' : 'Add member'}
          </button>
        </form>
      </div>

      <div className="card">
        {loading ? (
          <p className="muted">Loading members...</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id}>
                  <td>{member.name}</td>
                  <td>{member.email}</td>
                  <td>
                    <select
                      value={member.role}
                      onChange={(e) => void handleRoleChange(member.id, e.target.value as Role)}
                    >
                      <option value="admin">admin</option>
                      <option value="agent">agent</option>
                      <option value="viewer">viewer</option>
                    </select>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => void handleRemove(member.id)}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
