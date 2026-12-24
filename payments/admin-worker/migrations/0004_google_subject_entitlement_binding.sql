-- Add an immutable Google OIDC subject binding to the existing subscription ledger.
-- Apply ONLY to regtech-pro-subscription-admin-staging after reviewing the migration status.
-- No payment, subscription, entitlement, or identity ledger is created.
ALTER TABLE managed_subscriptions ADD COLUMN google_sub TEXT;

CREATE INDEX IF NOT EXISTS idx_managed_subscriptions_google_subject
  ON managed_subscriptions(google_sub, product_key, payment_status, activation_status);
