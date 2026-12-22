# Customer authentication staging test plan

Use synthetic identities and a dedicated customer-auth staging D1 only. No production customer data, bank evidence or owner credentials.

## Identity and OIDC

- [ ] Correct Google account completes login and receives a customer session.
- [ ] OAuth error, missing code/state, expired state and replayed state are denied.
- [ ] PKCE verifier mismatch is denied by Google token endpoint.
- [ ] Invalid JWT signature, unknown key ID, wrong algorithm, wrong issuer, wrong audience/authorized party, expired token, future issued-at, nonce mismatch and unverified email are denied.
- [ ] JWKS outage fails closed.
- [ ] Duplicate email under a different Google `sub` is denied; no implicit account linking.
- [ ] OAuth callback URI mismatch is rejected by provider and local configuration validation.

## Session and request security

- [ ] Session token and CSRF token are random; only hashes are stored.
- [ ] Session cookie is Secure, HttpOnly, SameSite=Lax and host-only.
- [ ] CSRF cookie/header mismatch and cross-origin logout are denied.
- [ ] Logout revokes session and clears both cookies.
- [ ] Absolute expiry and 30-minute idle timeout are enforced.
- [ ] Unauthenticated `/api/me` and entitlement calls return 401.
- [ ] Unknown routes and unsupported product keys are denied.
- [ ] Rate limiting, log redaction, request-size limits, CORS and security headers are verified at the deployed edge.

## Entitlement and product isolation

- [ ] Google sign-in alone grants no Pro entitlement.
- [ ] Entitlement API remains fail-closed until authenticated server-to-server adapter is approved.
- [ ] `icms_pro` cannot grant `mdceo_pro`; `mdceo_pro` cannot grant `icms_pro`.
- [ ] Pending/unverified/rejected/reversed payments are denied.
- [ ] Only provisioned, verified, in-date subscriptions are eligible.
- [ ] Expired, suspended, revoked or reversed subscriptions are denied immediately.
- [ ] Browser-supplied email, product key, amount, plan or localStorage flags cannot change the server decision.
- [ ] Customer auth cannot create, modify or approve payment records.

## Release evidence

Record Worker version, D1 database name/ID, migration result, OAuth client ID (never secret), exact origin/callback, test account identifiers (non-sensitive), request/response status, audit-event IDs and reviewer sign-off. Redact tokens, authorization codes, cookies, client secrets and personal customer data.

Passing these tests is necessary but not sufficient for production approval. Production OAuth, DNS, routes, secrets, databases and deployments require separate explicit approval.
