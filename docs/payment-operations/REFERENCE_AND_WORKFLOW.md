# Payment Reference and Workflow Standard

## 1. Product codes

| Product | Code | Data boundary |
|---|---|---|
| Finance Operations Toolkit | FOT | Own database/ledger |
| ICMS Toolkit | ICMS | Own database/ledger |
| MD/CEO KPI | MDKPI | Own database/ledger |
| RegIntel-AI | RIAI | Own database/ledger |

## 2. Reference format

`RTN-[PRODUCT]-[REGION]-[CURRENCY]-[YYMM]-[SERIAL]`

Examples are illustrative only:
- `RTN-FOT-BD-BDT-2612-000001`
- `RTN-ICMS-INT-USD-2612-000001`
- `RTN-MDKPI-BD-BDT-2612-000001`
- `RTN-RIAI-INT-EUR-2612-000001`

Region values: BD (Bangladesh domestic transfer), INT (international transfer).
Currency is the actual requested settlement currency; USD must not be assumed for every international transfer.
Serial is monotonically generated within a product + region + currency + month namespace, with a database uniqueness constraint. A reference is generated per payment request, never reused, and never treated as proof of receipt.

## 3. Payment request lifecycle

`created -> awaiting_payment -> evidence_submitted -> under_review -> verified`

Alternative terminal/exception states:
- `rejected` (reason mandatory)
- `expired`
- `cancelled`
- `refund_pending -> refunded`
- `reversed` (bank reversal evidence mandatory)

Only an authorised reviewer may move a payment from under_review to verified. Subscription activation follows verified bank credit and product-specific entitlement rules. A receipt screenshot alone is not proof of cleared funds.

## 4. Required payment request fields

- internal payment_request_id (random opaque ID; do not expose sequential database IDs)
- product_code
- customer_id / registered email reference
- plan_code and term
- amount_minor_units (integer) and currency
- region
- reference_id (unique)
- bank_profile_version_id
- created_at, expires_at
- payment status
- transaction/remittance reference (sensitive; access restricted)
- evidence storage pointer (private object storage only; never public repository)
- reviewed_by, reviewed_at, rejection/reversal reason
- subscription_id / entitlement event ID where applicable

Never store full card data, bank login credentials, Google tokens, or unnecessary identity documents.

## 5. Ledger separation

Each product owns its own:
- payment_requests
- payment_events (append-only)
- refunds/reversals
- subscription/entitlement linkage
- reconciliation exceptions
- admin audit events

A common bank account does not justify a common product ledger. If bank-statement reconciliation is performed centrally, the reconciliation service must write product-scoped results into each product ledger and retain the original bank transaction reference in restricted storage.

## 6. Idempotency and reconciliation

- Enforce uniqueness on reference_id within the product ledger.
- Enforce idempotency on provider event IDs and bank transaction identifiers where available.
- Do not auto-activate from a customer-submitted form, screenshot, email, or client-side status.
- Match bank credit by amount, currency, value date, sender/remitter details where lawful, and transaction/remittance reference.
- Handle short-paid, overpaid, duplicate, reversed, chargeback, intermediary-fee and currency-conversion cases as exceptions.
- Record every state transition as an append-only event with actor and timestamp.
- Reconcile each product's total receipts/refunds to the bank statement on a defined cadence.

## 7. Local vs international routes

Domestic BDT and international remittance/card/OPGSP routes are separate configurations. The international route remains disabled until the AD bank and relevant provider confirm permitted business activity, documents, purpose code, settlement currency, repatriation and evidence requirements in writing. Do not publish SWIFT/BIC or international instructions until confirmed.

## 8. Security controls

- Bank profile values are private server-side secrets/configuration, not source constants.
- Public UI may display only a bank profile that is explicitly marked approved_for_publication=true and active.
- Admin access requires strong authentication, CSRF protection, least privilege and audit logging.
- Mask account number by default in admin UI; reveal only on explicit privileged action.
- Never log full account number, personal account-holder data, full remittance evidence or secrets.
- Rate-limit payment request and evidence endpoints; validate MIME type/size; malware scan uploaded files.
- Restrict evidence to private storage with short-lived signed access.
- Use TLS, secure cookies, strict origin checks, content security policy, backup and restore tests.
- No payment activation from untrusted client parameters; plan price and product mapping are server-side.
