# Four-product subscription authorisation — security-first staging blueprint

**Status:** Design and staging implementation specification. **Not production approval.**  
**Decision:** Bank transfer payment; hybrid activation (human payment verification + automated entitlement provisioning); preserve the existing GitHub Pages, Cloudflare Workers and isolated staging D1 architecture.

## 1. Executive decision and non-negotiable boundaries

The four customer-facing products are:

| Product | Product key | Current implementation boundary |
|---|---|---|
| ICMS Toolkit Pro | `icms_pro` | Existing owner-only subscription manager and subscription-admin staging D1; existing read-only entitlement adapter |
| MD/CEO KPI Pro | `mdceo_pro` | Same existing subscription manager/ledger and adapter, with strict product-key isolation |
| Finance Operations Toolkit | `finance_ops_pro` | Product-specific payment and entitlement backend must be established before accepting paid subscriptions |
| RegIntel-AI / AlfiQ | `regintel_ai_pro` | Product-specific payment and entitlement backend must be established before accepting paid subscriptions |

The current subscription manager and entitlement adapter support only `icms_pro` and `mdceo_pro`. The four-product payment-operations specification requires product-specific records and audit boundaries. Do not silently extend the current two-product ledger or adapter to FOT/AlfiQ, and do not create a shared cross-product entitlement authority.

**Scope of this change:** documentation and staging design only. No production Worker, production D1, production secret, DNS, bank details, payment instructions, public payment submission, calculator logic, pricing display, or customer access is changed. No Cloudflare deployment or migration is authorised by this document.

The existing public bank-payment page is paused. Keep it paused until the bank profile, payment workflow, customer-verification, privacy and operational controls are separately approved.

## 2. Customer journey and hybrid activation model

1. Customer signs in using Google OIDC. Authentication establishes identity only; it does not confer paid access.
2. Customer chooses a product and plan. The server—not the browser—resolves the allowed product, plan, term and amount.
3. The payment service creates a payment request with a unique reference and a versioned bank-profile identifier. The customer transfers funds using the privately approved instructions.
4. Customer submits the payment reference and minimum required remittance metadata. A submission is always `pending_verification`; screenshots or customer declarations are not proof of cleared funds.
5. An authorised reviewer independently confirms cleared credit in the official bank statement/account and verifies amount, currency, date, beneficiary and reference. Reviewer identity, timestamp and reason are audited.
6. On successful verification, the backend atomically records `payment_status=verified` and queues/executes product-specific entitlement provisioning. The customer does not receive access merely because a form was submitted or a transfer was initiated.
7. The entitlement becomes effective only after a successful, idempotent provisioning operation. The customer can then see product, plan, start/end dates and status in My Account.
8. Renewal creates a new auditable subscription period/payment record. Reversal, refund, chargeback, expiry or administrative suspension triggers an immediate entitlement re-check/revocation.
9. If provisioning is unavailable, keep the payment verified but access inactive with a visible “activation processing” state; retry safely and alert the operator. Never grant temporary access as a fallback.

**Meaning of hybrid:** people independently verify the bank credit and approve exceptions; deterministic backend logic provisions, checks, expires and revokes access. Human review does not mean manual database edits. Automated provisioning does not mean automatic trust in a payment screenshot.

## 3. Architecture and trust boundaries

- **GitHub Pages:** presentation only. It may hide/show navigation for usability but is never an authorisation boundary. Static assets and client-side JavaScript cannot protect confidential paid content.
- **Customer-auth Worker:** existing Google OIDC, server-side customer session, CSRF-protected logout and authenticated customer identity. Keep its dedicated customer-auth staging D1 separate from subscription/admin databases.
- **Payment/admin Worker:** owner/reviewer-only workflow. It records requests, verifies cleared funds, records reasons and emits audit events. Customer sessions must never call privileged verification/provisioning routes.
- **Entitlement service:** private Worker-to-Worker service binding; accepts signed requests from trusted services only. It evaluates a server-derived customer identity and exact product key against the authoritative product subscription ledger. No public unauthenticated lookup.
- **Product runtime:** every protected operation must validate entitlement server-side. If a product remains entirely static on GitHub Pages, its static files cannot be securely gated; move only the protected operation/data behind an authenticated Worker/API or keep the material public. Do not pretend a front-end check protects static source or downloadable assets.
- **D1:** retain existing isolated staging databases and bindings. Customer identity/session data remains in customer-auth D1. ICMS/MD/CEO subscription source remains the existing subscription-admin staging D1. FOT and AlfiQ must use separately approved product-specific ledgers/runtimes; do not point them at the ICMS/MD/CEO database.
- **Secrets:** encrypted Cloudflare secrets only; never in Git, HTML, browser bundles, analytics, issue comments or logs. Staging and production credentials are distinct.

The current adapter is read-only and supports `icms_pro` and `mdceo_pro`. Its allowlist must remain limited to those keys until separately reviewed product-specific services and ledgers exist.

## 4. Data model and migration policy

### 4.1 Existing ICMS/MDCEO ledger — reuse, do not duplicate

The existing `managed_subscriptions` table already contains customer email, product key, plan tier, term, server-validated amount, unique bank transaction reference, payment status, activation status, verifier, verification timestamp, subscription dates and provisioning metadata. The existing `subscription_admin_audit` table records state changes.

Before proposing a migration, inspect the actual staging D1 schema and Wrangler migration history. Do not infer live schema state from repository files alone. Do not create a second entitlement/payment ledger.

Potential additive changes, only if a staging schema audit proves they are missing and a migration is approved:
- `payment_request_id` (opaque unique identifier);
- `bank_profile_version` (non-sensitive version key; never the account details);
- `currency` (ISO 4217 code) and `amount_minor` (integer minor units) if international currency settlement is supported;
- `provisioning_attempts`, `provisioned_at`, `last_provisioning_error_code` (sanitised code only);
- `idempotency_key` with a unique constraint for payment submission/provisioning;
- `reviewed_by`, `reviewed_at`, `review_reason_code` if the existing verified-by fields do not fully evidence maker/checker review.

Do not add customer bank credentials, account numbers, full bank statements, card data, OAuth tokens, or raw payment evidence to the public repository or general-purpose logs. If evidence retention is legally/operationally required, use a separately secured private object store with access logging, retention and deletion rules; no such store is assumed to exist.

### 4.2 FOT and AlfiQ

Do not add FOT/AlfiQ product keys to the existing ICMS/MDCEO adapter as a shortcut. For each product, design and approve its own payment/subscription tables in its own isolated D1/runtime. Minimum logical entities:

- `payment_requests`: id, customer_id, product_key (fixed by service), plan_code, term, amount_minor, currency, unique reference, bank_profile_version, status, created_at, expires_at.
- `payment_reviews`: id, payment_request_id, reviewer_id, decision, reason_code, reviewed_at; append-only.
- `subscriptions`: id, customer_id, plan_code, starts_at, ends_at, status, source_payment_id, created_at, updated_at.
- `subscription_audit`: id, subscription_id, actor_type/id, event_type, reason_code, occurred_at, correlation_id.
- `idempotency_records`: scoped key, request hash, result reference, expiry; unique per customer/action.

Enforce foreign keys, CHECK constraints, unique payment references within the required namespace, indexes for customer/status/expiry, and append-only audit semantics. Do not copy exact ICMS/MDCEO pricing to other products; each product requires an owner-approved price/plan catalogue.

### 4.3 State model

Payment states: `pending_verification`, `under_review`, `verified`, `rejected`, `reversed`, `refunded`.  
Provisioning states: `not_started`, `queued`, `active`, `failed_retryable`, `suspended`, `expired`, `revoked`.

Allowed transitions must be server-enforced and audited. A payment cannot move from rejected/reversed/refunded to verified through an ordinary update. A new payment attempt creates a new request/reference. Subscription renewal extends or creates a new period according to the product's approved rule; it must not overwrite historical payment evidence.

## 5. API contracts

All routes use HTTPS, JSON, `Cache-Control: no-store`, request-size limits, strict method/path allowlists, structured error codes and correlation IDs. All identity, product, plan, price, payment and status decisions are derived or validated server-side.

### Customer-auth (existing service; staging only)

- `GET /api/me` — authenticated identity only; no entitlement implied.
- `GET /api/entitlements?product_key={key}` — authenticated, read-only decision for an explicitly supported product. The service derives customer identity from its server-side session, signs the internal request and returns minimal status.
- `POST /auth/logout` — existing same-origin + CSRF-protected session revocation.

Expected entitlement response:
```json
{
  "active": true,
  "product_key": "icms_pro",
  "plan_tier": "pro",
  "valid_until": "YYYY-MM-DD",
  "status": "active"
}
```
Inactive responses must return `active:false` and a non-sensitive reason code. Missing binding, bad signature, adapter timeout or unknown state returns an error and **never** an active response.

### Customer payment service (new product-specific staging APIs; not yet implemented)

- `POST /api/payment-requests` — authenticated customer; body contains only `product_key`, `plan_code`, `term`, `idempotency_key`. Server resolves amount/currency and creates a unique reference.
- `GET /api/payment-requests/{id}` — owner-only record for the authenticated customer; no other customer's data.
- `POST /api/payment-submissions` — authenticated customer; body contains payment request ID, bank reference and remittance date/amount metadata. Creates pending review only. Reject duplicate references and mismatched amount/currency.
- `GET /api/subscriptions` — authenticated customer; returns only their own subscription summary.
- `POST /api/admin/payment-reviews/{id}/verify` — reviewer-only; requires maker/checker role, recent re-authentication, CSRF, reason and independent bank-credit confirmation.
- `POST /api/admin/payment-reviews/{id}/reject` — reviewer-only; requires reason code and audit.
- `POST /api/admin/subscriptions/{id}/suspend` and `/revoke` — privileged role, reason, audit and immediate entitlement invalidation.

The customer-facing API must never expose admin routes, bank-profile secrets, internal notes, reviewer credentials or another customer's records. The browser must not submit an authoritative amount, product ownership, customer email, entitlement status or activation flag.

### Private entitlement service

- `POST /internal/entitlements/check` — Worker service binding only; signed timestamped request, replay window, strict body schema and exact product allowlist.
- `POST /internal/entitlements/provision` — trusted payment service only; idempotent command after verified payment and policy checks.
- `POST /internal/entitlements/revoke` — trusted service only; idempotent and audited.

Do not expose provision/revoke endpoints to the public internet. Prefer a Cloudflare service binding; if an authenticated internal HTTP route is unavoidable, use HMAC over timestamp + raw body, constant-time signature comparison, short clock-skew tolerance, key rotation and replay protection.

## 6. Security controls

1. **Authentication vs authorisation:** Google login proves identity, not purchase. Every protected API request must validate a current server-side session and current product-specific entitlement.
2. **Least privilege:** separate customer, reviewer, approver and owner roles. Customer cannot verify payments; payment maker cannot approve their own exception; service bindings are limited to required Workers.
3. **Maker-checker:** reviewer must independently reconcile cleared bank credit. High-value/exceptional transactions require a second approver. Never rely on uploaded receipt alone.
4. **Product isolation:** exact product-key match at every layer; no wildcard entitlement; test same email across products; no cross-product leakage.
5. **Session security:** retain OIDC state/nonce/PKCE, verified email, stable Google `sub`, opaque server-side session, hashed token storage, Secure/HttpOnly/SameSite cookies, CSRF on state-changing routes, idle/absolute expiry and server-side logout revocation. Email change/account recovery requires controlled re-verification; never silently relink by email alone.
6. **API security:** origin allowlist is not authentication. Validate schema, type, size, method, path and content type; rate-limit login, submission and admin actions; use idempotency keys; reject replay/stale signatures; return generic errors without leaking whether an email has a subscription.
7. **Database security:** separate staging databases; parameterised SQL; transactions/batches for state + audit; unique constraints for bank references and idempotency; no destructive migrations; backup/restore plan; no production IDs in staging config.
8. **Audit integrity:** immutable/append-only audit trail for create, review, verify, reject, provision, renew, suspend, reverse, refund and revoke. Store actor, time, reason, prior/new state, correlation ID. Never log secrets, session tokens, full bank details or unnecessary personal data.
9. **Entitlement freshness:** do not trust a cached browser result. Protected server operations check current entitlement or use a short, bounded server-side cache with immediate invalidation on revoke/reversal. Fail closed on timeout or dependency error.
10. **Operational resilience:** bounded retries with exponential backoff and jitter; idempotent provisioning; dead-letter/manual review for exhausted retries; health checks, structured metrics and alerts; no automatic paid-plan upgrade or uncontrolled Cloudflare spend.
11. **Privacy/retention:** collect only data needed for payment reconciliation and account servicing; define retention/deletion, access logging and incident response before collecting evidence.
12. **Secrets and deployment:** Cloudflare encrypted secrets only; separate staging/prod keys; rotate HMAC keys; inspect Wrangler remote/local diff and bindings before every deploy; never use `keep_vars` as a substitute for checking the actual remote configuration.

## 7. Staging test matrix

Run only against isolated staging Workers and their explicitly verified staging D1 bindings. Use synthetic identities and synthetic bank references. Do not fabricate a positive payment as if it were real; a positive path requires an authorised operator to verify an actual controlled staging test credit or use a clearly labelled non-settlement test harness that cannot grant customer-facing access.

| Test | Expected result |
|---|---|
| Unauthenticated entitlement/payment request | 401; no database mutation |
| Login succeeds but no subscription exists | Authenticated; entitlement inactive |
| Customer submits payment reference | Pending review only; no access |
| Duplicate bank reference | Rejected by server + unique constraint |
| Client tampers amount/product/customer email | Server ignores/rejects; no access |
| Receipt image uploaded but no cleared credit | Remains pending; no access |
| Reviewer verifies cleared exact amount/reference | Payment verified; provisioning starts once |
| Retry same provisioning command | Idempotent; one active grant |
| Provisioning service unavailable | Pending/processing; no temporary access |
| Correct current verified/provisioned subscription | Active only for exact product |
| Wrong product key / same email other product | Inactive |
| Pending/rejected/reversed/refunded payment | Inactive |
| Future start date / expired end date | Inactive |
| Suspend/revoke subscription | Protected operation denied immediately |
| Renewal | Correct new/extended period; previous audit retained |
| Stale/invalid HMAC, altered body, replay | 401; no D1 query/write |
| Missing binding/secret/adapter timeout | 503 or controlled error; no access |
| CSRF failure / cross-origin POST | 403; no state change |
| Logout then reuse old session | 401 |
| Expired/idle session | 401 and session revoked |
| User A requests User B subscription | 404/403 without data disclosure |
| Audit insert fails during state transition | Transaction rolls back; no unaudited state change |
| Migration rollback/recovery rehearsal | Staging restored; production untouched |
| Mobile and desktop purchase/login/account journey | No broken navigation, layout, login return path or logout |
| Existing public/free calculators and pages | Unchanged behaviour and regression tests pass |

Run the matrix separately for ICMS, MD/CEO, FOT and AlfiQ. Tests for a product without an implemented product-specific backend are marked **blocked/not implemented**, never passed.

## 8. Phased delivery and release gates

### Phase 0 — read-only preflight (first)
- Confirm repository main SHA, current PR/worktree and all existing migrations.
- Inspect Cloudflare Worker names, deployment versions, service bindings and D1 IDs in dashboard.
- Confirm each staging Worker points only to its staging D1; stop on any ambiguity or production binding.
- Inventory existing routes, product protected operations and public/static assets.
- Verify no bank details or secrets are in source or build output.
- No writes, migrations or deployments.

### Phase 1 — design and local tests
- Approve product-specific plan catalogues, currencies, terms and maker-checker policy.
- Finalise FOT/AlfiQ service boundaries and database ownership.
- Add migration files and unit/integration tests on a branch; run local disposable SQLite/D1-compatible tests.
- Add contract tests for payment lifecycle, idempotency, signed internal calls and entitlement enforcement.
- Do not deploy.

### Phase 2 — isolated staging implementation
- Apply reviewed migrations to the exact staging D1 only after a schema backup/export and binding re-verification.
- Deploy only staging Workers with staging-only secrets and service bindings.
- Run negative tests first, then controlled positive test, then revocation/rollback.
- Test all four product journeys on desktop/mobile.
- Confirm no customer-facing payment page is published until owner approves bank profile and process.

### Phase 3 — independent release review
- Security review of code, bindings, secrets, migrations, access logs, privacy and recovery.
- Full regression across the four products and unrelated public pages.
- Document operational runbook, incident handling, support process, reconciliation and rollback.
- Obtain explicit owner approval for any later production proposal. This blueprint does not grant that approval.

## 9. Current evidence and known blockers

Repository inspection confirms:
- The customer-auth Worker is documented as staging-only and uses its own D1.
- The existing entitlement adapter is read-only, staging-configured and allowlisted only for `icms_pro` and `mdceo_pro`.
- Prior staging browser evidence showed successful customer login/`/api/me` and inactive entitlement responses for those two product keys; this is not a positive activation test.
- The existing ICMS/MDCEO admin workflow explicitly states that “provisioned” was previously only an acknowledgement and did not itself protect static GitHub Pages assets.
- The public bank-details/payment page currently states payment instructions and submission are paused.
- The payment-operations pack says product-specific records/ledgers and separate product backends are required for four products.

Outstanding blockers:
1. No evidenced server-side enforcement boundary for paid features in all four products.
2. No approved/implemented FOT or AlfiQ payment and entitlement backend.
3. No live positive and negative staging D1 matrix for all four products.
4. No confirmed final bank profile publication approval or active payment submission workflow.
5. No complete staging evidence for retries, revocation, expiry, recovery, monitoring and rollback.

**Release decision:** do not accept subscription payments or claim paid access is active until these blockers are closed. Login can remain available as customer identity/account functionality, but login alone must not unlock paid features.

## 10. Completion definition

The work is ready for a separate production-readiness review only when all four products have isolated product-specific payment records and server-side enforcement; bank transfers are independently verified; hybrid provisioning is idempotent and audited; revocation/expiry is effective; every staging test passes; desktop/mobile regression is clean; and rollback/operational ownership is documented. Production changes still require a separate explicit approval.
