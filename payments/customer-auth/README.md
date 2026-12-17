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

## Completed initial staging setup

- Dedicated customer-auth D1 and four tables are configured.
- Google OAuth Web Client is created in Testing mode.
- `GOOGLE_CLIENT_ID` (Text), `GOOGLE_CLIENT_SECRET` (encrypted Secret), `CUSTOMER_AUTH_CALLBACK_URL`, `CUSTOMER_AUTH_ORIGIN`, and D1 binding `DB` are configured on the staging Worker.
- Live staging Google login and `/api/me` were verified on 2026-12-17. The test identity was returned as authenticated.
- The OAuth redirect/callback and cookie delivery fix was merged in PR #674.

Do not reuse the owner OAuth callback or deploy this code to the production domain or production Worker.

## Entitlement adapter — staging integration in progress

The existing admin Worker records payment verification and provisioning in `managed_subscriptions`. The new `payments/entitlement-adapter` Worker reuses that same table in the existing subscription-admin STAGING D1; it creates no second payment, subscription, entitlement, identity or audit ledger.

The customer-auth Worker sends a signed internal request using the email from its authenticated server-side session. The adapter checks the exact product key, verified payment, provisioned activation, and current subscription start/end dates. It returns only a minimal decision. It does not write to the subscription ledger.

The separate `pro_access_requests` table remains a manual access-approval register. It is not payment evidence and is not included in the paid entitlement decision.

The adapter source and customer-auth service-binding integration are proposed in PR #675. The adapter Worker, D1 binding, shared encrypted secret and service binding have not yet been configured in Cloudflare. Until all are deployed and tested, `/api/entitlements` must remain fail-closed with HTTP 503.

Keep `icms_pro` and `mdceo_pro` isolated. Login to one product must not grant the other. Public calculators, formulas, weights, scoring, URLs and SEO remain unchanged. This API decision alone does not protect static GitHub Pages assets; product-side protected feature enforcement remains a separate release gate.

## Validation boundary

Live staging Google login and `/api/me` were verified on 2026-12-17. The entitlement adapter source is under review and has not yet been deployed or connected. No paid entitlement decision, protected product feature enforcement or production release has been verified. Passing CI is not production approval.

## Cloudflare Git build integration

- Connected to the existing `regtech-customer-auth-staging` Worker through Cloudflare Workers Builds.
- Current Cloudflare build branch for this Worker is `fix/customer-auth-staging-config-review-20261217`. The proposed adapter integration requires updating the branch only after the adapter Worker and service binding exist.
- Repository working directory is `payments/customer-auth`.
- Build command is intentionally blank; deploy command is `npx wrangler deploy`.
- This integration is restricted to the staging Worker configuration in this directory. Do not connect it to Pages or the production site.
- A Git commit triggers a Cloudflare build. OAuth login is already verified in staging; do not merge or deploy the new service-binding configuration until `regtech-entitlement-adapter-staging` exists and the encrypted shared secret is configured.
