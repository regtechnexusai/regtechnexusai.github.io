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
The feature branch batches subscription creation with its audit insert, and batches verify/reject/provision/reverse state transitions with a conditional audit insert. The transition helper uses a guarded update and only inserts the audit event when the preceding update changed one row.

The Node test suite exercises the SQL statements against an in-memory SQLite database through a D1-shaped adapter. It verifies successful state-plus-audit commit, no audit event for a guarded no-op, and rollback of the state mutation when the audit insert violates a constraint.

This is SQL-level validation, **not a live Cloudflare D1 test**. D1 batch semantics, deployed schema compatibility, and runtime behavior still require isolated staging verification.

## Staging database isolation — repository configuration
The staging database identity has been supplied and is reflected in the feature-branch Wrangler configuration:

- Production database: `regtech-pro-subscription-admin`
- Production D1 ID: `786bdb2b-9603-4f10-8bb0-80fa671f7e1b`
- Staging database: `regtech-pro-subscription-admin-staging`
- Staging D1 ID: `6280aed9-eaad-4454-b3e8-c6e4c5e79f4e`

In `payments/admin-worker/wrangler.toml`, the default `[[d1_databases]]` binding remains mapped to the production ID, while `[[previews.d1_databases]]` maps to the staging ID. The Cloudflare dashboard screenshots supplied for this task show the Preview Base `DB` binding set to `regtech-pro-subscription-admin-staging`, with the corresponding staging ID displayed in the Wrangler configuration preview.

This confirms the intended repository-side separation and the dashboard selection shown in the supplied screenshots. It does **not** independently prove that a Preview Worker has executed successfully against live D1.

**Safety rule:** Do not run migrations or deploy using the default production binding. Any staging migration or smoke test must explicitly target the staging database ID above and must be verified before execution.

## Required implementation design
1. Keep payment capture and manual bank-credit verification in the existing owner-only admin Worker.
2. Add a product-facing entitlement lookup that returns only the minimum required status for a product and a verified customer identity. It must enforce product-key isolation, verified payment, provisioned activation, subscription date window, and reversal/suspension/expiry.
3. Do not treat a browser-supplied email, product key, amount, or local-storage flag as proof of entitlement. Define a verifiable customer identity/session mechanism before enabling enforcement.
4. Add an explicit entitlement/audit event for grants, renewals, suspensions, reversals, and expiry; preserve the existing subscription audit trail.
5. Integrate the access check at the Pro feature boundary in each calculator while leaving the calculation engine and existing free/basic behavior untouched.
6. Add tests for cross-product access denial, pending/unverified payments, expiry boundaries, reversal, suspension, renewal, unauthenticated requests, tampered client values, and atomic audit failure handling.
7. Run full regression checks for the ICMS and MD/CEO pages and verify all unrelated pages remain unchanged.

## Release gates
- Verify the saved Cloudflare Preview Base binding against the staging D1 ID.
- Verify the staging Worker endpoint and its deployed version before testing.
- Apply migrations to staging only; inspect migration tracking and schema before and after.
- Configure staging-only OAuth values and secrets without committing secrets.
- Execute live D1 smoke tests for health/session and subscription read/write paths using disposable test records; confirm audit behavior and clean up test records.
- Complete API and browser end-to-end tests before proposing production deployment.
- Production deployment, DNS changes, production secrets, and production D1 changes remain out of scope for this PR.

## Current validation
- GitHub Actions runs associated with PR head `54bd072014dacaf42264c653fa47a19ceb8ed185` completed successfully:
  - [Pro subscription worker tests](https://github.com/regtechnexusai/regtechnexusai.github.io/actions/runs/47309011634)
  - [Pro Subscription Manager Checks](https://github.com/regtechnexusai/regtechnexusai.github.io/actions/runs/47309011557)
  - [Regulatory source and static regression checks](https://github.com/regtechnexusai/regtechnexusai.github.io/actions/runs/47309011443)
  - [GaaS Worker Tests](https://github.com/regtechnexusai/regtechnexusai.github.io/actions/runs/47309011329)
- The tests validate Worker syntax, local SQLite transaction behavior, migration SQL compatibility in the test harness, and the listed repository regression checks.
- They do not validate Cloudflare's live D1 service, live Worker routing, OAuth configuration, payment processing, product-side entitlement enforcement, or browser end-to-end behavior.

This document records verified repository configuration and remaining release gates. It does not claim that live staging verification or entitlement enforcement has been completed, and it does not authorize production deployment.

## Product entry-point inspection — 2026-12-16

Inspected the current product-facing source files:

- `icms-2026/index.html` loads `icms.js`, `obligation-register.js`, and shared site scripts. The obligation register persists editable obligations, evidence/notes, status and exports in browser `localStorage`. The inspected ICMS scripts do not call a product entitlement API or authenticated server-side feature service.
- `md-ceo-performance-calculator/index.html` loads `calculator.js`, `submission-calendar.js`, and shared site scripts. The calculator engine, KPI inputs, scoring, processed state, CSV/PDF/print/email actions are implemented in browser JavaScript. The inspected calculator script contains no entitlement API call, server-backed protected feature, or authenticated server-side execution boundary.
- The existing Pro information pages describe subscription enquiry/availability and expressly state that protected Pro feature access is not yet available.
- The current customer entitlement API is part of the subscription administration Worker. Its response is explicitly `entitlement_status_only`; it is a status disclosure endpoint, not a product-feature authorization service.

### Security conclusion

The inspected source does not identify a technically separate set of existing Pro-only feature handlers that can be gated without first defining the paid feature scope. Hiding controls or checking entitlement in browser JavaScript would be cosmetic and is not acceptable access control. A client can inspect or invoke browser-delivered JavaScript independently of the UI.

The current browser-local ICMS register and browser-side MD/CEO calculator cannot obtain meaningful server-side protection merely by adding a fetch call or hiding buttons. To enforce access, the product owner must first specify which capabilities are paid-only and where protected data/actions reside. A secure design may then place only those paid capabilities behind authenticated server-side endpoints, or introduce an appropriately scoped authenticated application delivery boundary. The existing calculation engine and basic/free path must remain unchanged unless a separately approved design proves otherwise.

### Safe implementation boundary

Do not implement a generic page-wide login wall, client-only entitlement flag, localStorage entitlement, or blanket route redirect. These would either fail to protect the paid capability or risk changing existing free/basic access. Do not move or rewrite the 30-KPI scoring engine as part of this access-control task.

Before coding product gates, require an approved feature matrix for each product:

| Product | Paid capability | Protected resource/action | Free/basic behaviour |
|---|---|---|---|
| ICMS Toolkit Pro | Not yet defined in inspected product source | Not yet identified | Existing public ICMS self-assessment and browser-local obligation register |
| MD/CEO KPI Pro | Not yet defined in inspected product source | Not yet identified | Existing public browser-side 30-KPI calculator and exports |

### Next release gate

Obtain explicit product-scope decisions identifying the exact paid-only capabilities and the customer identity/role allowed to use them. Then implement narrowly scoped server-side authorization for those capabilities, with tests for anonymous, active, pending, expired, reversed, suspended, wrong-product, and tampered requests. Compare calculator outputs before/after and verify free/basic flows. Keep this work staging-only until live security tests and owner release approval are complete.

This inspection is a source-level assessment, not a live penetration test. It does not certify the deployed Worker or browser application as secure.
