import { MembersIcon, SettingsIcon, TicketsIcon } from '../components/Icons';

interface SettingsPageProps {
  onOpenMembers: () => void;
  onOpenSla: () => void;
  onOpenLookups: () => void;
}

export function SettingsPage({ onOpenMembers, onOpenSla, onOpenLookups }: SettingsPageProps) {
  return (
    <section>
      <div className="section-header">
        <h2>Settings</h2>
      </div>

      <div className="settings-grid">
        <button type="button" className="settings-card" onClick={onOpenMembers}>
          <span className="settings-card-icon">
            <MembersIcon size={24} />
          </span>
          <span className="settings-card-title">Manage Members</span>
          <span className="settings-card-desc">
            Add teammates, update roles, and remove organization access.
          </span>
        </button>

        <button type="button" className="settings-card" onClick={onOpenSla}>
          <span className="settings-card-icon">
            <SettingsIcon size={24} />
          </span>
          <span className="settings-card-title">SLA Configuration</span>
          <span className="settings-card-desc">
            Set First Response and Resolution SLA targets for high/urgent tickets.
          </span>
        </button>

        <button type="button" className="settings-card" onClick={onOpenLookups}>
          <span className="settings-card-icon">
            <TicketsIcon size={24} />
          </span>
          <span className="settings-card-title">Statuses, Priorities &amp; Roles</span>
          <span className="settings-card-desc">
            Configure custom workflow values and permissions. Deleting values in use is blocked.
          </span>
        </button>
      </div>
    </section>
  );
}
