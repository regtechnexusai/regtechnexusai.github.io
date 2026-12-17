# Customer Google sign-in — isolated Worker

Status: implementation source prepared; **not deployed and not connected to the Pro pages**.

This service is separate from `payments/admin-worker`. It authenticates customers using Google OpenID Connect Authorization Code + PKCE. It does not authenticate subscription administrators and must never reuse the owner-admin callback or cookie.

## Implemented routes

- `GET /health` — non-sensitive service health.
- `GET /auth/login?return_to=https://approved-origin` — starts Google sign-in. The return origin must exactly match `ALLOWED_ORIGINS`.
- `GET /auth/callback` — consumes single-use state, exchanges the code, verifies the Google ID-token signature and claims, and creates a server-side session.
- `GET /api/session` — returns only the current customer's basic identity; credentialed CORS is restricted to exact allowed origins.
- `POST /api/logout` — revokes the server-side session and clears both cookies; requires the CSRF cookie to be echoed in the `X-CSRF-Token` header and validates its stored hash.

## Required Cloudflare configuration

Create a **new, separate** Worker project with root directory `payments/customer-auth`. Bind a new D1 database to `DB`; do not bind the owner-admin database or any product payment ledger. Use a dedicated custom hostname under `regtechnexusai.com` (for example, an approved `auth.` subdomain) so the host-only `SameSite=Lax` session cookie remains same-site with the product pages. Do not use a `workers.dev` hostname for the final browser integration unless cookie behaviour is redesigned and independently tested.

Required non-secret Worker variables:
- `GOOGLE_CLIENT_ID`
- `PUBLIC_BASE_URL` — exact HTTPS origin of this customer-auth Worker.
- `ALLOWED_ORIGINS` — comma-separated exact HTTPS origins of the two production/staging product pages that are permitted to initiate sign-in.

Required encrypted Worker secret:
- `GOOGLE_CLIENT_SECRET`

Apply `migrations/0001_customer_auth.sql` to the new customer-auth D1 database only. Do not run migrations against the owner-admin or product databases.

## Google Cloud OAuth client

Create a dedicated Google OAuth Web client for customer sign-in only after the Worker is deployed and its exact callback URL is verified. Register:
- Authorised redirect URI: `<PUBLIC_BASE_URL>/auth/callback`
- Authorised JavaScript origins: leave empty; this implementation uses a server-side redirect flow.

Request only `openid email`. Keep the OAuth app in Testing mode until test accounts and end-to-end checks pass. Never reuse the owner-admin OAuth client.

## Important implementation boundary

This Worker establishes customer identity and sessions only. **It does not grant ICMS Pro or MD/CEO KPI Pro access.** A successful Google login is not proof of payment or entitlement. The separate product-specific entitlement services and audited provisioning workflow must be connected and tested before any protected Pro feature is enabled or any button is labelled as granting Pro access.

The current Pro pages must not be modified to show a functional login button until:
1. the customer-auth Worker is deployed and the callback is verified;
2. the Google OAuth client and encrypted secret are configured;
3. allowed origins are set to the exact pages;
4. login, logout, session expiry, CSRF/session handling and browser tests pass;
5. the product-specific entitlement check is available.

## Security notes

- Session tokens are opaque, random and stored only as SHA-256 hashes.
- Cookie is Secure, HttpOnly, SameSite=Lax and host-only.
- OAuth state is single-use; nonce and PKCE verifier are server-side.
- Google signature, issuer, audience, expiry, nonce and verified email are checked.
- Return redirects and CORS origins use exact allowlists.
- No Google password or access/refresh token is retained.
- Use synthetic test accounts only. No customer or bank evidence belongs in this service.
