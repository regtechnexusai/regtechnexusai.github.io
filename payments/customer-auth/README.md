# Customer authentication Worker — staging only

Status: customer Google OIDC login and session verification were reported operational in the isolated staging Worker on 2026-12-17. The entitlement endpoint must remain fail-closed until the adapter service binding is successfully exercised end-to-end.

This service is separate from `payments/admin-worker`, which remains owner-only.

## Verified staging resources

- Worker name: `regtech-customer-auth-staging`
- Worker hostname shown in Cloudflare: `https://regtech-customer-auth-staging.regtechnexusai.workers.dev`
- Dedicated D1 name: `regtech-customer-auth-staging`
- Dedicated D1 ID: `d06b5ddd-91a9-4ff9-96d0-0dd0ac133a3c`
- The four customer-auth tables were reported created in that D1 during setup.
- These resources are separate from the owner/admin Worker and subscription-admin databases.

The Wrangler configuration binds only this dedicated customer-auth D1. Do not replace its D1 ID, hostname or callback with production or owner-service values.

## Routes

- `GET /health` — non-sensitive service status.
- `GET /auth/login` — starts Google OIDC Authorization Code flow with PKCE S256, state and nonce. Optional `return_to` accepts only exact allowlisted same-site product paths (`/`, `/icms-2026/`, `/icms-2026/pro/`, `/md-ceo-performance-calculator/`, `/md-ceo-performance-calculator/pro/`, `/finance-operations/`, `/alfiq/`, `/regulatory-gap-analyzer/`, `/derivatives/calculators/commodity/`). Any other value safely falls back to `/`; external URLs, query strings and fragments are not accepted. The selected path is stored server-side in the same one-time D1 OAuth state row (`customer_oauth_states.return_to`) and consumed atomically by the callback. The browser-bound Secure, HttpOnly state cookie remains the CSRF/state binding; no return-path cookie is used for the redirect.
- `GET /auth/callback` — consumes one-time state, exchanges the code, validates the Google ID-token signature and claims, then creates a customer session.
- `GET /api/me` — returns the authenticated customer identity.
- `POST /auth/logout` — revokes the session; requires matching CSRF cookie/header and same-origin request.
- `GET /api/entitlements?product_key=icms_pro|mdceo_pro` — after customer authentication, makes a signed internal request to `regtech-entitlement-adapter-staging`. The adapter reads the existing subscription-admin staging ledger and returns a minimal product-specific decision. It must fail closed until the internal service call and shared-secret validation have been verified.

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

## OAuth configuration management

- The Cloudflare dashboard currently holds `GOOGLE_CLIENT_ID` as a plain-text runtime variable and `GOOGLE_CLIENT_SECRET` as an encrypted secret, according to the supplied screenshots.
- The Wrangler config sets `keep_vars = true` to preserve dashboard-managed variables not declared in the file during deployment. This does not validate their values; confirm `GOOGLE_CLIENT_ID` is present and matches the Google OAuth Web Client before deploying.
- `GOOGLE_CLIENT_SECRET` must remain an encrypted Cloudflare secret. Never put it in this file, GitHub, build logs or client-side code.
- `CUSTOMER_AUTH_ORIGIN` and `CUSTOMER_AUTH_CALLBACK_URL` are declared in `[vars]` and must remain aligned with the registered Google OAuth redirect URI.
- Before deployment, inspect Wrangler's remote/local configuration diff. Stop if it proposes removing or changing any required variable, secret, D1 binding or service binding.

## Completed initial staging setup

- Dedicated customer-auth D1 and four tables were reported configured.
- Google OAuth Web Client was created in Testing mode.
- The Cloudflare dashboard showed `GOOGLE_CLIENT_ID` (Text), `GOOGLE_CLIENT_SECRET` (encrypted Secret), `CUSTOMER_AUTH_CALLBACK_URL`, `CUSTOMER_AUTH_ORIGIN`, and D1 binding `DB`.
- Live staging Google login and `/api/me` were reported verified on 2026-12-17.
- The OAuth redirect/callback and cookie delivery fix was merged in PR #674.
- Server-side OAuth return-path persistence is implemented in `src/index.js` and migration `schema/0002_oauth_return_path.sql`; staging D1's `return_to` column was confirmed present in the supplied Cloudflare console screenshot on 2026-12-22.
- The Cloudflare Workers Builds connection uses this repository and the customer-auth working directory; a push to the configured build branch triggers `npx wrangler deploy`. A staging redeployment is required for the live Worker to run the server-side return-path code.

Do not reuse the owner OAuth callback or deploy this code to the production domain or production Worker.

## Entitlement adapter — staging integration

The existing admin Worker records payment verification and provisioning in `managed_subscriptions`. The `payments/entitlement-adapter` Worker is intended to reuse that table in the existing subscription-admin STAGING D1; it must not create a second payment, subscription, entitlement, identity or audit ledger.

The customer-auth Worker sends a signed internal request using the email from its authenticated server-side session. The adapter checks the exact product key, verified payment, provisioned activation, and current subscription start/end dates. It returns only a minimal decision and must not write to the subscription ledger.

The separate `pro_access_requests` table is a manual access-approval register. It is not payment evidence and must not grant paid entitlement.

### Cloudflare evidence and unresolved deployment issue

Dashboard screenshots supplied on 2026-12-17 showed:

- A Worker named `regtech-entitlement-adapter-staging`.
- Ready versions in its deployment history.
- A D1 binding named `DB` displayed as `regtech-pro-subscription-admin-staging`.
- An encrypted secret with a name beginning `ENTITLEMENT_ADAPTER_S...`.
- The customer-auth Worker service binding `ENTITLEMENT_ADAPTER` selecting `regtech-entitlement-adapter-staging` with the Default entrypoint.

However, a customer-auth Workers Build at 2026-12-17 08:48 UTC failed with Cloudflare error 10143: the referenced adapter Worker was not found. The adapter's later dashboard deployment/version observations do not prove that it was available at the time of that failed build or that the service binding now resolves successfully.

Therefore, do not describe the integration as operational until a new staging deployment succeeds and a real authenticated customer request completes the internal service call successfully.

## Required deployment order

1. Verify the exact adapter Worker name and account.
2. Verify that the adapter has a valid deployed version (not merely an uploaded Ready version).
3. Verify its D1 binding points only to subscription-admin STAGING D1.
4. Verify its encrypted adapter secret is configured.
5. Verify the customer-auth service binding selects the exact adapter Worker and Default entrypoint.
6. Verify both Workers are in the same Cloudflare account and compatible service-binding scope.
7. Inspect Wrangler local/remote configuration differences. Stop if required OAuth variables, secrets or bindings would be removed or changed.
8. Deploy the adapter first if deployment is required and explicitly approved.
9. Verify adapter deployment and service availability.
10. Deploy customer-auth staging only after the adapter target is resolvable.
11. Test Google login, `/api/me`, signed internal entitlement calls, negative cases and both product keys independently.

Do not change production traffic, publish a public adapter route, or promote a staging Worker to production as a workaround.

## Validation boundary

Live staging Google login and `/api/me` were reported verified on 2026-12-17. Dashboard screenshots show the adapter Worker and customer-auth service binding configuration, but the original service-binding deployment error has not yet been proven resolved. No successful end-to-end paid entitlement decision, protected product feature enforcement or production release has been verified.

Keep `icms_pro` and `mdceo_pro` isolated. Login to one product must not grant the other. Public calculators, formulas, weights, scoring, URLs and SEO remain unchanged. This API decision alone does not protect static GitHub Pages assets; product-side protected feature enforcement remains a separate release gate.

## Cloudflare Git build integration

- Customer-auth staging is connected to Cloudflare Workers Builds.
- Repository working directory: `payments/customer-auth`.
- Build command: intentionally blank.
- Deploy command: `npx wrangler deploy`.
- The Worker must remain restricted to the staging configuration in this directory. Do not connect it to Pages or the production site.
- A Git commit on the configured build branch can trigger deployment. Do not deploy until the adapter target is verified and Wrangler's configuration diff is safe.
