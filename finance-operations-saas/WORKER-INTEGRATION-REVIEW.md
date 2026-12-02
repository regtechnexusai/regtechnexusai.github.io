# Finance Operations — Existing Cloudflare Worker Integration Review

## Decision

Use the already provisioned Cloudflare Worker + D1 + Google OAuth implementation as the target backend for the Finance Operations SaaS interface. Do not provision a second backend or replace the existing public demo. The Supabase-based scaffold is not yet connected to the live Worker and must not be presented as a working SaaS runtime.

This is a review and integration preparation document only. It does not change the deployed Worker, D1 database, OAuth settings, DNS, or production deployment.

## Evidence reviewed

From the user's Cloudflare dashboard screenshots:
- Worker: `finance-operations-api-preview`
- Active deployed version shown: `5ca8cddd`, status Ready
- D1 binding: `DB` → `finance-operations-preview-db`
- Worker environment includes configured secret names `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SIGNING_SECRET`, and variable `GOOGLE_REDIRECT_URI`; values were not viewed or copied.
- Preview Base bindings view showed a D1 binding named `DB`.
- Observability was disabled in the screenshot; zero displayed events therefore does not establish zero runtime errors.

From the user's Worker editor screenshots (deployed `worker.js`, partial source only):
- Session cookies and D1-backed `finance_sessions` lookup are present.
- Google ID token verification uses Google JWKS and RS256.
- OAuth state/nonce/PKCE-related cookies are present in the visible code.
- Visible routes include `GET /health`, `GET /auth/google/start`, `GET /auth/google/callback`, `GET /api/me`, `POST /auth/logout`, and invoice routes under `/api/invoices` including GET, POST and a visible PUT route.
- Invoice and audit operations use D1.
- Full route implementation, SQL schema, request/response contracts, and complete authorization checks have not been independently inspected.

## Previously observed OAuth failure

Prior Finance Operations testing reached Google's sign-in/consent step but failed on callback with Cloudflare **Error 1014 — CNAME Cross-User Banned** when using `api-preview.regtechnexusai.com`. This is a Cloudflare custom-domain/DNS routing failure, not evidence of an incorrect user email or phone number.

The subsequent implementation history targeted the Worker hostname:
`https://finance-operations-api-preview.regtechnexusai.workers.dev/auth/google/callback`

Before any OAuth retest, the deployed `GOOGLE_REDIRECT_URI` value and the Google OAuth client's authorized redirect URI must match the actual callback URL exactly. Do not expose or alter client secrets. Do not reuse the old custom domain unless its Cloudflare routing ownership issue is resolved.

## Known API surface from partial source screenshots

| Method | Path | Evidence |
|---|---|---|
| GET | `/health` | Visible route |
| GET | `/auth/google/start` | Visible route |
| GET | `/auth/google/callback` | Visible route |
| GET | `/api/me` | Visible route |
| POST | `/auth/logout` | Visible route |
| GET/POST | `/api/invoices` | Visible route |
| PUT | `/api/invoices/:id` | Partial route visible |

The root path `/` returned `{"error":"Not found"}`; this is not a valid health check and does not establish Worker failure.

## Integration gaps to close before connecting the SaaS UI

1. Confirm exact `workers.dev` hostname and exact deployed `GOOGLE_REDIRECT_URI` without revealing secret values.
2. Confirm Google OAuth authorized redirect URI matches the deployed callback exactly.
3. Inspect the complete invoice route contract: request fields, response fields, date and amount formats, pagination, and error handling.
4. Inspect D1 schema and tenant model. Confirm every invoice read/update/delete is scoped to the authenticated tenant and that a client cannot submit or change tenant ownership.
5. Confirm roles and permissions enforced server-side for every mutation; hiding UI controls is not an authorization control.
6. Confirm session cookie attributes (Secure, HttpOnly, SameSite, Path, expiry) and CSRF enforcement for every state-changing route.
7. Confirm OAuth state, nonce and PKCE verifier are validated, one-time, and bound to the initiating browser session.
8. Verify audit events are written safely and failures are handled without creating inconsistent invoice state.
9. Test login, logout, `/api/me`, invoice CRUD, tenant isolation and role denial on Preview with synthetic data only.

## Implementation guardrails

- Keep `/finance-operations/` public demo, its existing calculations, sample data and functionality unchanged.
- Keep the SaaS work isolated from the public demo.
- No production Worker edits, D1 migrations, secret changes, DNS changes, or production deployment.
- Do not assume the Supabase scaffold is integrated with Cloudflare D1. It is currently a separate implementation and needs a deliberate migration/adaptation before it can use the existing Worker.
- Do not claim end-to-end OAuth or SaaS readiness until Preview tests pass.
