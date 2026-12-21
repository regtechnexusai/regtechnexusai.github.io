# Customer authentication — staging bootstrap

Status: **build bootstrap only; authentication is not implemented or enabled**.

## Isolated staging configuration

- Worker: `regtech-customer-auth-staging`
- Worker entry point: `src/index.js`
- Preview-only D1 binding: `DB`
- Preview D1 ID: `d06b5ddd-91a9-4ff9-96d0-0d0ac133a3c`
- No default/production D1 binding is configured in this file.

The D1 ID matches the full ID emitted by the Cloudflare Wrangler preview error and the visible database ID prefix/name in the operator screenshot. Confirm the full ID in Cloudflare before any schema migration or data operation.

## Deliberate fail-closed behaviour

- `GET /health` returns a non-sensitive readiness response.
- All other paths return HTTP 503.
- No login, callback, session, logout, customer lookup, or entitlement endpoint is implemented.
- No user is authenticated and no Pro access is granted.

## Next gates

1. Confirm the Cloudflare Workers Builds root directory is `payments/customer-auth` and deploy command is `npx wrangler preview`.
2. Confirm the preview D1 binding points to the isolated database above.
3. Verify build and preview deployment.
4. Implement and independently review OIDC Authorization Code + PKCE, state/nonce, verified claims, session and CSRF protections, and audit schema.
5. Only then create/register a staging OAuth Web Client and configure staging-only secrets.
6. Run negative-path and browser regression tests before enabling customer login.

Do not use the owner-only subscription admin Worker, its callback, its secrets, or its D1 database for customer authentication. Do not change production resources.
