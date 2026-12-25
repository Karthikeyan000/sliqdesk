import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, api } from '../api';
import { ConfirmModal } from '../components/ConfirmModal';
import { LogoLoader } from '../components/LogoLoader';
import type { LookupRouteKind } from '../router';
import type {
  AuditEntityType,
  AuditLogItem,
  LookupUsagePlace,
  OrgLookups,
  OrgPriorityItem,
  OrgRoleItem,
  OrgStatusItem,
  PaginationMeta,
} from '../types';

interface LookupsSettingsPageProps {
  initialTab?: LookupRouteKind;
  onBack: () => void;
  onTabChange: (tab: LookupRouteKind) => void;
  onNew: (kind: LookupRouteKind) => void;
  onEdit: (kind: LookupRouteKind, key: string) => void;
}

function formatUsage(places: LookupUsagePlace[]): string {
  if (places.length === 0) {
    return 'Unused';
  }
  return places.map((p) => `${p.count} ${p.place}${p.count === 1 ? '' : 's'}`).join(', ');
}

function tabToEntityType(tab: LookupRouteKind): AuditEntityType {
  if (tab === 'statuses') return 'status';
  if (tab === 'priorities') return 'priority';
  return 'role';
}

function newButtonLabel(tab: LookupRouteKind): string {
  if (tab === 'statuses') return 'New status';
  if (tab === 'priorities') return 'New priority';
  return 'New role';
}

export function LookupsSettingsPage({
  initialTab = 'statuses',
  onBack,
  onTabChange,
  onNew,
  onEdit,
}: LookupsSettingsPageProps) {
  const [activeTab, setActiveTab] = useState<LookupRouteKind>(initialTab);
  const [lookups, setLookups] = useState<OrgLookups>({ statuses: [], priorities: [], roles: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState('');
  const [sortBy, setSortBy] = useState<'label' | 'key' | 'extra' | 'usage'>('label');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [history, setHistory] = useState<AuditLogItem[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPagination, setHistoryPagination] = useState<PaginationMeta>({
    page: 1,
    pageSize: 5,
    total: 0,
    totalPages: 1,
  });

  const [pendingDelete, setPendingDelete] = useState<{
    tab: LookupRouteKind;
    key: string;
    label: string;
  } | null>(null);
  const [blockedWarning, setBlockedWarning] = useState<{
    title: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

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

  const loadHistory = useCallback(async (tab: LookupRouteKind, page: number) => {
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

  const handleTabChange = (tab: LookupRouteKind) => {
    setActiveTab(tab);
    setHistoryPage(1);
    setSearchInput('');
    setSortBy('label');
    setSortDir('asc');
    setError(null);
    setNotice(null);
    onTabChange(tab);
  };

  const toggleSort = (col: 'label' | 'key' | 'extra' | 'usage') => {
    if (sortBy === col) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(col);
      setSortDir('asc');
    }
  };

  const sortIndicator = (col: 'label' | 'key' | 'extra' | 'usage'): string => {
    if (sortBy !== col) return '↕';
    return sortDir === 'asc' ? '↑' : '↓';
  };

  const rolePermissionsText = (item: OrgRoleItem): string =>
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
      .join(', ') || 'View only';

  const visibleStatuses = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    const filtered = q
      ? lookups.statuses.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.key.toLowerCase().includes(q) ||
            (item.isClosed ? 'yes closed' : 'no open').includes(q),
        )
      : lookups.statuses;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'label') cmp = a.label.localeCompare(b.label);
      else if (sortBy === 'key') cmp = a.key.localeCompare(b.key);
      else if (sortBy === 'extra') cmp = Number(a.isClosed) - Number(b.isClosed);
      else cmp = a.usageCount - b.usageCount;
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [lookups.statuses, searchInput, sortBy, sortDir]);

  const visiblePriorities = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    const filtered = q
      ? lookups.priorities.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.key.toLowerCase().includes(q) ||
            String(item.sortOrder).includes(q),
        )
      : lookups.priorities;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'label') cmp = a.label.localeCompare(b.label);
      else if (sortBy === 'key') cmp = a.key.localeCompare(b.key);
      else if (sortBy === 'extra') cmp = a.sortOrder - b.sortOrder;
      else cmp = a.usageCount - b.usageCount;
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [lookups.priorities, searchInput, sortBy, sortDir]);

  const visibleRoles = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    const filtered = q
      ? lookups.roles.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.key.toLowerCase().includes(q) ||
            rolePermissionsText(item).toLowerCase().includes(q),
        )
      : lookups.roles;
    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'label') cmp = a.label.localeCompare(b.label);
      else if (sortBy === 'key') cmp = a.key.localeCompare(b.key);
      else if (sortBy === 'extra')
        cmp = rolePermissionsText(a).localeCompare(rolePermissionsText(b));
      else cmp = a.usageCount - b.usageCount;
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [lookups.roles, searchInput, sortBy, sortDir]);

  const requestDeleteStatus = (item: OrgStatusItem) => {
    if (item.key === 'open' || item.key === 'closed') {
      setBlockedWarning({
        title: `Cannot delete status "${item.label}"`,
        message: `"${item.key}" is a core workflow status and cannot be deleted.`,
      });
      return;
    }
    if (item.usageCount > 0) {
      setBlockedWarning({
        title: `Cannot delete status "${item.label}"`,
        message: `Deleting "${item.label}" (${item.key}) is not allowed because it is already used in ${formatUsage(item.usagePlaces)}.`,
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
      });
      return;
    }
    if (item.usageCount > 0) {
      setBlockedWarning({
        title: `Cannot delete role "${item.label}"`,
        message: `Deleting "${item.label}" (${item.key}) is not allowed because it is already assigned to ${formatUsage(item.usagePlaces)}.`,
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
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button type="button" className="btn btn-accent" onClick={() => onNew(activeTab)}>
            {newButtonLabel(activeTab)}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onBack}>
            Back to settings
          </button>
        </div>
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
        <div className="form-row" style={{ marginBottom: '1rem' }}>
          <label className="search-field">
            Search
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                activeTab === 'statuses'
                  ? 'Search status label or key...'
                  : activeTab === 'priorities'
                    ? 'Search priority label or key...'
                    : 'Search role label, key, or permission...'
              }
            />
          </label>
        </div>

        {loading ? (
          <LogoLoader label={`Loading ${activeTab}...`} />
        ) : activeTab === 'statuses' ? (
          visibleStatuses.length === 0 ? (
            <p className="muted">No statuses match your search.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('label')}>
                      Label <span className="sort-icon">{sortIndicator('label')}</span>
                    </button>
                  </th>
                  <th>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('key')}>
                      Key <span className="sort-icon">{sortIndicator('key')}</span>
                    </button>
                  </th>
                  <th>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('extra')}>
                      Closed? <span className="sort-icon">{sortIndicator('extra')}</span>
                    </button>
                  </th>
                  <th>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('usage')}>
                      Usage <span className="sort-icon">{sortIndicator('usage')}</span>
                    </button>
                  </th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visibleStatuses.map((item) => (
                  <tr key={item.key}>
                    <td>
                      <span className="badge">{item.label}</span>
                    </td>
                    <td className="muted">{item.key}</td>
                    <td>{item.isClosed ? 'Yes' : 'No'}</td>
                    <td>
                      <span className={item.usageCount > 0 ? 'badge badge-amber' : 'muted'}>
                        {formatUsage(item.usagePlaces)}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => onEdit('statuses', item.key)}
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : activeTab === 'priorities' ? (
          visiblePriorities.length === 0 ? (
            <p className="muted">No priorities match your search.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('label')}>
                      Label <span className="sort-icon">{sortIndicator('label')}</span>
                    </button>
                  </th>
                  <th>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('key')}>
                      Key <span className="sort-icon">{sortIndicator('key')}</span>
                    </button>
                  </th>
                  <th>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('extra')}>
                      Order <span className="sort-icon">{sortIndicator('extra')}</span>
                    </button>
                  </th>
                  <th>
                    <button type="button" className="sort-btn" onClick={() => toggleSort('usage')}>
                      Usage <span className="sort-icon">{sortIndicator('usage')}</span>
                    </button>
                  </th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {visiblePriorities.map((item) => (
                  <tr key={item.key}>
                    <td>
                      <span className="badge">{item.label}</span>
                    </td>
                    <td className="muted">{item.key}</td>
                    <td>{item.sortOrder}</td>
                    <td>
                      <span className={item.usageCount > 0 ? 'badge badge-amber' : 'muted'}>
                        {formatUsage(item.usagePlaces)}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => onEdit('priorities', item.key)}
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
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : visibleRoles.length === 0 ? (
          <p className="muted">No roles match your search.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('label')}>
                    Label <span className="sort-icon">{sortIndicator('label')}</span>
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('key')}>
                    Key <span className="sort-icon">{sortIndicator('key')}</span>
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('extra')}>
                    Permissions <span className="sort-icon">{sortIndicator('extra')}</span>
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-btn" onClick={() => toggleSort('usage')}>
                    Usage <span className="sort-icon">{sortIndicator('usage')}</span>
                  </button>
                </th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {visibleRoles.map((item) => (
                <tr key={item.key}>
                  <td>
                    <strong>{item.label}</strong>
                  </td>
                  <td className="muted">{item.key}</td>
                  <td className="muted" style={{ fontSize: '0.85rem' }}>
                    {rolePermissionsText(item)}
                  </td>
                  <td>
                    <span className={item.usageCount > 0 ? 'badge badge-amber' : 'muted'}>
                      {formatUsage(item.usagePlaces)}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        onClick={() => onEdit('roles', item.key)}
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
                    </div>
                  </td>
                </tr>
              ))}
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
