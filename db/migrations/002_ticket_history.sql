CREATE TABLE ticket_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id),
  ticket_id uuid NOT NULL,
  -- NULL actor_id represents automated system actions (for example, SLA worker alerts).
  actor_id uuid NULL,
  action text NOT NULL CHECK (
    action IN (
      'created',
      'status_changed',
      'priority_changed',
      'assignee_changed',
      'comment_added',
      'sla_overdue'
    )
  ),
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ticket_history_ticket_same_org_fk
    FOREIGN KEY (org_id, ticket_id) REFERENCES tickets (org_id, id) ON DELETE CASCADE,
  CONSTRAINT ticket_history_actor_same_org_fk
    FOREIGN KEY (org_id, actor_id) REFERENCES users (org_id, id)
);

CREATE INDEX ticket_history_org_ticket_created_idx
  ON ticket_history (org_id, ticket_id, created_at ASC, id ASC);

-- Backfill creation entries for tickets created before this migration ran.
INSERT INTO ticket_history (org_id, ticket_id, actor_id, action, details, created_at)
SELECT t.org_id,
       t.id,
       t.created_by,
       'created',
       jsonb_build_object('priority', t.priority, 'status', t.status),
       t.created_at
FROM tickets t
WHERE NOT EXISTS (
  SELECT 1 FROM ticket_history h
  WHERE h.org_id = t.org_id AND h.ticket_id = t.id AND h.action = 'created'
);
