import { MembersIcon, SettingsIcon } from '../components/Icons';

interface SettingsPageProps {
  onOpenMembers: () => void;
  onOpenSla: () => void;
}

export function SettingsPage({ onOpenMembers, onOpenSla }: SettingsPageProps) {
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
      </div>
    </section>
  );
}
