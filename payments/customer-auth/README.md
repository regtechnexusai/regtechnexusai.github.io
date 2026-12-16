# Customer authentication Worker — staging only

Status: implementation code and isolated D1 schema prepared; **not deployed**.
This service is separate from `payments/admin-worker`, which remains owner-only.

## Routes

- `GET /health` — non-sensitive service status.
- `GET /auth/login` — starts Google OIDC Authorization Code flow with PKCE S256, state and nonce.
- `GET /auth/callback` — consumes one-time state, exchanges the code, validates the Google ID-token signature and claims, then creates a customer session.
- `GET /api/me` — returns the authenticated customer identity.
- `POST /auth/logout` — revokes the session; requires matching CSRF cookie/header.
- `GET /api/entitlements?product_key=icms_pro|mdceo_pro` — currently returns HTTP 503 after authentication. This is deliberate: no trusted customer-to-subscription identity mapping or authenticated entitlement adapter has been approved/connected. No Pro access is granted.

## Security boundaries

- Customer-specific cookie names; no owner session or owner callback reuse.
- Google scopes limited to `openid email`; email must be verified.
- PKCE S256, cryptographically random state and nonce, one-time state consumption.
- RS256 signature validation against Google's JWKS; issuer, audience, expiry, issued-at, nonce and verified-email checks.
- Stable Google `sub` is the identity key. A different Google subject cannot silently claim an existing email; account linking requires a separately approved recovery process.
- Opaque random session token; only SHA-256 token/CSRF hashes stored in D1.
- Secure, HttpOnly, SameSite=Lax session cookie; separate readable CSRF cookie plus header validation for logout.
- No client-supplied email, product, price, payment state or local-storage flag can grant entitlement.
- No Google API scope beyond OpenID/email.

## Required staging configuration (not yet available)

1. Create a dedicated Cloudflare Worker named `regtech-customer-auth-staging`.
2. Create a dedicated D1 database named `regtech-customer-auth-staging`. Do not reuse the owner/admin D1 or production database.
3. Bind that D1 as `DB` and apply only `schema/0001_customer_auth.sql` to that new database.
4. Allocate and verify the exact HTTPS staging hostname; configure `CUSTOMER_AUTH_ORIGIN` and `CUSTOMER_AUTH_CALLBACK_URL` to that hostname and `/auth/callback`.
5. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as encrypted Worker secrets. Never commit them.
6. Only after the deployed callback is verified, create the Google OAuth Web Client with exactly that callback. Keep OAuth app in Testing mode and allow only approved test accounts.
7. Add rate limiting at the Cloudflare edge, strict same-origin access policy, request-size limits, monitoring and log redaction before testing.

The current Wrangler file is intentionally non-deployable: it contains no database ID, route or guessed hostname. Do not copy the production D1 ID or owner Worker callback into it.

## Entitlement integration remains a separate gate

The existing admin Worker records payment verification and provisioning but does not by itself technically enforce customer Pro access. Before connecting entitlements, implement a mutually authenticated server-to-server adapter that resolves the verified Google `sub` to an approved customer record and returns product-specific status. It must independently check product key, verified payment, provisioned activation, start/end dates, and reject pending, rejected, reversed, suspended and expired records. Never trust email alone as the binding key and never let customer-auth write payment or entitlement state.

Keep `icms_pro` and `mdceo_pro` isolated. Login to one product must not grant the other. Public calculators, formulas, weights, scoring, URLs and SEO remain unchanged.

## Validation boundary

The source can be syntax-checked and the schema can be checked locally, but no live Cloudflare D1, Worker route, OAuth callback or browser flow has been tested. The service is not production-ready and must not be deployed until the missing staging resources and security tests are completed.
