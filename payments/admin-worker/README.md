# Pro Subscription Manager — isolated staging implementation

Status: source implementation prepared; **not deployed**. No Cloudflare resources have been created or changed.

## Purpose

A private operational register for manually reconciling bank-transfer subscriptions for:
- ICMS Toolkit Pro
- MD/CEO KPI Calculator Pro

It supports customer/payment recording, server-side plan-price validation, bank-credit verification workflow, subscription term dates, manual access-provisioning acknowledgement, expiry visibility, CSV export and append-only administrator audit events.

## Price matrix enforced by the Worker

| Tier | Term | Amount |
|---|---:|---:|
| Pro | 6 months | BDT 6,000 |
| Pro | 12 months | BDT 10,000 |
| Enterprise | 6 months | BDT 55,000 |
| Enterprise | 12 months | BDT 100,000 |

The amount is calculated server-side. The browser cannot submit a custom amount.

## Security model

- Deploy only on a dedicated administrative hostname (for example, `subscription-admin.regtechnexusai.com`).
- Protect the entire hostname with a Cloudflare Access self-hosted application and an explicit allow policy for named administrators.
- The Worker independently validates the `Cf-Access-Jwt-Assertion` signature against the Cloudflare Access JWKS, issuer, audience, expiry and administrator email allowlist.
- `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `ADMIN_EMAILS` must be configured before deployment. Do not use a public unauthenticated Workers URL.
- A dedicated D1 database must be created for this tool. Do not reuse GaaS, Finance Operations or any production database.
- No bank account number, card data, receipt image, OTP, PIN, password or bank login credential is stored by this manager.
- No customer-facing endpoint is provided in this first operational phase. An administrator records the customer-submitted details after receiving an enquiry.
- API responses are non-cacheable; request bodies are size-limited; state transitions are server-side and audited.

## Workflow

1. Administrator records customer name/email, product, tier, term, deposit date and bank transaction reference. The record is `pending_verification`.
2. Administrator independently checks the cleared credit in the official bank account/statement. A screenshot or customer email alone is not evidence of receipt.
3. Administrator uses **Verify**. The Worker records the verifier and timestamp, sets the subscription start date to the verification date and calculates the end date by adding six or twelve calendar months (clamped to the last valid day of the target month).
4. The record moves to `provisioning_required`. This is **not** automatic product entitlement.
5. After separately arranging the promised product access, the administrator selects **Mark provisioned**. This records an administrative acknowledgement only.
6. Rejected, reversed and provisioning actions require a reason/confirmation and are audit logged.

## Important limitations — do not overstate capability

- This is a subscription operations register, not an authentication provider or entitlement enforcement service.
- Marking a record as provisioned does not technically gate or unlock ICMS or MD/CEO KPI features. Product-side server-verified entitlement checks are a separate implementation phase.
- No bank feed, statement integration, automatic reconciliation, invoice issuance, receipt upload, customer portal, automated email, reminder scheduler or gateway integration is implemented.
- Expiry is derived from the verified subscription end date in the register. Scheduled notifications and automatic expiry enforcement are not implemented.
- Enterprise multi-user access and collaboration are not provisioned by this manager.
- Payment status must be updated only by an authorised administrator after independent evidence checks.

## Staging setup gates

1. Create a **new, dedicated staging D1 database** in the correct Cloudflare account.
2. Copy `wrangler.toml.example` to a local `wrangler.toml`; replace the placeholder D1 ID with the new staging database ID.
3. Create a Cloudflare Access application for the dedicated admin hostname. Restrict access to explicitly authorised administrator identities. Record the exact team issuer URL and application AUD.
4. Set `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `ADMIN_EMAILS` in the staging Worker environment. Keep the administrator allowlist narrow.
5. Apply `migrations/0001_subscription_manager.sql` only to the new staging D1 database.
6. Run local syntax and migration tests, then deploy the Worker only to the staging hostname.
7. Test unauthorised access, non-allowlisted identities, duplicate transaction references, invalid price combinations, verification without bank evidence, rejection/reversal reason enforcement, provisioning state transitions, audit records, date boundaries and CSV export.
8. Confirm that the existing product calculators, scoring, formulas, ICMS controls and public payment pages are unchanged.
9. Obtain separate owner approval before production resources, production hostname, production data or entitlement integration are introduced.

## Local checks

- `npm test` runs Node syntax validation for the Worker.
- Apply the migration to a disposable local SQLite database and verify table/index creation.
- Use synthetic customer names, emails and transaction references only.

## Files

- `src/index.js` — Cloudflare Worker API and Cloudflare Access JWT validation.
- `public/index.html` — administrator interface.
- `migrations/0001_subscription_manager.sql` — isolated D1 schema.
- `wrangler.toml.example` — intentionally incomplete staging configuration.
