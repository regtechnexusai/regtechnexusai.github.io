# Entitlement adapter — staging only

## Purpose and non-duplication rule

This Worker provides a narrow internal, read-only entitlement decision endpoint for the customer-auth staging Worker. It reuses the existing `managed_subscriptions` table in the subscription-admin STAGING D1 database. It does not create or maintain a second subscription, payment, entitlement, identity, or audit ledger.

The separate `pro_access_requests` register remains an administrative manual-access workflow. It is not payment evidence and is not considered a paid subscription grant by this adapter.

## Staging resources

- Worker: `regtech-entitlement-adapter-staging`
- D1 binding: `DB`
- Existing D1: `regtech-pro-subscription-admin-staging`
- D1 ID: `6280aed9-eaad-4454-b3e8-c6e4c5e79f4e`
- Entry point: `src/index.js`
- Endpoint: `POST /internal/entitlements/check`
- Caller: customer-auth Worker only, through Cloudflare service binding.

Do not bind this Worker to the production subscription-admin database. Do not apply new migrations; the adapter uses the existing schema.

## Decision rule

A subscription is active only when one existing `managed_subscriptions` row matches the authenticated server-derived email and requested product key, and all conditions hold:

- `payment_status = 'verified'`
- `activation_status = 'provisioned'`
- `subscription_start` is present and on/before the current date
- `subscription_end` is present and on/after the current date

Only `icms_pro` and `mdceo_pro` are accepted. The query is product-filtered. Pending, rejected, reversed, not-activated, provisioning-required, suspended, expired, future-dated and out-of-term records do not grant access.

The response contains only `active`, `product_key`, and (when active) `plan_tier` and `valid_until`. No bank reference, amount, customer name, internal note or audit data is returned.

## Internal request authentication

The customer-auth Worker derives the email from its authenticated server-side session. It signs the exact JSON body using HMAC-SHA-256 over:

`<unix_timestamp>.<raw_request_body>`

Headers:
- `x-rtn-timestamp`
- `x-rtn-signature` (lowercase hexadecimal HMAC)

The adapter rejects missing/invalid signatures and timestamps outside a 60-second window. The request is read-only; replaying a valid request within that short window cannot mutate subscription state. Keep the shared secret in Cloudflare encrypted Worker Secrets on both staging Workers. Generate it privately; never commit it or share it in chat.

## Deployment and configuration checklist

1. Create a separate Cloudflare Worker named `regtech-entitlement-adapter-staging`.
2. Connect its Git build to repository subdirectory `payments/entitlement-adapter`, with deploy command `npx wrangler deploy`.
3. Confirm the D1 binding points exactly to `regtech-pro-subscription-admin-staging` and ID `6280aed9-eaad-4454-b3e8-c6e4c5e79f4e`.
4. Add encrypted secret `ENTITLEMENT_ADAPTER_SECRET`.
5. Deploy and verify that the root route returns 404 and the internal endpoint rejects unsigned requests with 401.
6. On customer-auth staging, add a service binding named `ENTITLEMENT_ADAPTER` targeting `regtech-entitlement-adapter-staging`, and add the same secret name/value as an encrypted secret.
7. Deploy customer-auth only after the adapter exists and the binding resolves.
8. Test no subscription, pending payment, verified-but-not-provisioned, active ICMS, active MD/CEO, cross-product denial, future start, expiry, reversal and suspension.
9. Verify no public route can call the adapter directly; `workers_dev = false` and no public route are configured in Wrangler.
10. Keep product-side Pro feature enforcement disabled until the product integration is separately reviewed and approved.

## Limitations

- This is a staging decision adapter, not a complete production entitlement system.
- The admin ledger matches by the verified email held in the customer-auth server-side identity record. It does not introduce a duplicate Google identity table into the payment ledger.
- This endpoint does not protect static GitHub Pages assets by itself. The Pro feature boundary must enforce server-verified decisions before any protected server resource or operation is released.
- No customer-auth or subscription-admin production Worker, production D1, payment rail, public calculator or calculator formula is changed by this adapter.
