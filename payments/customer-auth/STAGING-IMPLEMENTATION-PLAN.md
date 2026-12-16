# Customer authentication — staging implementation plan

Status: design and release-gate document. No customer authentication service is deployed. No OAuth client credentials, secrets, Cloudflare routes, DNS records, or production resources are changed by this document.

## Objective

Establish a customer-facing Google OpenID Connect sign-in path for RegTech Nexus AI Pro workflows, separate from the existing owner-only Pro Subscription Manager login.

The Google project `regtech-customer-auth` has had its OAuth branding/consent configuration created in Google Cloud. The OAuth Web Client ID has **not** been confirmed as created. The client-creation form must remain unsubmitted until a real staging callback endpoint exists and is tested.

## Existing verified boundary

- `payments/admin-worker` is an owner-only subscription administration service.
- Its current callback is `https://subscription-admin-staging.regtechnexusai.com/auth/callback`.
- That callback authenticates the authorised owner identity only; it must not be reused for customer login.
- The owner service validates Google ID-token signature, issuer, audience, expiry, nonce and verified email, and additionally matches the configured owner email and stable Google `sub`.
- The owner service stores its own server-side sessions in its own D1 database.
- Existing ICMS and MD/CEO public calculators remain open and their calculation logic must not be modified by authentication work.
- Existing Pro review guidance is explanatory; it is not a technical entitlement gate.
- The current subscription manager records manual payment verification and provisioning acknowledgement. It does not itself enforce customer access to the public calculators.

## Required separation

1. Keep owner authentication and owner sessions exclusively in `payments/admin-worker`.
2. Implement customer authentication as a distinct staging service with its own callback, client configuration, state/nonce/PKCE handling, session store, cookie namespace and audit events.
3. Do not accept a browser-supplied email, product key, plan, amount or local-storage flag as proof of identity or entitlement.
4. After customer authentication, resolve identity from verified OIDC claims and map it to a server-side customer record.
5. Enforce product entitlements server-side, separately for `icms_pro` and `mdceo_pro`. A verified Google login alone must not grant paid access.
6. Require payment independently verified and entitlement approved/provisioned, with product match and current validity dates. Deny pending, rejected, reversed, suspended and expired records.
7. Preserve the public/free calculator experience and all existing formulas, weights, scoring, inputs, URLs and SEO.
8. Keep product data and payment ledgers isolated as required by each product's approved architecture. Do not merge Finance Operations Toolkit, ICMS, MD/CEO KPI or RegIntel-AI records.

## Staging callback decision

Do not register an OAuth redirect URI yet.

The callback must be the exact HTTPS URL served by the deployed customer-auth staging Worker. The hostname, Worker route and callback handler must first be selected, implemented, deployed to isolated staging, and verified. Do not guess a hostname or reuse the owner-admin callback.

Once the staging endpoint exists, register only:
- the exact staging origin as an authorised JavaScript origin, if the browser client actually requires it;
- the exact HTTPS callback route as an authorised redirect URI.

Do not add production origins or production callbacks to the staging OAuth client.

## Implementation sequence

### Gate 1 — service and data design
- Confirm a dedicated customer-auth staging Worker and isolated D1 database.
- Define customer identity, product membership, session, OIDC state and security audit schemas.
- Define the minimal interface between the customer-auth service and product entitlement services.
- Specify account linking, duplicate email handling, verified-email policy, logout, session expiry and recovery.
- Define retention, privacy notice, support contact and incident handling.

### Gate 2 — implementation
- Implement Authorization Code flow with PKCE, cryptographically random state and nonce, one-time state consumption, strict redirect validation, JWKS signature validation, issuer/audience/expiry/nonce checks and verified email.
- Store only hashed opaque session tokens; use Secure, HttpOnly, SameSite cookies and CSRF protection for state-changing requests.
- Apply rate limits, strict CORS, no-store responses, security headers, redacted logs and bounded request bodies.
- Keep all OAuth client secrets in encrypted Cloudflare Worker secrets; never commit secrets or place them in browser code.
- Do not request Google API scopes beyond `openid email` unless a separately approved feature requires them.

### Gate 3 — staging verification
- Create the OAuth Web Client only after the callback endpoint is live and verified.
- Add only approved staging test users while the app remains in Testing mode.
- Test successful login, wrong account, unverified email, invalid signature, wrong audience, expired token, nonce mismatch, state replay, PKCE failure, callback mismatch, logout, CSRF, session expiry and cookie attributes.
- Test that login alone grants no Pro entitlement.
- Test cross-product isolation, pending/unverified payment denial, expiry, reversal, suspension and revoked access.
- Use synthetic records only; do not upload customer or bank evidence.

### Gate 4 — product integration
- Add an entitlement check only at the Pro feature boundary.
- Preserve the existing public calculator and calculation engine unchanged.
- Verify ICMS access cannot grant MD/CEO access and vice versa.
- Compare calculator regression vectors before and after integration.
- Keep any customer-facing staging CTA clearly labelled as staging until approved.

### Gate 5 — release approval
- Complete security review, regression checks and staging browser tests.
- Confirm exact production callback and origin separately.
- Obtain explicit approval before production OAuth client creation, Cloudflare production secrets/routes, DNS changes, Worker deployment or production database changes.
- Production release and public customer onboarding are separate decisions.

## Immediate operator instruction

On the currently open Google Cloud “Create OAuth client ID” screen:
- retain the client name for later;
- leave authorised JavaScript origins empty;
- leave authorised redirect URIs empty;
- do not click Create.

The form can be completed after the customer-auth staging callback has been implemented and verified.
