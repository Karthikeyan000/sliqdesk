-- Configurable per-organization statuses, priorities, roles, and shared admin audit log.

CREATE TABLE org_statuses (
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  label text NOT NULL CHECK (char_length(trim(label)) > 0 AND char_length(label) <= 40),
  color text NOT NULL DEFAULT 'slate'
    CHECK (color IN ('slate', 'blue', 'amber', 'green', 'red', 'purple', 'gray')),
  is_closed boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, key)
);

CREATE INDEX org_statuses_org_sort_idx ON org_statuses (org_id, sort_order, key);

CREATE TABLE org_priorities (
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  label text NOT NULL CHECK (char_length(trim(label)) > 0 AND char_length(label) <= 40),
  color text NOT NULL DEFAULT 'slate'
    CHECK (color IN ('slate', 'blue', 'amber', 'green', 'red', 'purple', 'gray')),
  sort_order integer NOT NULL DEFAULT 0,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, key)
);

CREATE INDEX org_priorities_org_sort_idx ON org_priorities (org_id, sort_order, key);

CREATE TABLE org_roles (
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  label text NOT NULL CHECK (char_length(trim(label)) > 0 AND char_length(label) <= 40),
  can_create_tickets boolean NOT NULL DEFAULT false,
  can_update_any_ticket boolean NOT NULL DEFAULT false,
  can_update_assigned_ticket boolean NOT NULL DEFAULT false,
  can_manage_members boolean NOT NULL DEFAULT false,
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, key)
);

CREATE INDEX org_roles_org_key_idx ON org_roles (org_id, key);

CREATE TABLE audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id uuid NULL,
  entity_type text NOT NULL CHECK (entity_type IN ('status', 'priority', 'role', 'member')),
  entity_key text NOT NULL CHECK (char_length(trim(entity_key)) > 0),
  action text NOT NULL CHECK (action IN ('created', 'updated', 'deleted')),
  summary text NOT NULL CHECK (char_length(trim(summary)) > 0),
  changes jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT audit_logs_actor_same_org_fk
    FOREIGN KEY (org_id, actor_id) REFERENCES users (org_id, id)
);

CREATE INDEX audit_logs_org_created_idx ON audit_logs (org_id, created_at DESC, id DESC);
CREATE INDEX audit_logs_org_entity_created_idx ON audit_logs (org_id, entity_type, created_at DESC, id DESC);

-- Backfill defaults for existing organizations.
INSERT INTO org_statuses (org_id, key, label, color, is_closed, sort_order, is_system)
SELECT o.id, s.key, s.label, s.color, s.is_closed, s.sort_order, true
FROM organizations o
CROSS JOIN (
  VALUES
    ('open', 'Open', 'blue', false, 1),
    ('in_progress', 'In Progress', 'amber', false, 2),
    ('resolved', 'Resolved', 'green', false, 3),
    ('closed', 'Closed', 'gray', true, 4)
) AS s(key, label, color, is_closed, sort_order)
ON CONFLICT (org_id, key) DO NOTHING;

INSERT INTO org_priorities (org_id, key, label, color, sort_order, is_system)
SELECT o.id, p.key, p.label, p.color, p.sort_order, true
FROM organizations o
CROSS JOIN (
  VALUES
    ('low', 'Low', 'gray', 1),
    ('medium', 'Medium', 'purple', 2),
    ('high', 'High', 'amber', 3),
    ('urgent', 'Urgent', 'red', 4)
) AS p(key, label, color, sort_order)
ON CONFLICT (org_id, key) DO NOTHING;

INSERT INTO org_roles (
  org_id, key, label,
  can_create_tickets, can_update_any_ticket, can_update_assigned_ticket, can_manage_members,
  is_system
)
SELECT o.id, r.key, r.label, r.can_create, r.can_update_any, r.can_update_assigned, r.can_manage, true
FROM organizations o
CROSS JOIN (
  VALUES
    ('admin', 'Admin', true, true, true, true),
    ('agent', 'Agent', true, false, true, false),
    ('viewer', 'Viewer', false, false, false, false)
) AS r(key, label, can_create, can_update_any, can_update_assigned, can_manage)
ON CONFLICT (org_id, key) DO NOTHING;

-- Replace static CHECK constraints with composite same-org foreign keys.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check;
ALTER TABLE users
  ADD CONSTRAINT users_role_same_org_fk
  FOREIGN KEY (org_id, role) REFERENCES org_roles (org_id, key);

ALTER TABLE tickets DROP CONSTRAINT IF EXISTS tickets_status_check;
ALTER TABLE tickets DROP CONSTRAINT IF EXISTS tickets_priority_check;
ALTER TABLE tickets
  ADD CONSTRAINT tickets_status_same_org_fk
  FOREIGN KEY (org_id, status) REFERENCES org_statuses (org_id, key);
ALTER TABLE tickets
  ADD CONSTRAINT tickets_priority_same_org_fk
  FOREIGN KEY (org_id, priority) REFERENCES org_priorities (org_id, key);

ALTER TABLE organization_sla_policies DROP CONSTRAINT IF EXISTS organization_sla_policies_priority_check;
ALTER TABLE organization_sla_policies
  ADD CONSTRAINT org_sla_policies_priority_same_org_fk
  FOREIGN KEY (org_id, priority) REFERENCES org_priorities (org_id, key);

ALTER TABLE organization_settings DROP CONSTRAINT IF EXISTS organization_settings_frt_stop_status_check;
ALTER TABLE organization_settings DROP CONSTRAINT IF EXISTS organization_settings_resolution_stop_status_check;
ALTER TABLE organization_settings
  ADD CONSTRAINT org_settings_frt_stop_same_org_fk
  FOREIGN KEY (org_id, frt_stop_status) REFERENCES org_statuses (org_id, key);
ALTER TABLE organization_settings
  ADD CONSTRAINT org_settings_res_stop_same_org_fk
  FOREIGN KEY (org_id, resolution_stop_status) REFERENCES org_statuses (org_id, key);

ALTER TABLE organization_settings_history
  DROP CONSTRAINT IF EXISTS organization_settings_history_priority_check,
  DROP CONSTRAINT IF EXISTS organization_settings_history_previous_frt_stop_status_check,
  DROP CONSTRAINT IF EXISTS organization_settings_history_frt_stop_status_check,
  DROP CONSTRAINT IF EXISTS organization_settings_history_previous_resolution_stop_status_c,
  DROP CONSTRAINT IF EXISTS organization_settings_history_previous_resolution_stop_stat_check,
  DROP CONSTRAINT IF EXISTS organization_settings_history_resolution_stop_status_check;
