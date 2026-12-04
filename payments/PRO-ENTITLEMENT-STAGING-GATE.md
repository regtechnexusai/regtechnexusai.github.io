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
6. Add tests for cross-product access denial, pending/unverified payments, expiry boundaries, reversal, suspension, renewal, unauthenticated requests, and tampered client values.
7. Run full regression checks for the ICMS and MD/CEO pages and verify all unrelated pages remain unchanged.

## Release gates
- Confirm the full staging D1 ID and staging-only binding.
- Confirm that no staging configuration references production D1.
- Apply migrations to staging only and verify schema/migration tracking.
- Configure staging-only OAuth values and secrets without committing secrets.
- Deploy to the staging hostname only after the above checks.
- Complete API and browser end-to-end tests before proposing production deployment.
- Production deployment, DNS changes, production secrets, and production D1 changes remain out of scope for this PR.

## Current result
This document records a verified integration gap and the release-safety gate. It does not claim that entitlement enforcement has been implemented or that any Worker has been deployed.
