-- Owner-controlled mapping from immutable Google OIDC subject to the customer email
-- recorded in the existing subscription ledger. This is not a payment or entitlement ledger.
-- Apply ONLY to regtech-pro-subscription-admin-staging after reviewing migration status.
CREATE TABLE IF NOT EXISTS customer_google_identity_links (
  google_sub TEXT PRIMARY KEY,
  customer_email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  linked_by TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS subscription_identity_link_audit (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL,
  customer_email TEXT NOT NULL COLLATE NOCASE,
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('linked','updated','unlinked')),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_identity_link_audit_subject
  ON subscription_identity_link_audit(google_sub, created_at);
