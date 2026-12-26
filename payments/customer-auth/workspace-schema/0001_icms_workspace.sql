-- ICMS Pro customer-owned workspace storage.
-- Apply ONLY to the dedicated regtech-icms-pro-workspace-staging D1 database.
-- Never apply to Customer Auth D1, Subscription Admin D1, or production.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS icms_workspace_obligations (
  customer_id TEXT NOT NULL,
  id TEXT NOT NULL,
  ref TEXT NOT NULL,
  title TEXT NOT NULL,
  authority TEXT NOT NULL DEFAULT '',
  issued TEXT NOT NULL DEFAULT '',
  due TEXT NOT NULL DEFAULT '',
  owner TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('Open','In progress','Evidence pending','Under review','Closed','Overdue')),
  priority TEXT NOT NULL CHECK (priority IN ('Low','Medium','High')),
  evidence TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (customer_id, id)
);

CREATE INDEX IF NOT EXISTS idx_icms_workspace_customer_due
  ON icms_workspace_obligations(customer_id, due, status);

CREATE TABLE IF NOT EXISTS icms_workspace_audit (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('obligation_upserted','obligation_deleted')),
  record_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_icms_workspace_audit_customer_created
  ON icms_workspace_audit(customer_id, created_at);

-- The application only inserts audit events. These triggers prevent accidental
-- UPDATE/DELETE of the audit history through ordinary SQL access.
CREATE TRIGGER IF NOT EXISTS trg_icms_workspace_audit_no_update
BEFORE UPDATE ON icms_workspace_audit
BEGIN
  SELECT RAISE(ABORT, 'icms_workspace_audit is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_icms_workspace_audit_no_delete
BEFORE DELETE ON icms_workspace_audit
BEGIN
  SELECT RAISE(ABORT, 'icms_workspace_audit is append-only');
END;
