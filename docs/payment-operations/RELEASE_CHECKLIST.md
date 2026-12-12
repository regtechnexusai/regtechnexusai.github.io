# Payment Operations — Release Checklist

## A. Business and bank approval
- [ ] Verify the proprietor's exact account title and account type directly against an EBL bank document.
- [ ] Obtain written EBL/AD-branch confirmation that the proprietor account may receive the intended domestic business subscription receipts.
- [ ] Obtain written EBL/AD-branch confirmation of the permitted international SaaS/software service-export receipt route, currencies, purpose code, documents, charges and settlement treatment.
- [ ] Confirm whether a dedicated business current account is required.
- [ ] Confirm tax/VAT, trade-licence, e-TIN, DBID and other applicable documentation with the bank/provider and qualified local adviser.
- [ ] Obtain payment-provider written onboarding approval and fee/settlement/chargeback terms before enabling a gateway.

## B. Product implementation
- [ ] Finance Operations Toolkit: isolated payment ledger, payment request API, admin verification, subscription entitlement and tests.
- [ ] ICMS Toolkit: isolated payment ledger, payment request API, admin verification, subscription entitlement and tests.
- [ ] MD/CEO KPI: isolated payment ledger, payment request API, admin verification, subscription entitlement and tests; calculator logic unchanged.
- [ ] RegIntel-AI: isolated payment ledger, access entitlement and tests; research engine unchanged.
- [ ] Google sign-in method remains consistent, but OAuth clients, callback URLs, sessions, roles and data stores remain product/environment isolated.
- [ ] Pro Subscription Manager remains a separate admin application; do not silently extend its authority or use it as a common product database.

## C. Security and QA
- [ ] No bank data or payment secrets in Git, browser bundles, logs, public endpoints or analytics.
- [ ] Unique references and idempotency tested.
- [ ] Duplicate, partial, excess, delayed, reversed and refunded payments tested.
- [ ] Unauthenticated access, CSRF, RBAC, rate limits, file-upload controls and audit events tested.
- [ ] Backup/restore and reconciliation tests passed.
- [ ] Existing calculator, product and site regression tests passed.
- [ ] Independent review of payment and privacy controls completed.

## D. Publication gate
- [ ] All bank fields verified by owner against bank-issued documents.
- [ ] Domestic/international route approval evidence recorded.
- [ ] Public-facing instructions display only approved fields.
- [ ] Account number is masked/omitted unless publication is necessary and explicitly approved.
- [ ] Owner performs final review.
- [ ] Explicit owner approval recorded before merge/deployment/publication.

**Default:** keep all payment pages in draft/unavailable mode. No publication or production activation by default.
