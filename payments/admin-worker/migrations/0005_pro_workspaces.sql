PRAGMA foreign_keys = ON;

-- Product-specific institutional Pro workspaces. A workspace is owned by the
-- authenticated subscription holder; members are explicitly allow-listed by
-- that owner and must authenticate with the matching verified Google email.
CREATE TABLE IF NOT EXISTS pro_workspaces (
  id TEXT PRIMARY KEY,
  product_key TEXT NOT NULL CHECK(product_key IN ('icms_pro','mdceo_pro')),
  name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
  owner_email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','closed')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_pro_workspaces_owner_product
  ON pro_workspaces(owner_email,product_key,status);

CREATE TABLE IF NOT EXISTS pro_workspace_members (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES pro_workspaces(id) ON DELETE CASCADE,
  member_email TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('owner','editor','viewer')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(workspace_id,member_email)
);
CREATE INDEX IF NOT EXISTS idx_pro_workspace_members_email
  ON pro_workspace_members(member_email,workspace_id);

CREATE TABLE IF NOT EXISTS pro_workspace_records (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES pro_workspaces(id) ON DELETE CASCADE,
  record_type TEXT NOT NULL CHECK(record_type IN ('obligation','action','evidence','kpi_assessment','submission')),
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 180),
  data_json TEXT NOT NULL CHECK(json_valid(data_json)),
  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_pro_workspace_records_workspace
  ON pro_workspace_records(workspace_id,updated_at);

CREATE TABLE IF NOT EXISTS pro_workspace_audit (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL REFERENCES pro_workspaces(id) ON DELETE CASCADE,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN (
    'workspace_created','member_added','member_removed',
    'record_created','record_updated','record_deleted'
  )),
  object_type TEXT NOT NULL,
  object_id TEXT,
  details_json TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(details_json)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_pro_workspace_audit_workspace
  ON pro_workspace_audit(workspace_id,created_at);
