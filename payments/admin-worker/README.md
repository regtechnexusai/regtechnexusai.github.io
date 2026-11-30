# Pro Subscription Manager — owner-only OIDC staging implementation

Status: authentication revision prepared on an isolated feature branch; **not deployed**. No Cloudflare resources, DNS records, secrets, or database migrations have been created or changed.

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

## Required staging configuration — not yet supplied or configured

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

## Database

Existing migration 0001_subscription_manager.sql remains unchanged. New additive migration 0002_admin_authentication.sql adds:
- admin_sessions — hashed session and CSRF tokens, owner identity, expiry and revocation.
- admin_oauth_states — short-lived OAuth state, nonce and PKCE verifier.
- admin_login_events — minimal successful/denied login and logout events.

The new migration has **not** been applied to the existing D1 database. Validate against a disposable local database first. OAuth state rows older than 15 minutes are cleaned when a new login starts; session expiry and revocation are enforced during requests.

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
1. Run npm test and validate the SQL migration against a disposable SQLite database.
2. Test OIDC signature, issuer, audience, expiry, nonce, state, PKCE and owner identity checks.
3. Test unauthenticated access to the root page, static assets and all API endpoints.
4. Test CSRF rejection, session expiry, inactivity timeout, logout revocation and cookie attributes.
5. Test duplicate transaction references, invalid prices, payment transitions, audit records, date boundaries and CSV export.
6. Confirm no existing ICMS, MD/CEO, public payment or other product files are changed.
7. Review the GitHub Actions results and PR diff.

Deployment requires a separate owner approval. Do not apply migration 0002, configure DNS, create a Worker route, add secrets, or deploy as part of this source-code phase.

## Important limitations

- No payment gateway, bank feed, automatic reconciliation, invoice, customer portal, email, reminder scheduler or automatic product entitlement integration.
- No production deployment or production data.
- Owner identity and Google OAuth client configuration remain pending.
- This is a source-code implementation, not a live or production-ready service.
