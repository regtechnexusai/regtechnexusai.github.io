CREATE TABLE IF NOT EXISTS pro_access_requests (
 id TEXT PRIMARY KEY, customer_name TEXT NOT NULL, customer_email TEXT NOT NULL,
 institution_name TEXT, product_key TEXT NOT NULL CHECK(product_key IN ('icms_pro','mdceo_pro')),
 plan_tier TEXT NOT NULL CHECK(plan_tier IN ('pro','enterprise')),
 term_months INTEGER NOT NULL CHECK(term_months IN (6,12)),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','revoked','expired')),
 starts_at TEXT, expires_at TEXT, decision_by TEXT, decision_at TEXT, decision_note TEXT,
 created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 updated_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_pro_access_status ON pro_access_requests(status,created_at);
CREATE INDEX IF NOT EXISTS idx_pro_access_email ON pro_access_requests(customer_email,created_at);
CREATE TABLE IF NOT EXISTS pro_access_audit (
 id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES pro_access_requests(id),
 actor_email TEXT NOT NULL, action TEXT NOT NULL CHECK(action IN ('created','approved','rejected','revoked')),
 reason TEXT, created_at TEXT NOT NULL DEFAULT(strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_pro_access_audit_request ON pro_access_audit(request_id,created_at);
