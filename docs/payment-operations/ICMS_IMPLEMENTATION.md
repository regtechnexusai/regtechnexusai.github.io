# ICMS Toolkit — Payment Ledger Implementation Specification

Status: Draft / non-production. Document-only milestone. Existing ICMS assessment and tracker logic must remain unchanged.

## Product boundary
ICMS Toolkit owns its payment requests, ICMS subscription entitlements, verification records and audit trail. It must not share a product ledger or entitlement store with Finance Operations Toolkit, MD/CEO KPI or RegIntel-AI.

## Existing technical baseline observed
- Public ICMS Toolkit is currently browser-side assessment/tracker functionality.
- The inspected public source did not evidence an authenticated backend, product payment API or server-side subscription entitlement store.
- A separate ICMS Pro presentation/payment-instruction page exists. Do not treat a presentation page or bank transfer instructions as verified payment processing.

## Target architecture
Introduce an ICMS-only server-side payment service and database (or isolated schema/database with independently enforced access boundary). Do not use browser localStorage as the authoritative payment ledger. Do not put bank details, credentials or payment evidence in public source files.

## ICMS payment domain
Suggested tables:
- icms_payment_requests
- icms_payment_events (append-only)
- icms_bank_reconciliation
- icms_refunds
- icms_subscription_entitlements
- icms_admin_audit

## Workflow
1. Authenticated customer selects ICMS plan and term.
2. Server creates unique ICMS payment request and reference.
3. Customer sees only an approved, active bank profile and approved route.
4. Customer submits transaction reference/evidence to private storage.
5. Authorised reviewer reconciles bank credit and verifies/rejects with reason.
6. ICMS entitlement is activated only after verified cleared funds.
7. Refund, reversal, expiry and cancellation events are retained.

## Security and integrity
Server-authoritative plan/price; opaque request IDs; unique reference; idempotency; RBAC; CSRF; rate limits; private evidence; strict validation; audit trail; masked account display; no secrets or bank details in Git/browser bundle. Google sign-in may follow the common OIDC policy, but ICMS must have its own OAuth client/callback/session and data store.

## Acceptance tests
- Anonymous users cannot access protected entitlement or admin APIs.
- Customer A cannot view or alter Customer B's payment.
- Client cannot change product, plan price, amount, currency, or verification status.
- Duplicate reference and duplicate bank transaction are detected.
- Screenshot alone cannot activate a subscription.
- ICMS payment cannot activate another product's entitlement.
- Assessment/tracker outputs and scoring remain unchanged.
- Every verification/refund/reversal is auditable.

## Release gates
Implement and test only in an ICMS staging environment. Confirm bank/provider route eligibility and obtain written bank approval before enabling deposits. No public payment instructions or production activation without owner approval.
