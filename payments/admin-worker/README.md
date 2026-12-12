# Pro Subscription Manager — owner-only OIDC staging implementation

Status: source implementation and isolated staging deployment configuration prepared on a feature branch; **not deployed**. The dedicated D1 database and its two schema migrations were manually created and verified in the Cloudflare dashboard on 2026-11-30. No Worker deployment, DNS change, custom-domain route, or OAuth secret configuration has been performed.

## Purpose

Private manual subscription operations for ICMS Toolkit Pro and MD/CEO KPI Calculator Pro.

The manager supports customer/payment recording, server-side plan-price validation, manual bank-credit verification, subscription term dates, provisioning acknowledgement, expiry visibility, CSV export and administrator audit events.

## Authentication architecture

- Google OpenID Connect Authorization Code flow with PKCE.
- Only one owner identity is accepted, checked against both GOOGLE_OWNER_EMAIL and the stable Google sub configured as GOOGLE_OWNER_SUB.
- ID-token signature is verified using Google's published JWKS; issuer, audience, expiry, nonce and verified email are validated.
- OAuth state, nonce and PKCE verifier are generated per login; state and verifier are stored temporarily in D1 and the state is single-use.
- Server-side sessions are stored in D1; only SHA-256 hashes of session and CSRF tokens are stored.
- Session absolute lifetime: 8 hours; inactivity timeout: 30 minutes.
- Session cookie is Secure, HttpOnly, SameSite=Lax and host-only. A separate Secure, SameSite=Lax CSRF cookie is paired with an X-CSRF-Token header on POST requests.
- All routes, including the static admin interface, must pass through the Worker authentication middleware. The asset binding is configured with run_worker_first = ["/*"].
- No Google password, refresh token or long-lived Google access token is stored.

## Required staging configuration

Worker variables:
- GOOGLE_CLIENT_ID
- GOOGLE_OWNER_EMAIL
- GOOGLE_OWNER_SUB
- PUBLIC_BASE_URL (exact staging origin)

Worker Secret:
- GOOGLE_CLIENT_SECRET

Exact callback URI to register in the Google OAuth Web Client:
https://subscription-admin-staging.regtechnexusai.com/auth/callback

The Google OAuth project must request only openid email scopes. Do not enable unrelated Google APIs. The owner email and stable sub must be confirmed from a verified owner login before staging can be configured. Do not infer the owner's Google identity from a repository email or profile.

## Cloudflare staging configuration

The committed `wrangler.toml` configures:
- Worker name: `regtech-pro-subscription-admin`
- Entry point: `src/index.js`
- Static assets directory: `./public`, binding: `ASSETS`
- Worker-first handling for all paths: `run_worker_first = ["/*"]`
- D1 binding: `DB`
- D1 database: `regtech-pro-subscription-admin`
- D1 database ID: `786bdb2b-9603-4f10-8bb0-80fa671f7e1b`
- D1 migration directory: `migrations`
- workers.dev enabled for isolated staging verification; preview URLs disabled.

The Cloudflare Workers Builds root/path setting must point to the repository subdirectory `payments/admin-worker` (relative to the repository root). Do not connect this project to the main website root or the Finance Operations Toolkit project.

Do not add OAuth secrets to this file or commit them. Configure the three non-secret variables and the encrypted GOOGLE_CLIENT_SECRET in the Worker environment. GOOGLE_OWNER_SUB remains pending until obtained from a verified owner Google sign-in.

## Database and migration tracking

The dedicated D1 database was manually initialized in the Cloudflare SQL Console on 2026-11-30. Both migration files were executed successfully, and the following application tables were verified:
- managed_subscriptions
- subscription_admin_audit
- admin_sessions
- admin_oauth_states
- admin_login_events

The manual SQL Console execution did not initialize Wrangler's `d1_migrations` tracking metadata. Both migration files use `CREATE TABLE IF NOT EXISTS` and `CREATE INDEX IF NOT EXISTS` for their schema objects. Before deploying, inspect Wrangler's migration status against the selected D1 database. If Wrangler reports both migrations as pending because they were applied manually, confirm the migration files remain idempotent, then allow Wrangler to execute them once so the migration history is recorded. Do not use destructive SQL or drop existing tables. Re-run the table inventory after migration tracking is initialized.

## Subscription price matrix

| Tier | Term | Amount |
|---|---:|---:|
| Pro | 6 months | BDT 6,000 |
| Pro | 12 months | BDT 10,000 |
| Enterprise | 6 months | BDT 55,000 |
| Enterprise | 12 months | BDT 100,000 |

The amount is calculated server-side. The browser cannot submit a custom amount.

## Subscription workflow

1. Owner records customer and bank transfer details; status is pending_verification.
2. Owner independently checks cleared credit in the official bank account/statement. A screenshot or customer email alone is not evidence of receipt.
3. Owner verifies the payment. Subscription starts on the verification date and ends after six or twelve calendar months, clamped to the last valid day.
4. Status becomes provisioning_required.
5. After separately arranging product access, owner marks the record provisioned. This is an acknowledgement only; it does not technically unlock ICMS or MD/CEO features.
6. Rejection and reversal require a reason and are audit logged.

## Strict cost policy

- No Cloudflare Zero Trust activation.
- No Cloudflare Workers Paid plan.
- No overage billing authorisation.
- No paid authentication provider.
- No paid Google service or unrelated Google API.
- If a free limit is reached, the staging service may become unavailable; do not upgrade automatically.
- Verify the Cloudflare account's billing settings and any existing domain charges before deployment. Free-tier allowances do not guarantee that all account services are cost-free.

## Tests and deployment gates

Before staging:
1. Run npm test and validate the SQL migration against a disposable local database.
2. Test OIDC signature, issuer, audience, expiry, nonce, state, PKCE and owner identity checks.
3. Test unauthenticated access to the root page, static assets and all API endpoints.
4. Test CSRF rejection, session expiry, inactivity timeout, logout revocation and cookie attributes.
5. Test duplicate transaction references, invalid prices, payment transitions, audit records, date boundaries and CSV export.
6. Confirm no existing ICMS, MD/CEO, public payment or other product files are changed.
7. Review the GitHub Actions results and PR diff.

Deployment requires a separate owner approval. Do not configure DNS, create a custom-domain route, add OAuth secrets, or deploy without explicit deployment approval.

## Important limitations

- No payment gateway, bank feed, automatic reconciliation, invoice, customer portal, email, reminder scheduler or automatic product entitlement integration.
- No production deployment or production data.
- Owner identity and Google OAuth client secret configuration remain pending.
- This is a source-code implementation, not a live or production-ready service.


## Manual Pro access approval (separate from payment)

The administrator dashboard includes a **Manual Pro access approvals** register.
An administrator can create a pending request for ICMS Toolkit Pro or MD/CEO
KPI Calculator Pro, select Pro/Enterprise and a 6- or 12-month term, then
approve, reject, or revoke the request. This workflow does not collect or
require bank-transfer details and is stored separately from payment records.

Apply migration `0003_manual_pro_access_approval.sql` to the **staging D1
database first** before deploying the updated Worker. The dashboard uses the
existing owner-authenticated session and CSRF protection.

Important scope boundary: this records an administrator's access decision and
term. It is not yet an authentication/entitlement enforcement layer for
calculator assets hosted on public GitHub Pages. Do not describe approval as
technical protection of public static files.


## Isolated staging deployment — mandatory config

Use **only** `wrangler.staging.toml` for any staging deployment or migration. It defines a separate Worker name and binds `DB` directly to the isolated staging D1 database ID `6280aed9-eaad-4454-b3e8-c6e4c5e79f4e`. It contains no production D1 ID, custom domain, or production route.

From `payments/admin-worker`:

```sh
npm test
npm run check
npx wrangler d1 migrations list regtech-pro-subscription-admin-staging --remote --config wrangler.staging.toml
npx wrangler d1 migrations apply regtech-pro-subscription-admin-staging --remote --config wrangler.staging.toml
npx wrangler deploy --config wrangler.staging.toml
```

Before applying migrations, inspect the remote migration list and table inventory. The initial schema was manually created in the Cloudflare SQL Console; migration tracking may therefore differ from the physical schema. The migrations are additive/idempotent, but do not mark, skip, or re-run migrations blindly. Confirm the staging database identity in the Cloudflare dashboard and CLI output before every remote command. Never substitute `wrangler.toml` for `wrangler.staging.toml`.

The staging Worker must remain on its workers.dev hostname until all tests pass. Do not add a custom domain, production route, production D1 binding, DNS record, production OAuth client, or production secret. Do not enable a paid plan or billing overage.

## Staging completion boundary

The admin application can record payment verification and manual access decisions. **It does not yet enforce customer entitlements in either public calculator.** The calculator assets are publicly served static files, and a browser-side flag or email value would not provide an enforceable security boundary. A secure customer identity/session flow and a server-enforced Pro feature boundary are required before claiming Pro access is protected. Preserve all existing calculator algorithms and outputs when designing that integration.

A staging deployment is not complete until the staging Worker is actually deployed, staging-only OAuth configuration is verified, migrations are reconciled, live D1 smoke tests pass, and end-to-end customer authorization is tested. Repository configuration and passing unit tests alone do not establish deployment readiness.
