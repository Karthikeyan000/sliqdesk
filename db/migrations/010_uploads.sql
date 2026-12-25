CREATE TABLE uploads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  data bytea NOT NULL,
  size_bytes integer NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 2097152),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uploads_uploader_same_org_fk
    FOREIGN KEY (org_id, uploaded_by) REFERENCES users (org_id, id)
);

CREATE INDEX uploads_org_id_idx ON uploads (org_id);
