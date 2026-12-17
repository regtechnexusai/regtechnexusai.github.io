# Customer authentication Worker — staging only

Status: customer Google OIDC login and session verification are operational in the isolated staging Worker, as verified on 2026-12-17. The entitlement endpoint remains fail-closed until the separate read-only adapter is deployed and its service binding/secret are configured. This service is separate from `payments/admin-worker`, which remains owner-only.

## Verified staging resources

- Worker name: `regtech-customer-auth-staging`
- Worker hostname shown in Cloudflare: `https://regtech-customer-auth-staging.regtechnexusai.workers.dev`
- Dedicated D1 name: `regtech-customer-auth-staging`
- Dedicated D1 ID: `d06b5ddd-91a9-4ff9-96d0-0dd0ac133a3c`
- The four customer-auth tables were created successfully in that D1, as confirmed by the Cloudflare console output supplied during setup.
- These resources are not the owner/admin Worker or either subscription-admin database.

The Wrangler configuration binds only this dedicated D1 and uses the verified staging origin and callback below. Do not replace the D1 ID, hostname or callback with production or owner-service values.

## Routes

- `GET /health` — non-sensitive service status.
- `GET /auth/login` — starts Google OIDC Authorization Code flow with PKCE S256, state and nonce.
- `GET /auth/callback` — consumes one-time state, exchanges the code, validates the Google ID-token signature and claims, then creates a customer session.
- `GET /api/me` — returns the authenticated customer identity.
- `POST /auth/logout` — revokes the session; requires matching CSRF cookie/header and same-origin request.
- `GET /api/entitlements?product_key=icms_pro|mdceo_pro` — after customer authentication, makes a signed internal request to `regtech-entitlement-adapter-staging`. The adapter reads the existing subscription-admin staging ledger and returns a minimal product-specific decision. It fails closed with HTTP 503 until the service binding and shared encrypted secret are configured.

## Security boundaries

- Customer-specific cookie names; no owner session or owner callback reuse.
- Google scopes limited to `openid email`; email must be verified.
- PKCE S256, cryptographically random state and nonce, one-time state consumption.
- RS256 signature validation against Google's JWKS; issuer, audience, expiry, required issued-at, nonce and verified-email checks.
- Stable Google `sub` is the identity key. A different Google subject cannot silently claim an existing email; account linking requires a separately approved recovery process.
- Opaque random session token; only SHA-256 token/CSRF hashes stored in D1.
- Secure, HttpOnly, SameSite=Lax session cookie; separate readable CSRF cookie plus header validation for logout.
- No client-supplied email, product, price, payment state or local-storage flag can grant entitlement.
- No Google API scope beyond OpenID/email.

## Remaining staging setup — do not deploy until complete

1. Configure `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` as encrypted secrets on this staging Worker. Never commit secrets.
2. Deploy this Worker source to the staging Worker only, using the checked-in Wrangler configuration.
3. Verify `/health` and that `/auth/login` redirects to Google with the exact callback `https://regtech-customer-auth-staging.regtechnexusai.workers.dev/auth/callback`.
4. Only after verifying the deployed callback, create the Google OAuth Web Client with that exact authorized redirect URI. Keep the OAuth app in Testing mode and allow only approved test accounts.
5. Run the full staging security test plan, including real OIDC login, signature/claim rejection, session expiry/revocation, CSRF, rate limiting, log redaction and edge controls.

Do not create or reuse the owner OAuth callback. Do not deploy this code to the production domain or production Worker.

## Entitlement integration remains a separate gate

The existing admin Worker records payment verification and provisioning but does not by itself technically enforce customer Pro access. Before connecting entitlements, implement a mutually authenticated server-to-server adapter that resolves the verified Google `sub` to an approved customer record and returns product-specific status. It must independently check product key, verified payment, provisioned activation, start/end dates, and reject pending, rejected, reversed, suspended and expired records. Never trust email alone as the binding key and never let customer-auth write payment or entitlement state.

Keep `icms_pro` and `mdceo_pro` isolated. Login to one product must not grant the other. Public calculators, formulas, weights, scoring, URLs and SEO remain unchanged.

## Validation boundary

Repository CI currently validates syntax, unit tests and the SQL schema. No successful live Google OAuth flow, application Worker deployment, deployed callback, entitlement decision or production release has been verified. Passing CI is not production approval.

## Cloudflare Git build integration

- Connected to the existing `regtech-customer-auth-staging` Worker through Cloudflare Workers Builds.
- Production branch for this Worker is `fix/customer-auth-staging-config-review-20261217`.
- Repository working directory is `payments/customer-auth`.
- Build command is intentionally blank; deploy command is `npx wrangler deploy`.
- This integration is restricted to the staging Worker configuration in this directory. Do not connect it to Pages or the production site.
- A Git commit is required to trigger the first Cloudflare build. OAuth secrets remain unconfigured; login is not ready for use until those secrets and the Google OAuth client are configured and verified.
