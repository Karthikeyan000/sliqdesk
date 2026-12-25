import { useEffect, useRef, useState } from 'react';
import type { User } from '../types';
import { LogoutIcon } from './Icons';

interface ProfileMenuProps {
  user: User;
  onLogout: () => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return '?';
  }
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

export function ProfileMenu({ user, onLogout }: ProfileMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      return;
    }

    const handleClickOutside = (evt: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(evt.target as Node)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const initials = getInitials(user.name);

  return (
    <div className="profile-menu" ref={containerRef}>
      <button
        type="button"
        className={`profile-trigger ${open ? 'open' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Open profile menu"
        title={user.name}
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="avatar-circle">{initials}</span>
      </button>

      {open && (
        <div className="profile-dropdown" role="menu">
          <div className="profile-dropdown-header">
            <span className="avatar-circle avatar-lg">{initials}</span>
            <div className="profile-dropdown-info">
              <div className="profile-dropdown-name">{user.name}</div>
              <div className="profile-dropdown-email">{user.email}</div>
              <span className="badge badge-role" style={{ marginTop: '0.35rem' }}>
                {user.role}
              </span>
            </div>
          </div>

          <div className="profile-dropdown-divider" />

          <button
            type="button"
            role="menuitem"
            className="profile-dropdown-action"
            onClick={() => {
              setOpen(false);
              onLogout();
            }}
          >
            <LogoutIcon size={17} />
            <span>Log out</span>
          </button>
        </div>
      )}
    </div>
  );
}
