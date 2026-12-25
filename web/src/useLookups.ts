import { useEffect, useState } from 'react';
import { api } from './api';
import type { OrgLookups } from './types';

const DEFAULT_LOOKUPS: OrgLookups = {
  statuses: [
    {
      orgId: '',
      key: 'open',
      label: 'Open',
      color: 'blue',
      isClosed: false,
      sortOrder: 1,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
    {
      orgId: '',
      key: 'in_progress',
      label: 'In Progress',
      color: 'amber',
      isClosed: false,
      sortOrder: 2,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
    {
      orgId: '',
      key: 'resolved',
      label: 'Resolved',
      color: 'green',
      isClosed: false,
      sortOrder: 3,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
    {
      orgId: '',
      key: 'closed',
      label: 'Closed',
      color: 'gray',
      isClosed: true,
      sortOrder: 4,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
  ],
  priorities: [
    {
      orgId: '',
      key: 'low',
      label: 'Low',
      color: 'gray',
      sortOrder: 1,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
    {
      orgId: '',
      key: 'medium',
      label: 'Medium',
      color: 'purple',
      sortOrder: 2,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
    {
      orgId: '',
      key: 'high',
      label: 'High',
      color: 'amber',
      sortOrder: 3,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
    {
      orgId: '',
      key: 'urgent',
      label: 'Urgent',
      color: 'red',
      sortOrder: 4,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
  ],
  roles: [
    {
      orgId: '',
      key: 'admin',
      label: 'Admin',
      canCreateTickets: true,
      canUpdateAnyTicket: true,
      canUpdateAssignedTicket: true,
      canManageMembers: true,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
    {
      orgId: '',
      key: 'agent',
      label: 'Agent',
      canCreateTickets: true,
      canUpdateAnyTicket: false,
      canUpdateAssignedTicket: true,
      canManageMembers: false,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
    {
      orgId: '',
      key: 'viewer',
      label: 'Viewer',
      canCreateTickets: false,
      canUpdateAnyTicket: false,
      canUpdateAssignedTicket: false,
      canManageMembers: false,
      isSystem: true,
      createdAt: '',
      usageCount: 0,
      usagePlaces: [],
    },
  ],
};

export function useLookups(): OrgLookups {
  const [lookups, setLookups] = useState<OrgLookups>(DEFAULT_LOOKUPS);

  useEffect(() => {
    let active = true;
    api
      .getLookups()
      .then((data) => {
        if (active) {
          setLookups(data);
        }
      })
      .catch(() => {
        // Keep safe defaults if lookup fetch fails.
      });
    return () => {
      active = false;
    };
  }, []);

  return lookups;
}
