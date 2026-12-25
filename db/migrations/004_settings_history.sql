CREATE TABLE organization_settings_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  actor_id uuid NULL,
  previous_first_response_sla_minutes integer NULL,
  first_response_sla_minutes integer NOT NULL,
  previous_resolution_sla_minutes integer NULL,
  resolution_sla_minutes integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT org_settings_history_actor_same_org_fk
    FOREIGN KEY (org_id, actor_id) REFERENCES users (org_id, id)
);

CREATE INDEX org_settings_history_org_created_idx
  ON organization_settings_history (org_id, created_at DESC, id DESC);
