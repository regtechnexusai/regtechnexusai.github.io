# RegTech Nexus AI — Pro Subscription & Payments

Status: Phase 1 architecture baseline (not deployed; checkout disabled).

## Scope

One subscription and entitlement service for:
- ICMS Toolkit Pro
- MD/CEO Performance Calculator Pro
- Combined Institutional Pro

Payment rails:
- Paddle for international SaaS sales and USD/localized checkout, subject to supplier onboarding approval.
- SSLCOMMERZ for Bangladesh BDT checkout, subject to merchant approval and confirmation of supported payment/renewal capabilities.
- Bank/SWIFT transfer for enterprise invoices, recorded by an authorized administrator after independent bank-statement verification.

## Architecture

The GitHub Pages site remains a static presentation layer. Payment credentials, order creation, webhook verification, subscription state, invoices, and entitlement decisions must run server-side in a dedicated Cloudflare Worker with a D1 database (or an explicitly approved equivalent).

Suggested public API origin: a dedicated payments subdomain (for example, payments.regtechnexusai.com). Do not route live traffic until Cloudflare DNS/Worker configuration, access controls, secrets, database, and security tests have been approved.

The two product pages will call the same API. Existing calculator logic, scores, weights, formulas, assessment data, and ICMS controls must remain unchanged. Pro-only features must be gated by a server-verified entitlement; hiding a button in browser JavaScript is not access control.

### ICMS Pro workspace boundary (staging implementation)

The ICMS Obligation Register workspace is implemented as an authenticated route on the existing Customer Auth Worker, with a separate dedicated D1 database binding named `ICMS_WORKSPACE_DB`. The workspace database stores customer-owned records and append-only metadata audit events; it is not the Customer Auth database and is not the Subscription Admin ledger. Every read/write/delete rechecks the `icms_pro` entitlement and scopes SQL by the authenticated server-side customer ID. The initial scope is individual customer ownership only; institution-wide sharing and multi-user roles require a separately approved membership model. See [ICMS workspace staging runbook](customer-auth/ICMS_WORKSPACE_STAGING.md).

## Payment flows

### Paddle
1. Authenticated user selects a configured product/price.
2. Worker maps the public product key to a server-side Paddle price ID. Never accept amount or price ID from the browser.
3. Worker creates a Paddle transaction/checkout using the server API key.
4. Paddle sends signed webhooks. Worker verifies the signature over the exact raw request body and enforces timestamp tolerance and event idempotency.
5. Entitlement changes only after verified provider events and transaction/subscription state checks.

Bangladesh is not on Paddle's current unsupported-supplier-country list, but that does not guarantee account acceptance. Paddle makes the final supplier onboarding decision.

### SSLCOMMERZ
1. Authenticated user selects a BDT product/renewal.
2. Worker creates a server-side payment session with amount, currency and transaction ID generated from the database.
3. Browser is redirected to the hosted checkout URL.
4. IPN is treated as a notification only. Worker calls SSLCOMMERZ Order Validation API and compares transaction ID, amount, currency and status before recording payment.
5. Duplicate IPNs are idempotent; risky transactions are held for review.

The public SSLCOMMERZ developer flow documents session creation, IPN and Order Validation. Do not assume native recurring/subscription billing is available: confirm this in writing with SSLCOMMERZ for the merchant account. Until confirmed, local subscriptions use invoice-based/manual renewal rather than silently attempting card auto-debit.

### Bank / SWIFT
Enterprise invoices may be issued with payment instructions supplied by the business through its approved bank channel. No bank account details are committed to Git, browser JavaScript, source maps, or this application database. Staff mark an invoice paid only after independently verifying the credit in the bank statement/merchant portal; record verifier, time, reference and audit event.

## Core controls

- Never store PAN, CVV, full card numbers, online-banking credentials, merchant passwords, or bank login details.
- Secrets only in Cloudflare encrypted Worker secrets; never in Git or plaintext vars.
- Server-calculated price, currency, tax treatment and invoice totals.
- Authenticated user + institution/tenant authorization on every customer API.
- Provider webhook signature/validation, idempotency, replay protection, amount/currency matching.
- Append-only payment event and audit records; no client-side payment status writes.
- Separate sandbox and production credentials, databases and endpoints.
- Rate limits, strict CORS, request size limits, structured redacted logs, retention policy and backup/restore tests.
- Refunds, chargebacks, failed renewals, cancellations, grace periods and manual overrides are explicit state transitions.
- Do not activate paid entitlements until provider onboarding, secrets, webhook endpoints and end-to-end tests are complete.

## Data model

See [schema/0001_core.sql](schema/0001_core.sql).

## Implementation gates

1. Architecture/schema review.
2. Confirm legal business/merchant onboarding and provider capabilities.
3. Confirm product packaging, prices, billing interval, tax/invoice requirements and free-vs-Pro feature matrix.
4. Implement authentication and tenant membership.
5. Implement Worker + D1 + provider adapters in sandbox.
6. Implement entitlement checks in the two product pages without changing calculation logic.
7. Security, webhook replay/idempotency, failure/refund and reconciliation tests.
8. Owner review and separate approval before production deployment.

## Required configuration (never commit values)

- Paddle: vendor/account approval, API key, notification destination secret, product/price IDs.
- SSLCOMMERZ: sandbox/production store ID and password, IPN configuration, confirmed settlement and recurring-billing terms.
- Cloudflare: Worker deployment, D1 binding, encrypted secrets, DNS/route, rate limiting and logs.
- Identity: approved authentication provider, issuer/audience/JWKS configuration and institution membership model.

## Current status

This branch contains architecture and data-model design only. No checkout endpoint is live, no payment can be collected, no bank details or merchant credentials are stored, no page has been modified, and no production deployment has been performed.
