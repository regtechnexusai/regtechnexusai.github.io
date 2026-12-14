PRAGMA foreign_keys = ON;

-- Separate customer identity/session storage. Owner-only admin sessions remain untouched.
CREATE TABLE IF NOT EXISTS customer_sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  csrf_hash TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  google_sub TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at TEXT NOT NULL,
  revoked_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_customer_sessions_expiry
  ON customer_sessions(expires_at, revoked_at);
CREATE INDEX IF NOT EXISTS idx_customer_sessions_email
  ON customer_sessions(customer_email, revoked_at);

CREATE TABLE IF NOT EXISTS customer_oauth_states (
  state_hash TEXT PRIMARY KEY,
  nonce TEXT NOT NULL,
  code_verifier TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_customer_oauth_states_created
  ON customer_oauth_states(created_at);

CREATE TABLE IF NOT EXISTS customer_login_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL CHECK (event_type IN ('login_succeeded','logout')),
  customer_email TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_customer_login_events_email
  ON customer_login_events(customer_email, created_at);

CREATE INDEX IF NOT EXISTS idx_managed_subscriptions_entitlement
  ON managed_subscriptions(customer_email, product_key, payment_status, activation_status, subscription_end);
CREATE INDEX IF NOT EXISTS idx_pro_access_entitlement
  ON pro_access_requests(customer_email, product_key, status, expires_at);
