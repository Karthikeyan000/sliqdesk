import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api';
import type { Role, User } from '../types';

interface MembersPageProps {
  refreshTick: number;
  onNewMember: () => void;
  onSelectMember: (memberId: string) => void;
}

export function MembersPage({ refreshTick, onNewMember, onSelectMember }: MembersPageProps) {
  const [members, setMembers] = useState<User[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const normalizedSearch = searchInput.trim().toLowerCase();
  const visibleMembers = normalizedSearch
    ? members.filter(
        (m) =>
          m.name.toLowerCase().includes(normalizedSearch) ||
          m.email.toLowerCase().includes(normalizedSearch) ||
          m.role.toLowerCase().includes(normalizedSearch),
      )
    : members;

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
        <button type="button" className="btn" onClick={onNewMember}>
          Add member
        </button>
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
              placeholder="Search name, email, or role..."
            />
          </label>
        </div>

        {loading ? (
          <p className="muted">Loading members...</p>
        ) : visibleMembers.length === 0 ? (
          <p className="muted">No members match your search.</p>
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
              {visibleMembers.map((member) => (
                <tr key={member.id}>
                  <td>
                    <button
                      type="button"
                      className="ticket-link"
                      onClick={() => onSelectMember(member.id)}
                    >
                      {member.name}
                    </button>
                  </td>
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
