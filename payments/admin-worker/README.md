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

## Cloudflare staging configuration and D1 isolation

Use the dedicated `wrangler.staging.toml` file for staging deployments. It defines:
- Worker name: `regtech-pro-subscription-admin-staging`
- Entry point: `src/index.js`
- Static assets directory: `./public`, binding: `ASSETS`
- Worker-first handling for all paths: `run_worker_first = ["/*"]`
- D1 binding: `DB`
- D1 database: `regtech-pro-subscription-admin-staging`
- D1 database ID: `6280aed9-eaad-4454-b3e8-c6e4c5e79f4e`
- D1 migration directory: `migrations`
- workers.dev enabled; preview URLs disabled.
- No production D1 binding and no preview D1 override are present in this staging file.

The existing `wrangler.toml` is NOT the staging configuration: its primary D1 binding points to database ID `786bdb2b-9603-4f10-8bb0-80fa671f7e1b`. Do not use it for a staging deployment. The staging configuration intentionally has a separate Worker name and exactly one D1 binding to the existing staging database.

For local/CLI staging validation, run from `payments/admin-worker`:
`npx wrangler deploy --config wrangler.staging.toml`

This command is documented for the staging target only; it has NOT been run. Deployment still requires separate explicit owner approval and confirmation of Cloudflare environment variables/secrets. Do not deploy from a Workers Builds project until its build command explicitly selects `wrangler.staging.toml`.

The Cloudflare Workers Builds root/path setting must point to the repository subdirectory `payments/admin-worker` (relative to the repository root). Do not connect this project to the main website root or the Finance Operations Toolkit project.

Do not add OAuth secrets to either Wrangler file or commit them. Configure the three non-secret variables and encrypted GOOGLE_CLIENT_SECRET in the staging Worker environment only. GOOGLE_OWNER_SUB remains pending until obtained from a verified owner Google sign-in.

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


## Immutable customer identity binding — staging only

Migration `0004_google_subject_entitlement_binding.sql` creates an owner-controlled mapping table from the immutable Google OIDC `sub` to the customer email recorded in the existing `managed_subscriptions` ledger, plus a separate audit table. Database triggers write an audit event atomically for link, update and unlink operations. It does not alter subscription rows or create a second payment, subscription or entitlement ledger.

Before any positive staging entitlement test:

1. Confirm the selected D1 is the existing `regtech-pro-subscription-admin-staging` database used by `regtech-entitlement-adapter-staging`. Do not apply this migration to production or the customer-auth D1.
2. Review D1 migration history. If migration 0004 is not applied, apply `0004_google_subject_entitlement_binding.sql` once to that staging database. The migration uses `CREATE TABLE IF NOT EXISTS` and can safely be inspected before execution.
3. Have the customer sign in to the isolated customer-auth staging Worker. Obtain the customer's own `customer.google_sub` value from their authenticated `GET /api/me` response.
4. The subscription owner independently verifies customer identity and subscription ownership. Check that neither the Google subject nor the customer email is already mapped to a different counterpart.
5. Create the identity mapping as the owner; database triggers record the action in `subscription_identity_link_audit` atomically. The subject is exact and case-sensitive; never derive it from email or accept a client-submitted subject as proof.
6. Confirm the mapping and corresponding verified subscription rows. Test each product independently. The adapter resolves the Google subject through this owner-controlled mapping, then still requires exact product key, verified payment, provisioned activation and an in-term subscription.
7. Preserve identity-link audit evidence. If a mapping conflict or incorrect link is found, stop entitlement tests and have the owner resolve it with a documented reason.

Example owner-operated staging SQL pattern (replace placeholders only after identity verification; run only against the staging D1):

```sql
-- Pre-check: either value already mapped means stop and review first.
SELECT google_sub, customer_email, linked_by, reason
FROM customer_google_identity_links
WHERE google_sub = '<VERIFIED_GOOGLE_SUB>'
   OR lower(customer_email) = lower('<CONFIRMED_CUSTOMER_EMAIL>');

-- Confirm the subscription ledger contains the expected verified rows.
SELECT id, customer_email, product_key, payment_status, activation_status
FROM managed_subscriptions
WHERE lower(customer_email) = lower('<CONFIRMED_CUSTOMER_EMAIL>');

-- Insert only when the pre-check confirms there is no existing mapping.
INSERT INTO customer_google_identity_links
  (google_sub, customer_email, linked_by, reason)
VALUES
  ('<VERIFIED_GOOGLE_SUB>', '<CONFIRMED_CUSTOMER_EMAIL>',
   '<OWNER_EMAIL>', 'Owner verified customer identity and subscription ownership');

-- Post-check.
SELECT google_sub, customer_email, linked_by, created_at
FROM customer_google_identity_links
WHERE google_sub = '<VERIFIED_GOOGLE_SUB>';
```

The mapping insert automatically creates the corresponding audit row through the migration trigger. Verify both the mapping and audit row after insertion; preserve the query results. Do not insert a mapping when either side already maps to a different counterpart. Never copy a subject from an unverified browser, infer it from an email address, or expose it in public logs. The customer-auth API returns only the signed-in user's own subject.

This is a controlled staging identity-link procedure, not an automated customer self-linking flow. Production use requires a separately reviewed owner workflow, production-specific migration and approval.
