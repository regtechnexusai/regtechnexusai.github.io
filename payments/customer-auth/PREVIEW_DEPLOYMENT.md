# Dedicated customer-auth Preview Worker

This runbook is for the isolated Preview Worker only. Do not use the staging
configuration (`wrangler.toml`) for this deployment.

## Cloudflare Workers Builds

Create a separate Worker project connected to
`regtechnexusai/regtechnexusai.github.io` with:

- Worker/project name: `regtech-customer-auth-preview`
- Production branch: `main`
- Root directory: `payments/customer-auth`
- Build command: leave blank
- Deploy command:

```sh
npx wrangler d1 migrations apply regtech-customer-auth-preview --remote --config wrangler.preview.toml && npx wrangler deploy --config wrangler.preview.toml
```

- Preview builds: OFF (this dedicated Worker is itself the Preview target).
- Do not add a Pages build command or use `npx wrangler deploy` without the
  explicit Preview config.

The migration command targets only the D1 database named
`regtech-customer-auth-preview`, whose ID is pinned in
`wrangler.preview.toml`. Verify the database name and ID in Cloudflare before
the first deployment.

## Before enabling Google OAuth

1. Add `https://auth-preview.regtechnexusai.com/auth/callback` to the
   authorized redirect URIs of the intended Google OAuth client. Preserve
   existing redirect URIs.
2. Attach `auth-preview.regtechnexusai.com` as a custom domain to this
   dedicated Worker (not to the staging Worker).
3. Add encrypted Worker secrets in this Preview Worker only:
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
4. Confirm the Preview Worker's `DB` binding resolves to
   `regtech-customer-auth-preview` and that its schema includes
   `customer_oauth_states.return_to`.
5. Test `GET /health`, then the Google OAuth login and callback, return-path
   allowlist, `GET /api/me`, and logout/CSRF behavior.

The Worker intentionally has no entitlement-adapter service binding or
`ENTITLEMENT_ADAPTER_SECRET`. Entitlement checks must remain fail-closed
(HTTP 503) until a separate Preview adapter is deliberately provisioned.

## Safety boundaries

- Never deploy this config to `regtech-customer-auth-staging`.
- Never change the existing `auth-staging.regtechnexusai.com` domain.
- Never bind this Worker to the staging or any Production D1 database.
- Never put OAuth secrets in Git, build variables, or this runbook.
- A successful GitHub Pages deployment does not prove this Worker deployed.
