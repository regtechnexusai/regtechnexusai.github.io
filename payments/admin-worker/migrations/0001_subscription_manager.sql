PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS managed_subscriptions (
  id TEXT PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  institution_name TEXT,
  product_key TEXT NOT NULL CHECK (product_key IN ('icms_pro','mdceo_pro')),
  plan_tier TEXT NOT NULL CHECK (plan_tier IN ('pro','enterprise')),
  term_months INTEGER NOT NULL CHECK (term_months IN (6,12)),
  amount_bdt INTEGER NOT NULL CHECK (amount_bdt IN (6000,10000,55000,100000)),
  payment_method TEXT NOT NULL DEFAULT 'bank_transfer' CHECK (payment_method = 'bank_transfer'),
  bank_transaction_reference TEXT NOT NULL UNIQUE,
  deposit_date TEXT NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending_verification'
    CHECK (payment_status IN ('pending_verification','verified','rejected','reversed')),
  activation_status TEXT NOT NULL DEFAULT 'not_activated'
    CHECK (activation_status IN ('not_activated','provisioning_required','provisioned','expired','suspended')),
  verified_by TEXT,
  verified_at TEXT,
  subscription_start TEXT,
  subscription_end TEXT,
  access_provisioned_by TEXT,
  access_provisioned_at TEXT,
  internal_notes TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_managed_subscriptions_status
  ON managed_subscriptions(payment_status, activation_status, created_at);
CREATE INDEX IF NOT EXISTS idx_managed_subscriptions_customer
  ON managed_subscriptions(customer_email, created_at);
CREATE INDEX IF NOT EXISTS idx_managed_subscriptions_expiry
  ON managed_subscriptions(subscription_end, activation_status);

CREATE TABLE IF NOT EXISTS subscription_admin_audit (
  id TEXT PRIMARY KEY,
  subscription_id TEXT NOT NULL REFERENCES managed_subscriptions(id),
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('created','payment_verified','payment_rejected','payment_reversed','access_provisioned','notes_updated')),
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE INDEX IF NOT EXISTS idx_subscription_admin_audit_record
  ON subscription_admin_audit(subscription_id, created_at);
