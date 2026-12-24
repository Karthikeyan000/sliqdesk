CREATE TABLE organizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  email text NOT NULL CHECK (char_length(trim(email)) > 0),
  name text NOT NULL CHECK (char_length(trim(name)) > 0),
  password_hash text NOT NULL,
  role text NOT NULL CHECK (role IN ('admin', 'agent', 'viewer')),
  deactivated_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_org_id_id_uq UNIQUE (org_id, id)
);

CREATE UNIQUE INDEX users_email_lower_uq ON users (lower(email));
CREATE INDEX users_org_id_idx ON users (org_id);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX sessions_user_id_idx ON sessions (user_id);

CREATE TABLE tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  title text NOT NULL CHECK (char_length(trim(title)) > 0),
  description text NOT NULL,
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  priority text NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  assignee_id uuid NULL,
  created_by uuid NOT NULL,
  sla_due_at timestamptz NULL,
  overdue_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tickets_org_id_id_uq UNIQUE (org_id, id),
  -- Composite FKs enforce tenant isolation at the database level.
  -- Default MATCH SIMPLE lets assignee_id be NULL while rejecting cross-org IDs.
  CONSTRAINT tickets_assignee_same_org_fk
    FOREIGN KEY (org_id, assignee_id) REFERENCES users (org_id, id),
  CONSTRAINT tickets_created_by_same_org_fk
    FOREIGN KEY (org_id, created_by) REFERENCES users (org_id, id)
);

CREATE INDEX tickets_org_created_id_idx ON tickets (org_id, created_at DESC, id DESC);
CREATE INDEX tickets_org_status_idx ON tickets (org_id, status);
CREATE INDEX tickets_org_priority_idx ON tickets (org_id, priority);
CREATE INDEX tickets_org_assignee_idx ON tickets (org_id, assignee_id);
CREATE INDEX tickets_sla_due_at_idx ON tickets (sla_due_at) WHERE sla_due_at IS NOT NULL;

CREATE TABLE comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  ticket_id uuid NOT NULL,
  author_id uuid NOT NULL,
  body text NOT NULL CHECK (char_length(trim(body)) > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT comments_ticket_same_org_fk
    FOREIGN KEY (org_id, ticket_id) REFERENCES tickets (org_id, id) ON DELETE CASCADE,
  CONSTRAINT comments_author_same_org_fk
    FOREIGN KEY (org_id, author_id) REFERENCES users (org_id, id)
);

CREATE INDEX comments_org_ticket_created_idx ON comments (org_id, ticket_id, created_at);
