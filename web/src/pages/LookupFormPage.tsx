import { useEffect, useState, type FormEvent } from 'react';
import { ApiError, api } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import type { LookupRouteKind } from '../router';
import type { LookupColor } from '../types';

interface LookupFormPageProps {
  kind: LookupRouteKind;
  itemKey?: string;
  onCancel: () => void;
  onSaved: () => void;
}

const COLORS: LookupColor[] = ['blue', 'amber', 'green', 'red', 'purple', 'slate', 'gray'];

function singularLabel(kind: LookupRouteKind): string {
  if (kind === 'statuses') return 'Status';
  if (kind === 'priorities') return 'Priority';
  return 'Role';
}

export function LookupFormPage({ kind, itemKey, onCancel, onSaved }: LookupFormPageProps) {
  const isEdit = itemKey !== undefined;
  const entityName = singularLabel(kind);

  const [label, setLabel] = useState('');
  const [customKey, setCustomKey] = useState('');
  const [color, setColor] = useState<LookupColor>('blue');
  const [sortOrder, setSortOrder] = useState(10);
  const [isClosed, setIsClosed] = useState(false);
  const [canCreateTickets, setCanCreateTickets] = useState(false);
  const [canUpdateAnyTicket, setCanUpdateAnyTicket] = useState(false);
  const [canUpdateAssignedTicket, setCanUpdateAssignedTicket] = useState(false);
  const [canManageMembers, setCanManageMembers] = useState(false);
  const [loading, setLoading] = useState(isEdit);
  const [notFound, setNotFound] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isEdit || !itemKey) {
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    setNotFound(false);

    api
      .getAdminLookups()
      .then((data) => {
        if (!active) return;
        if (kind === 'statuses') {
          const found = data.statuses.find((s) => s.key === itemKey);
          if (!found) {
            setNotFound(true);
            return;
          }
          setLabel(found.label);
          setColor(found.color);
          setSortOrder(found.sortOrder);
          setIsClosed(found.isClosed);
        } else if (kind === 'priorities') {
          const found = data.priorities.find((p) => p.key === itemKey);
          if (!found) {
            setNotFound(true);
            return;
          }
          setLabel(found.label);
          setColor(found.color);
          setSortOrder(found.sortOrder);
        } else {
          const found = data.roles.find((r) => r.key === itemKey);
          if (!found) {
            setNotFound(true);
            return;
          }
          setLabel(found.label);
          setCanCreateTickets(found.canCreateTickets);
          setCanUpdateAnyTicket(found.canUpdateAnyTicket);
          setCanUpdateAssignedTicket(found.canUpdateAssignedTicket);
          setCanManageMembers(found.canManageMembers);
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Failed to load item');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [isEdit, itemKey, kind]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!label.trim()) {
      setError('Label is required.');
      return;
    }
    setError(null);
    setConfirmOpen(true);
  };

  const confirmSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const trimmedLabel = label.trim();
      const trimmedKey = customKey.trim() || undefined;

      if (kind === 'statuses') {
        if (isEdit && itemKey) {
          await api.updateStatus(itemKey, {
            label: trimmedLabel,
            color,
            isClosed,
            sortOrder,
          });
        } else {
          await api.createStatus({
            key: trimmedKey,
            label: trimmedLabel,
            color,
            isClosed,
            sortOrder,
          });
        }
      } else if (kind === 'priorities') {
        if (isEdit && itemKey) {
          await api.updatePriority(itemKey, {
            label: trimmedLabel,
            color,
            sortOrder,
          });
        } else {
          await api.createPriority({
            key: trimmedKey,
            label: trimmedLabel,
            color,
            sortOrder,
          });
        }
      } else if (isEdit && itemKey) {
        await api.updateRole(itemKey, {
          label: trimmedLabel,
          canCreateTickets,
          canUpdateAnyTicket,
          canUpdateAssignedTicket,
          canManageMembers,
        });
      } else {
        await api.createRole({
          key: trimmedKey,
          label: trimmedLabel,
          canCreateTickets,
          canUpdateAnyTicket,
          canUpdateAssignedTicket,
          canManageMembers,
        });
      }

      setConfirmOpen(false);
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : `Failed to save ${entityName}`);
      setConfirmOpen(false);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <p className="muted">Loading {entityName.toLowerCase()}...</p>;
  }

  return (
    <section>
      <div className="section-header">
        <h2>{isEdit ? `Edit ${entityName}` : `New ${entityName}`}</h2>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          Back to {kind}
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {notFound ? (
        <div className="alert alert-error">
          {entityName} &quot;{itemKey}&quot; was not found.
        </div>
      ) : (
        <div className="card">
          <form className="form-grid" onSubmit={handleSubmit}>
            <label>
              Label
              <input
                type="text"
                required
                maxLength={40}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder={
                  kind === 'statuses'
                    ? 'e.g. On Hold'
                    : kind === 'priorities'
                      ? 'e.g. Critical'
                      : 'e.g. Supervisor'
                }
              />
            </label>

            {isEdit ? (
              <label>
                Key
                <input type="text" value={itemKey ?? ''} disabled />
              </label>
            ) : (
              <label>
                Key (optional)
                <input
                  type="text"
                  maxLength={40}
                  value={customKey}
                  onChange={(e) => setCustomKey(e.target.value)}
                  placeholder="Auto-generated from label if left blank"
                />
              </label>
            )}

            {kind !== 'roles' && (
              <div className="form-row">
                <label>
                  Color
                  <select value={color} onChange={(e) => setColor(e.target.value as LookupColor)}>
                    {COLORS.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Sort order
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={sortOrder}
                    onChange={(e) => setSortOrder(Number(e.target.value))}
                    style={{ width: 120 }}
                  />
                </label>
              </div>
            )}

            {kind === 'statuses' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <input
                  type="checkbox"
                  checked={isClosed}
                  disabled={itemKey === 'closed'}
                  onChange={(e) => setIsClosed(e.target.checked)}
                />
                <span>Locks ticket (closed) — prevents further edits and comments</span>
              </label>
            )}

            {kind === 'roles' && (
              <div className="form-grid" style={{ gap: '0.5rem' }}>
                <span style={{ fontWeight: 600 }}>Permissions</span>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="checkbox"
                    checked={canCreateTickets}
                    onChange={(e) => setCanCreateTickets(e.target.checked)}
                  />
                  <span>Create tickets and add comments</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="checkbox"
                    checked={canUpdateAssignedTicket}
                    onChange={(e) => setCanUpdateAssignedTicket(e.target.checked)}
                  />
                  <span>Update tickets assigned to self or unassigned</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="checkbox"
                    checked={canUpdateAnyTicket}
                    onChange={(e) => setCanUpdateAnyTicket(e.target.checked)}
                  />
                  <span>Update any ticket in the organization</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="checkbox"
                    checked={canManageMembers}
                    disabled={itemKey === 'admin'}
                    onChange={(e) => setCanManageMembers(e.target.checked)}
                  />
                  <span>Manage members and admin settings</span>
                </label>
              </div>
            )}

            <div className="form-row">
              <button type="submit" className="btn" disabled={saving}>
                {isEdit ? 'Save changes' : `Create ${entityName.toLowerCase()}`}
              </button>
              <button type="button" className="btn btn-secondary" onClick={onCancel}>
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmModal
        open={confirmOpen}
        title={isEdit ? `Save ${entityName.toLowerCase()}?` : `Create ${entityName.toLowerCase()}?`}
        message={
          isEdit
            ? `Save changes to "${label.trim()}" (${itemKey})?`
            : `Create new ${entityName.toLowerCase()} "${label.trim()}"?`
        }
        confirmLabel={isEdit ? 'Save' : 'Create'}
        busy={saving}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void confirmSave()}
      />
    </section>
  );
}
