# ICMS Toolkit Pro and MD/CEO KPI Pro — feature boundary decision record

**Status:** Staging design record; proposed boundary, not an implemented access-control policy  
**Date:** 2026-12-15  
**Products:** `icms_pro`, `mdceo_pro`

## 1. Decision principles

1. Preserve every capability currently available on the public/basic product pages.
2. Do not change formulas, scoring, weights, KPI treatment, risk matrices, assessment methodology, or calculation outputs.
3. A subscription status or browser-side UI flag is not an access-control mechanism.
4. Pro-only data and operations must be enforced by a server-side service after validating the authenticated customer session and product-specific entitlement.
5. Do not move a current basic feature behind a paywall merely because the Pro marketing page also describes it.
6. Enterprise multi-user functionality must not be represented as available until user provisioning, tenant isolation, role permissions and auditability exist.

## 2. Source-observed current baseline

The review covered the staging-branch Pro landing pages and the corresponding public product pages/source entry points.

### ICMS Toolkit

The public ICMS page already exposes a substantial browser-side assessment and review toolkit, including the readiness questionnaire, control/risk review material and supporting outputs. The Pro landing page describes structured review workflows, an obligation register, evidence references, corrective-action follow-up and management-level outputs. The repository also contains `icms-2026/obligation-register.js` and its stylesheet.

**Classification:** Existing public assessment, review and browser-local register functions remain Basic. The fact that the Pro page describes similar workflows does not make those existing functions Pro-exclusive.

### MD/CEO KPI Calculator

The public MD/CEO page already exposes the 30-KPI calculator and assessment-related functions, including submission tracking and output/export workflows. Its Pro landing page describes evidence governance, owner/reviewer/Board approval references and submission coordination. The public calculator source is `md-ceo-performance-calculator/calculator.js`; the repository also contains a submission-calendar component.

**Classification:** Existing public calculator, assessment, tracking and browser-side output functions remain Basic. Do not restrict them as part of subscription enforcement.

## 3. Recommended Pro boundary

The source material does not establish a distinct, already-implemented set of Pro-only functions. The safest commercially meaningful boundary is therefore based on *additional service capabilities*, not on withholding existing calculator functions.

| Product | Keep in Basic | Candidate Pro-only capability (new, additional service) | Enforcement requirement |
|---|---|---|---|
| ICMS Toolkit Pro | Existing public assessment, control/risk review, browser-local obligation register and current outputs | Authenticated, server-persisted institutional workspace for shared obligation/action registers; multi-user assignment and controlled collaboration | Server-side entitlement check on every read/write; tenant isolation; role/permission checks; audit events |
| MD/CEO KPI Pro | Existing public KPI calculator, current assessment workflow, browser-side submission tracking and current exports | Authenticated, server-persisted assessment workspace for shared evidence references, reviewer/approver workflow and institution-level submission coordination | Server-side entitlement check on every read/write; tenant isolation; role/permission checks; audit events |

These candidate capabilities are a **proposed product boundary**, not a claim that they currently exist. The Pro pages themselves state that centralised institutional workspace and multi-user controls are not currently enabled. They must be designed, implemented and tested before they are marketed as live.

## 4. What must not be treated as secure

- Hiding buttons or sections with JavaScript/CSS.
- Checking a customer email or product key supplied by the browser.
- A localStorage flag, URL parameter, query string or editable client-side variable.
- A successful Google sign-in by itself, without a valid product-specific entitlement.
- A subscription marked `provisioned` without product-side enforcement.
- Publicly hosted HTML/JavaScript/assets that remain directly retrievable by URL.

Any Pro-only operation or data must be served through an authenticated Worker/API or another access-controlled origin. If executable Pro code remains publicly downloadable, a UI gate cannot protect it.

## 5. Required technical controls before implementation

- Validate the customer session on the server; do not trust client-supplied identity.
- Resolve the entitlement from the authenticated subject and the requested product key.
- Require verified payment, valid activation state and an inclusive subscription date window; deny pending, rejected, reversed, suspended and expired access.
- Enforce product isolation (`icms_pro` cannot satisfy `mdceo_pro`, and vice versa).
- For institutional workspaces, enforce tenant isolation and least-privilege roles on every API operation.
- Record grants, renewals, suspensions, reversals, expiry and material workspace actions in an auditable event trail.
- Make state changes and their audit events atomic.
- Do not expose evidence files or sensitive records through public static paths.
- Provide a non-destructive migration and rollback plan; use staging D1 only.

## 6. Regression invariants

The implementation must preserve:
- Existing public URLs, SEO metadata and Basic page access.
- All calculator formulas, weights, scoring, KPI criticality rules, risk matrices and methodology.
- Existing calculation results for fixed test fixtures.
- Existing export/print behavior for Basic users.
- Unrelated products and pages.

## 7. Release gates

No feature enforcement should be merged for release until all of the following pass in isolated staging:

1. Feature boundary and user-visible Pro descriptions are approved.
2. Pro-only service/data is not publicly retrievable.
3. Authenticated entitlement checks pass for each product separately.
4. Negative tests cover unauthenticated, pending/unverified, expired, reversed, suspended, cross-product, tampered client values and tenant-crossing attempts.
5. Audit writes are atomic with entitlement/workspace state changes.
6. Browser end-to-end tests prove Basic access remains unchanged and valid Pro access can use only its entitled product.
7. Full ICMS, MD/CEO and unrelated-page regression tests pass.
8. Live staging Worker and staging D1 behavior is verified; test records are disposable and cleaned up.

## 8. Current status and scope limitation

This document records the recommended boundary and implementation controls only. It does **not** add feature gates, change product pages, modify calculator code, migrate data, deploy a Worker, or alter any customer entitlement.

The existing customer entitlement/status endpoint is a validation component; it is not yet proof that Pro feature resources are protected. Public static files cannot be made private by adding a browser-side entitlement check.

**Environment restriction:** staging branch and staging D1 only. No production merge, production Worker deployment, production D1 migration, DNS change, or production OAuth-secret change is authorised by this work.
