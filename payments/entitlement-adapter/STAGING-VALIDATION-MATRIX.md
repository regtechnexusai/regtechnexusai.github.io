# Staging entitlement adapter validation matrix

Status: automated adapter security/eligibility matrix added on 2026-12-17. This document is a test plan and release-control record; it does not claim that live D1 fixture cases or production enforcement have been completed.

## Scope and boundaries

- Target only `regtech-entitlement-adapter-staging` and the existing subscription-admin STAGING D1 (`regtech-pro-subscription-admin-staging`).
- Read-only entitlement lookup against the existing `managed_subscriptions` ledger.
- No new subscription, payment, entitlement, identity or audit ledger.
- No changes to production Worker, production D1, payment rails, public calculators, scoring/formulas, URLs, SEO or product architecture.
- `pro_access_requests` is a manual approval workflow and is not evidence of verified payment; it must not be treated as a paid subscription.

## Automated checks

The adapter test suite covers:

| Scenario | Expected result |
|---|---|
| Unknown/public route | 404 |
| Missing D1 or shared secret | 503 (fail closed) |
| Missing signature | 401 |
| Tampered body/signature | 401 |
| Malformed, stale or future timestamp (>60 seconds) | 401 |
| Request body above 4,096 characters | 413 |
| Malformed JSON | 400 |
| Missing/invalid Google subject or unapproved product key | 400 |
| No eligible subscription row | 200 with `active:false` |
| Matching eligible row | 200 with minimal active response |
| Unapproved product | 400; no D1 query |

The eligibility query must resolve the exact immutable `google_sub` through the owner-controlled `customer_google_identity_links` mapping and then constrain one `managed_subscriptions` row by the mapped email, exact product key, `payment_status='verified'`, `activation_status='provisioned'`, non-null subscription dates, start date not in the future, and end date not in the past. The request cannot supply or override the mapped email.

## Required live staging D1 cases

Use only clearly labelled synthetic staging records, approved by the staging data owner. Never create test records in production. Preserve the unique bank transaction reference constraint and remove synthetic records after testing under the approved staging data-retention process.

For each product independently (`icms_pro`, `mdceo_pro`), test:

1. Verified + provisioned + current date range: expected active.
2. Pending verification + provisioned: inactive.
3. Rejected + provisioned: inactive.
4. Reversed + provisioned: inactive.
5. Verified + not activated: inactive.
6. Verified + provisioning required: inactive.
7. Verified + provisioned + future start date: inactive.
8. Verified + provisioned + expired end date: inactive.
9. Verified + provisioned for the other product: inactive for the requested product.
10. Same Google subject with one qualifying row for one product must not activate the other product.

The adapter code does not mutate the D1. The live cases require controlled staging rows in the existing subscription-admin D1. Before positive tests, an authorized owner must create the verified Google-subject-to-customer-email mapping in `customer_google_identity_links` and record the action in `subscription_identity_link_audit`. Preserve the identity-link audit record. Do not use the public customer endpoint to create or verify payment records.

## Customer-auth staging smoke test already observed

On 2026-12-17, the user supplied browser results showing:
- Google OAuth account selection and return to the customer-auth Worker.
- `GET /api/me` returned `authenticated:true` for the signed-in test account.
- `GET /api/entitlements?product_key=icms_pro` returned `active:false`.
- `GET /api/entitlements?product_key=mdceo_pro` returned `active:false`.

These responses are consistent with authenticated lookup and no matching current eligible subscriptions. They do not by themselves prove each database status/date branch or positive activation.

## Production release gates — NOT APPROVED

Do not enable production customer Pro access until all of the following are evidenced:

- CI and adapter security/eligibility tests pass.
- Live staging D1 matrix above passes for both products.
- Customer-auth and adapter staging secrets are confirmed identical and rotated to a privately generated cryptographically secure value before production; never reuse a value disclosed in chat.
- Production uses separate credentials, service bindings, secrets and database resources, with least privilege and rollback tested.
- Product-side server-side enforcement is implemented for each paid/protected operation. A static GitHub Pages page or a client-side flag is not access control.
- Positive, negative, cross-product, expiry, revocation and session-recovery scenarios are tested end to end.
- Audit evidence exists for payment verification, provisioning, access decisions and revocation.
- Security review covers verified-email change/recovery, owner-controlled Google-subject linking, session revocation, HMAC key rotation, replay window and operational monitoring.
- Explicit release approval is recorded.

## Current conclusion

The observed staging browser smoke tests passed for authentication and returned inactive decisions for both product keys. Automated tests are being expanded to cover the adapter's request-security and eligibility predicates. The live D1 positive/negative fixture matrix and product-side protected-feature enforcement remain outstanding. Therefore this work is not production-ready and must not be described as customer Pro activation.
