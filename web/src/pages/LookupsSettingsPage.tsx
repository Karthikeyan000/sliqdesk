import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ApiError, api } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import type {
  AuditEntityType,
  AuditLogItem,
  LookupColor,
  LookupUsagePlace,
  OrgLookups,
  OrgPriorityItem,
  OrgRoleItem,
  OrgStatusItem,
  PaginationMeta,
} from '../types';

interface LookupsSettingsPageProps {
  onBack: () => void;
}

type TabKey = 'statuses' | 'priorities' | 'roles';

const COLORS: LookupColor[] = ['blue', 'amber', 'green', 'red', 'purple', 'slate', 'gray'];

function formatUsage(places: LookupUsagePlace[]): string {
  if (places.length === 0) {
    return 'Unused';
  }
  return places.map((p) => `${p.count} ${p.place}${p.count === 1 ? '' : 's'}`).join(', ');
}

function tabToEntityType(tab: TabKey): AuditEntityType {
  if (tab === 'statuses') return 'status';
  if (tab === 'priorities') return 'priority';
  return 'role';
}

export function LookupsSettingsPage({ onBack }: LookupsSettingsPageProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('statuses');
  const [lookups, setLookups] = useState<OrgLookups>({ statuses: [], priorities: [], roles: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [history, setHistory] = useState<AuditLogItem[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPagination, setHistoryPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 5,
    total: 0,
    totalPages: 1,
  });

  // Add form state
  const [newLabel, setNewLabel] = useState('');
  const [newColor, setNewColor] = useState<LookupColor>('blue');
  const [newIsClosed, setNewIsClosed] = useState(false);
  const [newSortOrder, setNewSortOrder] = useState(10);
  const [newCanCreate, setNewCanCreate] = useState(false);
  const [newCanUpdateAny, setNewCanUpdateAny] = useState(false);
  const [newCanUpdateAssigned, setNewCanUpdateAssigned] = useState(false);
  const [newCanManageMembers, setNewCanManageMembers] = useState(false);
  const [saving, setSaving] = useState(false);

  // Inline edit state
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editColor, setEditColor] = useState<LookupColor>('blue');
  const [editIsClosed, setEditIsClosed] = useState(false);
  const [editSortOrder, setEditSortOrder] = useState(0);
  const [editCanCreate, setEditCanCreate] = useState(false);
  const [editCanUpdateAny, setEditCanUpdateAny] = useState(false);
  const [editCanUpdateAssigned, setEditCanUpdateAssigned] = useState(false);
  const [editCanManageMembers, setEditCanManageMembers] = useState(false);

  // Confirm delete or blocked-warning modal
  const [pendingDelete, setPendingDelete] = useState<{
    tab: TabKey;
    key: string;
    label: string;
  } | null>(null);
  const [blockedWarning, setBlockedWarning] = useState<{
    title: string;
    message: string;
    places: LookupUsagePlace[];
  } | null>(null);

  const loadLookups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api.getAdminLookups();
      setLookups(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load configuration');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async (tab: TabKey, page: number) => {
    try {
      const data = await api.listAuditLogs({
        entityType: tabToEntityType(tab),
        page,
        pageSize: 5,
      });
      setHistory(data.logs);
      setHistoryPagination(data.pagination);
    } catch {
      // Keep page usable even if audit history fails to load.
    }
  }, []);

  useEffect(() => {
    void loadLookups();
  }, [loadLookups]);

  useEffect(() => {
    void loadHistory(activeTab, historyPage);
  }, [activeTab, historyPage, loadHistory]);

  const handleTabChange = (tab: TabKey) => {
    setActiveTab(tab);
    setHistoryPage(1);
    setEditingKey(null);
    setError(null);
    setNotice(null);
    setNewLabel('');
  };

  const startEditStatus = (item: OrgStatusItem) => {
    setEditingKey(item.key);
    setEditLabel(item.label);
    setEditColor(item.color);
    setEditIsClosed(item.isClosed);
    setEditSortOrder(item.sortOrder);
    setError(null);
    setNotice(null);
  };

  const startEditPriority = (item: OrgPriorityItem) => {
    setEditingKey(item.key);
    setEditLabel(item.label);
    setEditColor(item.color);
    setEditSortOrder(item.sortOrder);
    setError(null);
    setNotice(null);
  };

  const startEditRole = (item: OrgRoleItem) => {
    setEditingKey(item.key);
    setEditLabel(item.label);
    setEditCanCreate(item.canCreateTickets);
    setEditCanUpdateAny(item.canUpdateAnyTicket);
    setEditCanUpdateAssigned(item.canUpdateAssignedTicket);
    setEditCanManageMembers(item.canManageMembers);
    setError(null);
    setNotice(null);
  };

  const handleSaveEdit = async () => {
    if (!editingKey) return;
    const trimmed = editLabel.trim();
    if (!trimmed) {
      setError('Label is required.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (activeTab === 'statuses') {
        await api.updateStatus(editingKey, {
          label: trimmed,
          color: editColor,
          isClosed: editIsClosed,
          sortOrder: editSortOrder,
        });
      } else if (activeTab === 'priorities') {
        await api.updatePriority(editingKey, {
          label: trimmed,
          color: editColor,
          sortOrder: editSortOrder,
        });
      } else {
        await api.updateRole(editingKey, {
          label: trimmed,
          canCreateTickets: editCanCreate,
          canUpdateAnyTicket: editCanUpdateAny,
          canUpdateAssignedTicket: editCanUpdateAssigned,
          canManageMembers: editCanManageMembers,
        });
      }
      setNotice(`Updated "${trimmed}".`);
      setEditingKey(null);
      await Promise.all([loadLookups(), loadHistory(activeTab, 1)]);
      setHistoryPage(1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update item');
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newLabel.trim();
    if (!trimmed) {
      setError('Label is required.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (activeTab === 'statuses') {
        await api.createStatus({
          label: trimmed,
          color: newColor,
          isClosed: newIsClosed,
          sortOrder: newSortOrder,
        });
        setNotice(`Status "${trimmed}" created.`);
      } else if (activeTab === 'priorities') {
        await api.createPriority({
          label: trimmed,
          color: newColor,
          sortOrder: newSortOrder,
        });
        setNotice(`Priority "${trimmed}" created.`);
      } else {
        await api.createRole({
          label: trimmed,
          canCreateTickets: newCanCreate,
          canUpdateAnyTicket: newCanUpdateAny,
          canUpdateAssignedTicket: newCanUpdateAssigned,
          canManageMembers: newCanManageMembers,
        });
        setNotice(`Role "${trimmed}" created.`);
      }
      setNewLabel('');
      setNewIsClosed(false);
      setNewCanCreate(false);
      setNewCanUpdateAny(false);
      setNewCanUpdateAssigned(false);
      setNewCanManageMembers(false);
      await Promise.all([loadLookups(), loadHistory(activeTab, 1)]);
      setHistoryPage(1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create item');
    } finally {
      setSaving(false);
    }
  };

  const requestDeleteStatus = (item: OrgStatusItem) => {
    if (item.key === 'open' || item.key === 'closed') {
      setBlockedWarning({
        title: `Cannot delete status "${item.label}"`,
        message: `"${item.key}" is a core workflow status and cannot be deleted.`,
        places: item.usagePlaces,
      });
      return;
    }
    if (item.usageCount > 0) {
      setBlockedWarning({
        title: `Cannot delete status "${item.label}"`,
        message: `Deleting "${item.label}" (${item.key}) is not allowed because it is already used in ${formatUsage(item.usagePlaces)}.`,
        places: item.usagePlaces,
      });
      return;
    }
    setPendingDelete({ tab: 'statuses', key: item.key, label: item.label });
  };

  const requestDeletePriority = (item: OrgPriorityItem) => {
    if (item.usageCount > 0) {
      setBlockedWarning({
        title: `Cannot delete priority "${item.label}"`,
        message: `Deleting "${item.label}" (${item.key}) is not allowed because it is already used in ${formatUsage(item.usagePlaces)}.`,
        places: item.usagePlaces,
      });
      return;
    }
    setPendingDelete({ tab: 'priorities', key: item.key, label: item.label });
  };

  const requestDeleteRole = (item: OrgRoleItem) => {
    if (item.key === 'admin') {
      setBlockedWarning({
        title: `Cannot delete role "${item.label}"`,
        message: 'The "admin" role is required for organization management and cannot be deleted.',
        places: item.usagePlaces,
      });
      return;
    }
    if (item.usageCount > 0) {
      setBlockedWarning({
        title: `Cannot delete role "${item.label}"`,
        message: `Deleting "${item.label}" (${item.key}) is not allowed because it is already assigned to ${formatUsage(item.usagePlaces)}.`,
        places: item.usagePlaces,
      });
      return;
    }
    setPendingDelete({ tab: 'roles', key: item.key, label: item.label });
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setError(null);
    setNotice(null);
    try {
      if (pendingDelete.tab === 'statuses') {
        await api.deleteStatus(pendingDelete.key);
      } else if (pendingDelete.tab === 'priorities') {
        await api.deletePriority(pendingDelete.key);
      } else {
        await api.deleteRole(pendingDelete.key);
      }
      setNotice(`Deleted "${pendingDelete.label}".`);
      setPendingDelete(null);
      await Promise.all([loadLookups(), loadHistory(activeTab, 1)]);
      setHistoryPage(1);
    } catch (err) {
      setPendingDelete(null);
      if (err instanceof ApiError && err.status === 409) {
        setBlockedWarning({
          title: `Cannot delete "${pendingDelete.label}"`,
          message: err.message,
          places: [],
        });
      } else {
        setError(err instanceof ApiError ? err.message : 'Failed to delete item');
      }
    }
  };

  return (
    <section>
      <div className="section-header">
        <h2>Statuses, Priorities &amp; Roles</h2>
        <button type="button" className="btn btn-secondary" onClick={onBack}>
          Back to settings
        </button>
      </div>

      <div className="tabs" role="tablist" aria-label="Configuration sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'statuses'}
          className={`tab-btn ${activeTab === 'statuses' ? 'active' : ''}`}
          onClick={() => handleTabChange('statuses')}
        >
          Statuses ({lookups.statuses.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'priorities'}
          className={`tab-btn ${activeTab === 'priorities' ? 'active' : ''}`}
          onClick={() => handleTabChange('priorities')}
        >
          Priorities ({lookups.priorities.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'roles'}
          className={`tab-btn ${activeTab === 'roles' ? 'active' : ''}`}
          onClick={() => handleTabChange('roles')}
        >
          Roles ({lookups.roles.length})
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>
          Add new{' '}
          {activeTab === 'statuses' ? 'status' : activeTab === 'priorities' ? 'priority' : 'role'}
        </h3>
        <form
          onSubmit={(e) => void handleCreate(e)}
          style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end' }}
        >
          <label className="field" style={{ margin: 0, minWidth: '180px' }}>
            <span>Label</span>
            <input
              type="text"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder={
                activeTab === 'statuses'
                  ? 'e.g. On Hold'
                  : activeTab === 'priorities'
                    ? 'e.g. Critical'
                    : 'e.g. Supervisor'
              }
              maxLength={40}
              required
            />
          </label>

          {activeTab !== 'roles' && (
            <>
              <label className="field" style={{ margin: 0 }}>
                <span>Color</span>
                <select
                  value={newColor}
                  onChange={(e) => setNewColor(e.target.value as LookupColor)}
                >
                  {COLORS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field" style={{ margin: 0, width: '90px' }}>
                <span>Order</span>
                <input
                  type="number"
                  min={0}
                  max={999}
                  value={newSortOrder}
                  onChange={(e) => setNewSortOrder(Number(e.target.value))}
                />
              </label>
            </>
          )}

          {activeTab === 'statuses' && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                paddingBottom: '0.5rem',
              }}
            >
              <input
                type="checkbox"
                checked={newIsClosed}
                onChange={(e) => setNewIsClosed(e.target.checked)}
              />
              <span>Locks ticket (closed)</span>
            </label>
          )}

          {activeTab === 'roles' && (
            <div
              style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', paddingBottom: '0.4rem' }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <input
                  type="checkbox"
                  checked={newCanCreate}
                  onChange={(e) => setNewCanCreate(e.target.checked)}
                />
                <span>Create/comment</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <input
                  type="checkbox"
                  checked={newCanUpdateAssigned}
                  onChange={(e) => setNewCanUpdateAssigned(e.target.checked)}
                />
                <span>Edit own/unassigned</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <input
                  type="checkbox"
                  checked={newCanUpdateAny}
                  onChange={(e) => setNewCanUpdateAny(e.target.checked)}
                />
                <span>Edit any ticket</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <input
                  type="checkbox"
                  checked={newCanManageMembers}
                  onChange={(e) => setNewCanManageMembers(e.target.checked)}
                />
                <span>Admin settings</span>
              </label>
            </div>
          )}

          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Adding...' : 'Add'}
          </button>
        </form>
      </div>

      <div className="card">
        {loading ? (
          <p className="muted">Loading...</p>
        ) : activeTab === 'statuses' ? (
          <table className="table">
            <thead>
              <tr>
                <th>Label</th>
                <th>Key</th>
                <th>Closed?</th>
                <th>Usage</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {lookups.statuses.map((item) => {
                const isEditing = editingKey === item.key;
                return (
                  <tr key={item.key}>
                    <td>
                      {isEditing ? (
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            value={editLabel}
                            maxLength={40}
                            onChange={(e) => setEditLabel(e.target.value)}
                            style={{ width: 130 }}
                          />
                          <select
                            value={editColor}
                            onChange={(e) => setEditColor(e.target.value as LookupColor)}
                          >
                            {COLORS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            min={0}
                            max={999}
                            value={editSortOrder}
                            onChange={(e) => setEditSortOrder(Number(e.target.value))}
                            style={{ width: 64 }}
                          />
                        </div>
                      ) : (
                        <span className="badge">{item.label}</span>
                      )}
                    </td>
                    <td className="muted">{item.key}</td>
                    <td>
                      {isEditing ? (
                        <input
                          type="checkbox"
                          checked={editIsClosed}
                          disabled={item.key === 'closed'}
                          onChange={(e) => setEditIsClosed(e.target.checked)}
                        />
                      ) : item.isClosed ? (
                        'Yes'
                      ) : (
                        'No'
                      )}
                    </td>
                    <td>
                      <span className={item.usageCount > 0 ? 'badge badge-amber' : 'muted'}>
                        {formatUsage(item.usagePlaces)}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={saving}
                              onClick={() => void handleSaveEdit()}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={saving}
                              onClick={() => setEditingKey(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => startEditStatus(item)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => requestDeleteStatus(item)}
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : activeTab === 'priorities' ? (
          <table className="table">
            <thead>
              <tr>
                <th>Label</th>
                <th>Key</th>
                <th>Order</th>
                <th>Usage</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {lookups.priorities.map((item) => {
                const isEditing = editingKey === item.key;
                return (
                  <tr key={item.key}>
                    <td>
                      {isEditing ? (
                        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                          <input
                            type="text"
                            value={editLabel}
                            maxLength={40}
                            onChange={(e) => setEditLabel(e.target.value)}
                            style={{ width: 130 }}
                          />
                          <select
                            value={editColor}
                            onChange={(e) => setEditColor(e.target.value as LookupColor)}
                          >
                            {COLORS.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <span className="badge">{item.label}</span>
                      )}
                    </td>
                    <td className="muted">{item.key}</td>
                    <td>
                      {isEditing ? (
                        <input
                          type="number"
                          min={0}
                          max={999}
                          value={editSortOrder}
                          onChange={(e) => setEditSortOrder(Number(e.target.value))}
                          style={{ width: 64 }}
                        />
                      ) : (
                        item.sortOrder
                      )}
                    </td>
                    <td>
                      <span className={item.usageCount > 0 ? 'badge badge-amber' : 'muted'}>
                        {formatUsage(item.usagePlaces)}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={saving}
                              onClick={() => void handleSaveEdit()}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={saving}
                              onClick={() => setEditingKey(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => startEditPriority(item)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => requestDeletePriority(item)}
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Label</th>
                <th>Key</th>
                <th>Permissions</th>
                <th>Usage</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {lookups.roles.map((item) => {
                const isEditing = editingKey === item.key;
                return (
                  <tr key={item.key}>
                    <td>
                      {isEditing ? (
                        <input
                          type="text"
                          value={editLabel}
                          maxLength={40}
                          onChange={(e) => setEditLabel(e.target.value)}
                          style={{ width: 130 }}
                        />
                      ) : (
                        <strong>{item.label}</strong>
                      )}
                    </td>
                    <td className="muted">{item.key}</td>
                    <td className="muted" style={{ fontSize: '0.85rem' }}>
                      {isEditing ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <input
                              type="checkbox"
                              checked={editCanCreate}
                              onChange={(e) => setEditCanCreate(e.target.checked)}
                            />
                            <span>Create/comment</span>
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <input
                              type="checkbox"
                              checked={editCanUpdateAssigned}
                              onChange={(e) => setEditCanUpdateAssigned(e.target.checked)}
                            />
                            <span>Edit own/unassigned</span>
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <input
                              type="checkbox"
                              checked={editCanUpdateAny}
                              onChange={(e) => setEditCanUpdateAny(e.target.checked)}
                            />
                            <span>Edit any</span>
                          </label>
                          <label style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                            <input
                              type="checkbox"
                              checked={editCanManageMembers}
                              disabled={item.key === 'admin'}
                              onChange={(e) => setEditCanManageMembers(e.target.checked)}
                            />
                            <span>Admin</span>
                          </label>
                        </div>
                      ) : (
                        [
                          item.canCreateTickets ? 'Create/comment' : null,
                          item.canUpdateAnyTicket
                            ? 'Edit any ticket'
                            : item.canUpdateAssignedTicket
                              ? 'Edit own/unassigned'
                              : null,
                          item.canManageMembers ? 'Admin' : null,
                        ]
                          .filter(Boolean)
                          .join(', ') || 'View only'
                      )}
                    </td>
                    <td>
                      <span className={item.usageCount > 0 ? 'badge badge-amber' : 'muted'}>
                        {formatUsage(item.usagePlaces)}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              className="btn btn-primary"
                              disabled={saving}
                              onClick={() => void handleSaveEdit()}
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              disabled={saving}
                              onClick={() => setEditingKey(null)}
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => startEditRole(item)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => requestDeleteRole(item)}
                            >
                              Delete
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Change History</h3>
        {history.length === 0 ? (
          <p className="muted">No changes recorded yet for this section.</p>
        ) : (
          <>
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Changed By</th>
                  <th>Action</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {history.map((log) => (
                  <tr key={log.id}>
                    <td className="muted">{new Date(log.createdAt).toLocaleString()}</td>
                    <td>
                      {log.actorName ?? 'System'}{' '}
                      {log.actorRole && <span className="badge">{log.actorRole}</span>}
                    </td>
                    <td>
                      <span className="badge">{log.action}</span>
                    </td>
                    <td>{log.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="pagination">
              <span className="muted">
                Page {historyPagination.page} of {historyPagination.totalPages} (
                {historyPagination.total} total)
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={historyPage <= 1}
                  onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={historyPage >= historyPagination.totalPages}
                  onClick={() => setHistoryPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <ConfirmModal
        open={pendingDelete !== null}
        title={pendingDelete ? `Delete "${pendingDelete.label}"?` : ''}
        message={
          pendingDelete
            ? `Are you sure you want to permanently delete "${pendingDelete.label}" (${pendingDelete.key})?`
            : ''
        }
        confirmLabel="Delete"
        variant="danger"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />

      <ConfirmModal
        open={blockedWarning !== null}
        title={blockedWarning?.title ?? ''}
        message={blockedWarning?.message ?? ''}
        confirmLabel="Close"
        cancelLabel="Dismiss"
        onConfirm={() => setBlockedWarning(null)}
        onCancel={() => setBlockedWarning(null)}
      />
    </section>
  );
}
