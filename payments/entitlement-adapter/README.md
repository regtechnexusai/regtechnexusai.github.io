

## Workers Builds trigger note

A fresh push to `fix/customer-auth-staging-config-review-20261217` is used to trigger the isolated staging Worker build. Do not retry an older build created from `main`; verify the new build is associated with the configured staging branch.


## Staging validation matrix

The adapter test suite exercises the following read-only decision boundary:

| Scenario | Expected result |
| --- | --- |
| Public/unknown route or wrong HTTP method | 404 |
| Missing D1 binding or shared secret | 503 (fail closed) |
| Missing/invalid signature | 401 |
| Timestamp outside the 60-second tolerance | 401, without a D1 query |
| Request body changed after signing | 401, without a D1 query |
| Unsupported product key | 400, without a D1 query |
| Missing, malformed or oversized Google subject | 400, without a D1 query |
| No row satisfying all subscription conditions | 200 with `active: false` |
| Current, verified, provisioned, product-matched row | 200 with minimal active decision |

The D1 lookup is read-only. It first resolves exact immutable `google_sub` through the owner-controlled `customer_google_identity_links` table, then joins the existing `managed_subscriptions` ledger by the mapped customer email. The same subscription row must match the exact product key, verified payment, provisioned activation, non-null start/end dates, and a subscription period covering the current UTC date. Client-supplied email is never accepted as the authorization key. The adapter creates no payment or subscription records.

### Live staging evidence and limits

On 2026-12-17, the customer-auth staging login and `/api/me` were verified in a browser. Authenticated lookups for `icms_pro` and `mdceo_pro` each returned `active: false` with HTTP-success JSON. This demonstrates the authenticated lookup path and inactive decision response for the test identity; it does not demonstrate a positive live entitlement against an actual qualifying staging ledger row.

A live positive test requires an authorised staging administrator to create/verify/provision a controlled test subscription in the existing subscription-admin STAGING ledger, link its `google_sub` through the owner-controlled identity-link process, then query with that subject and product. Do not use production data, fabricate payment evidence, bypass payment verification, or create a second ledger for this test. After the test, revoke/expire or otherwise clean up the controlled staging record through the existing admin workflow and preserve its audit trail.

### Release gates (not satisfied by adapter CI alone)

- Positive live D1 entitlement test for each product.
- Live negative cases for pending, rejected/reversed, not-provisioned, wrong-product, not-yet-started and expired rows.
- Product-side enforcement at a server-controlled operation boundary. A public/static GitHub Pages page or client-side JavaScript check is not an access-control boundary.
- Review of account lifecycle, verified-email changes and support recovery; ensure each paid subscription is explicitly linked to the correct immutable Google subject.
- Production-specific secrets, bindings, D1, deployment review, monitoring and rollback plan.

Until these gates are signed off, this remains staging-only and must not grant customer-facing Pro access.
