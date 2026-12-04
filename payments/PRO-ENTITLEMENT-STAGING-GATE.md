# Pro entitlement integration — staging safety gate

## Scope
Integrate the existing ICMS Toolkit Pro and MD/CEO KPI Calculator Pro subscription workflow without changing either calculator's scoring, weights, formulas, methodology, existing URLs, SEO metadata, or unrelated pages.

Products:
- `icms_pro`
- `mdceo_pro`

Existing subscription states in `managed_subscriptions`:
- Payment: `pending_verification`, `verified`, `rejected`, `reversed`
- Activation: `not_activated`, `provisioning_required`, `provisioned`, `expired`, `suspended`

## Confirmed source-level gap
The current subscription manager records and audits manual bank-transfer verification and provisioning acknowledgement. Its README explicitly states that marking a subscription provisioned does not technically unlock ICMS or MD/CEO features. The product pages link to their respective Pro information pages, but the inspected calculator entry points do not call an entitlement-validation service. Therefore the current workflow is administrative, not an enforced product access-control mechanism.

## Audit-integrity remediation and validation boundary
The feature branch now batches subscription creation with its audit insert, and batches verify/reject/provision/reverse state transitions with a conditional audit insert. The transition helper uses a guarded update and only inserts the audit event when the preceding update changed one row.

The Node test suite exercises the SQL statements against an in-memory SQLite database through a D1-shaped adapter. It verifies successful state-plus-audit commit, no audit event for a guarded no-op, and rollback of the state mutation when the audit insert violates a constraint.

This is stronger SQL-level validation than a purely mocked response, but it is **not a live Cloudflare D1 test**. D1 batch semantics, deployed schema compatibility, and runtime behavior still require isolated staging verification.

## Blocking staging safety issue
The committed `payments/admin-worker/wrangler.toml` currently points both the default D1 binding and `[previews.d1_databases]` binding to the production database ID `786bdb2b-9603-4f10-8bb0-80fa671f7e1b`.

A separate staging D1 database named `regtech-pro-subscription-admin-staging` was observed in the Cloudflare dashboard, but its complete database ID is not available in the repository source. A previous dashboard edit was cancelled rather than deployed. It is therefore not safe to deploy this configuration or run migrations against it until the staging binding is confirmed by its full ID.

**Do not deploy this Worker or run Wrangler migrations with the current preview binding. Do not change the production D1 binding.**

## Required implementation design
1. Keep payment capture and manual bank-credit verification in the existing owner-only admin Worker.
2. Add a product-facing entitlement lookup that returns only the minimum required status for a product and a verified customer identity. It must enforce product-key isolation, verified payment, provisioned activation, subscription date window, and reversal/suspension/expiry.
3. Do not treat a browser-supplied email, product key, amount, or local-storage flag as proof of entitlement. Define a verifiable customer identity/session mechanism before enabling enforcement.
4. Add an explicit entitlement/audit event for grants, renewals, suspensions, reversals, and expiry; preserve the existing subscription audit trail.
5. Integrate the access check at the Pro feature boundary in each calculator while leaving the calculation engine and existing free/basic behavior untouched.
6. Add tests for cross-product access denial, pending/unverified payments, expiry boundaries, reversal, suspension, renewal, unauthenticated requests, tampered client values, and atomic audit failure handling.
7. Run full regression checks for the ICMS and MD/CEO pages and verify all unrelated pages remain unchanged.

## Release gates
- Confirm the full staging D1 ID and staging-only binding.
- Confirm that no staging configuration references production D1.
- Apply migrations to staging only and verify schema/migration tracking.
- Configure staging-only OAuth values and secrets without committing secrets.
- Deploy to the staging hostname only after the above checks.
- Complete API and browser end-to-end tests before proposing production deployment.
- Production deployment, DNS changes, production secrets, and production D1 changes remain out of scope for this PR.

## Current validation
- GitHub Actions run [`47303720505`](https://github.com/regtechnexusai/regtechnexusai.github.io/actions/runs/47303720505) completed successfully after the SQLite-backed audit tests were added.
- The workflow passed both `npm run check` and `npm test`.
- The test suite validates the transaction logic using SQLite and a D1-shaped adapter; it does not validate Cloudflare's actual D1 service.
- These passing checks do not validate runtime entitlement enforcement, Cloudflare configuration, payment processing, or browser end-to-end behavior.

This document records verified integration gaps and release-safety gates. It does not claim that entitlement enforcement has been implemented or that any Worker has been deployed.
