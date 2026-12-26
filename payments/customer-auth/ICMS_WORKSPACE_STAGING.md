# ICMS Pro Workspace — Staging Implementation

Status: source and migration prepared; staging D1 resource/binding and deployment are still pending.

## Scope

- Dedicated D1 database: `regtech-icms-pro-workspace-staging`.
- Bound to the existing Customer Auth Worker as `ICMS_WORKSPACE_DB`.
- Customer Auth D1 remains limited to identities, sessions and authentication audit.
- Subscription Admin D1 and the existing `managed_subscriptions` ledger remain unchanged and read-only through the entitlement adapter.
- Workspace records are scoped to the authenticated `customer_id`; no browser-supplied customer identity is accepted.
- This initial release is individual customer-owned storage. It does not provide shared bank/institution tenancy or multi-user roles.

## API

All endpoints are on the existing staging Customer Auth origin:

`https://auth-staging.regtechnexusai.com`

| Method | Path | Behaviour |
|---|---|---|
| GET | `/api/icms/workspace/obligations` | Return only the authenticated customer's records |
| PUT | `/api/icms/workspace/obligations/{record_id}` | Create/update one customer-owned record |
| DELETE | `/api/icms/workspace/obligations/{record_id}` | Delete one customer-owned record |

Every request requires a valid Customer Auth session and a current `icms_pro` entitlement. Write requests additionally require the session-bound CSRF cookie/token and exact configured frontend Origin. Entitlement is rechecked on every API operation. Missing workspace D1, inactive subscription, invalid session, adapter errors, malformed payloads and storage failures deny access.

The API derives `customer_id` and email from the server-side session. SQL queries are always scoped by `customer_id`. Record IDs are only identifiers within a customer's namespace. The server validates allowed status/priority values, ISO dates, request size and field lengths.

## Data model

Migration: [workspace-schema/0001_icms_workspace.sql](workspace-schema/0001_icms_workspace.sql)

- `icms_workspace_obligations`: obligation records keyed by `(customer_id,id)`.
- `icms_workspace_audit`: append-only metadata events for create/update/delete; it does not copy evidence or notes into the audit table.
- No foreign key to Customer Auth D1 is possible or configured; customer IDs are opaque identifiers obtained from the authenticated session.
- No customer transaction data, payment credentials, bank account details or uploaded evidence files are stored by this first release.

## Required staging infrastructure step

The repository integration cannot create Cloudflare D1 resources or discover their IDs. Before deployment:

1. In Cloudflare, create a new D1 database named `regtech-icms-pro-workspace-staging`.
2. Create a separate preview D1 database, e.g. `regtech-icms-pro-workspace-preview`. Do not reuse the staging database for Preview.
3. Add a D1 binding named `ICMS_WORKSPACE_DB` to the Customer Auth staging Worker, pointing only to the new staging database.
4. Add the same binding name to the Preview Worker, pointing only to the new preview database.
5. Add the corresponding D1 binding entries and actual database IDs to the Wrangler configuration, with `migrations_dir = "workspace-schema"`. Keep the existing `DB` bindings and `ENTITLEMENT_ADAPTER` service binding unchanged.
6. Apply this migration separately to the dedicated staging and preview workspace databases. Never run it against Customer Auth D1 or Subscription Admin D1.
7. Confirm the deployed Worker exposes the workspace endpoints and that the workspace binding is present before enabling the front-end integration.

Do not deploy until the local/remote Wrangler configuration diff has been reviewed. Preserve `keep_vars = true`; do not replace dashboard-managed OAuth or HMAC secrets. Do not run migrations against any other database.

## Test and release gates

- Unit tests: unauthenticated, inactive entitlement, active entitlement, customer ownership scoping, CSRF, invalid payload, missing D1 and adapter failure.
- Staging integration: active customer can read/write/delete own records; another customer cannot read/update/delete them; inactive/expired customer is denied; unavailable adapter/database fails closed.
- Verify GET responses are `no-store`; no record data is emitted to logs.
- Verify browser-local data is retained as a recovery backup during initial server migration.
- No production deployment, payment activation, Subscription Admin change or production D1 access is part of this implementation.
