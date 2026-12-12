# RegTech Nexus AI — Four-Product Payment Operations Pack

Status: **Draft implementation specification — NOT PUBLIC / NOT PAYMENT-ACCEPTANCE AUTHORITY**

This pack prepares a controlled payment workflow for four distinct products:
1. Finance Operations Toolkit (FOT)
2. ICMS Toolkit
3. MD/CEO KPI (MDKPI)
4. RegIntel-AI (RIAI)

## Non-negotiable boundaries
- Each product retains its own application, customer records, payment ledger, subscription/entitlement records, and audit trail.
- A common reference-ID convention and common bank-profile configuration are permitted; a shared product database or shared entitlement engine is not.
- Pro Subscription Manager remains a separate administrative application. Its currently documented scope remains ICMS Toolkit Pro and MD/CEO KPI Pro; it is not the payment backend for all four products.
- Existing calculator logic, scoring, weights, algorithms, and product functionality must not be changed by payment work.
- No production deployment, DNS change, OAuth change, live payment collection, bank-account publication, or gateway activation is authorised by this pack.
- Never commit account numbers, account-holder personal data, SWIFT details, routing numbers, bank statements, credentials, or customer payment evidence to a public repository.

## Current bank profile
Eastern Bank PLC / proprietor account supplied by the owner is treated as a **provisional, owner-controlled draft profile only**. The exact account data is intentionally not copied into this repository. Account-holder name, account number, branch, routing number and SWIFT/BIC must be entered only into the eventual private server-side configuration after owner verification. Do not display this profile publicly until the bank confirms that the account may receive the intended business subscription proceeds and the owner approves publication.

## Future account replacement
The implementation must support a versioned bank profile. A future RegTech Nexus AI business account can replace:
- beneficiary/account name
- account number
- bank and branch
- routing number
- SWIFT/BIC
- supported settlement currencies and transfer instructions

Changing a bank profile must not change product IDs, customer IDs, payment references already issued, payment history, subscriptions, or audit records. Retain a profile version on every payment request so historical payments remain explainable.

## Release gates
1. Product-specific payment workflows and ledgers implemented and tested in each product's own repository/runtime.
2. Secure admin-only bank profile configuration; no sensitive bank data in static HTML, Git history, browser bundles, analytics, logs, or public APIs.
3. Local and international routes independently approved by Eastern Bank PLC / its AD branch, and any payment provider.
4. Manual bank reconciliation and duplicate-reference controls tested.
5. Independent security and regression review.
6. Owner's final review and explicit publication approval.

See:
- [Reference and workflow standard](./REFERENCE_AND_WORKFLOW.md)
- [Private configuration template](./bank-profile.template.json)
- [Release checklist](./RELEASE_CHECKLIST.md)
