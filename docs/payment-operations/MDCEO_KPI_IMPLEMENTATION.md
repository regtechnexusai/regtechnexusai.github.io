# MD/CEO KPI — Payment Ledger Implementation Specification

Status: Draft / non-production. Document-only milestone.

## Product boundary
MD/CEO KPI owns its payment requests, subscription entitlements, payment events and audit trail. The payment layer must remain independent from ICMS Toolkit, Finance Operations Toolkit and RegIntel-AI.

## Critical preservation requirement
Do not modify the existing calculator engine, scoring formulas, KPI weights, critical KPI penalties, thresholds, score bands, input mapping or calculation outputs as part of payment implementation. Access control and subscription entitlement must wrap the product without changing its calculation logic.

## Existing technical baseline observed
- Calculator and scoring logic are browser-side JavaScript.
- The inspected public source does not evidence server-side login/RBAC, payment processing or subscription entitlement enforcement.
- A separate Pro subscription page exists; it is not proof of a live payment integration.

## Target architecture
Add an independent MD/CEO KPI server-side payment and entitlement service with its own isolated database. Do not use localStorage or client-side flags as proof of payment or Pro access.

## Product-local records
- mdceo_payment_requests
- mdceo_payment_events (append-only)
- mdceo_bank_reconciliation
- mdceo_refunds
- mdceo_subscription_entitlements
- mdceo_admin_audit

## Workflow and controls
- Generate unique MDKPI payment reference per payment request.
- Derive price, plan, currency and term from server-side configuration.
- Collect evidence into private storage; do not expose uploaded files publicly.
- Require an authorised reviewer to reconcile cleared bank credit.
- Activate/extend only MD/CEO KPI entitlements after verified funds.
- Maintain explicit expired, rejected, reversed, refund-pending and refunded states.
- Record immutable actor/time/reason and previous/new state for each transition.

## Security
Product-specific Google OAuth client, redirect URI, session and roles; Authorization Code + PKCE; strict issuer/audience/signature/expiry/nonce verification; CSRF; secure HttpOnly cookies; RBAC; rate limiting; idempotency; masked bank details; no secrets in Git/browser bundles/logs. Customer access must be enforced server-side.

## Acceptance tests
1. Anonymous and expired users cannot access Pro-only server resources.
2. Customer cannot alter price, plan, currency, product code or status from browser requests.
3. A pending or evidence-submitted payment never grants Pro access.
4. Duplicate, short, excess, reversed and refunded payments are handled safely.
5. ICMS payment cannot grant MD/CEO KPI entitlement and vice versa.
6. Existing calculator test vectors produce exactly the same outputs before and after the access-layer work.
7. All privileged actions and entitlement changes are auditable.

## Release gates
Staging-only implementation and tests; bank/provider approval; security review; calculator regression comparison; owner final approval. No production deployment by default.
