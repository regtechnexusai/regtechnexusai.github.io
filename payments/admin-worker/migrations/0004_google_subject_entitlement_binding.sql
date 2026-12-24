-- Add immutable Google OIDC subject binding to the existing subscription ledger.
-- Apply ONLY to regtech-pro-subscription-admin-staging after reviewing migration status.
-- No payment, subscription, entitlement, or identity ledger is created.
ALTER TABLE managed_subscriptions ADD COLUMN google_sub TEXT;

CREATE INDEX IF NOT EXISTS idx_managed_subscriptions_google_subject
  ON managed_subscriptions(google_sub, product_key, payment_status, activation_status);

CREATE TABLE IF NOT EXISTS subscription_identity_link_audit (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL REFERENCES managed_subscriptions(id),
  google_sub TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_subscription_identity_link_audit_record
  ON subscription_identity_link_audit(subscription_id, created_at);
