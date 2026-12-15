import test from "node:test";
import assert from "node:assert/strict";
import { filterActiveEntitlements, handleCustomerRequest, normalizeEmail, readCustomerEntitlements } from "../src/customer-entitlements.js";

test("email normalization is deterministic", () => {
  assert.equal(normalizeEmail("  CUSTOMER@Example.COM "), "customer@example.com");
  assert.equal(normalizeEmail(null), "");
});

test("only active, valid product entitlements are returned", () => {
  const rows = [
    { product_key: "icms_pro", plan_tier: "pro", starts_at: "2026-12-01", expires_at: "2027-05-31", source: "verified_payment" },
    { product_key: "mdceo_pro", plan_tier: "enterprise", starts_at: "2026-12-15", expires_at: "2027-12-14", source: "manual_approval" },
    { product_key: "icms_pro", plan_tier: "enterprise", starts_at: "2026-11-01", expires_at: "2026-12-13", source: "manual_approval" },
    { product_key: "unknown", plan_tier: "pro", starts_at: "2026-01-01", expires_at: "2027-01-01", source: "manual_approval" },
    { product_key: "mdceo_pro", plan_tier: "invalid", starts_at: "2026-01-01", expires_at: "2027-01-01", source: "manual_approval" },
    { product_key: "icms_pro", plan_tier: "pro", starts_at: "not-a-date", expires_at: "2027-01-01", source: "manual_approval" }
  ];
  assert.deepEqual(filterActiveEntitlements(rows, "2026-12-14"), [rows[0]]);
});

test("latest valid expiry is selected when overlapping entitlements exist", () => {
  const rows = [
    { product_key: "icms_pro", plan_tier: "pro", starts_at: "2026-01-01", expires_at: "2027-01-01", source: "verified_payment" },
    { product_key: "icms_pro", plan_tier: "enterprise", starts_at: "2026-12-01", expires_at: "2027-12-01", source: "manual_approval" }
  ];
  const result = filterActiveEntitlements(rows, "2026-12-14");
  assert.equal(result.length, 1);
  assert.equal(result[0].expires_at, "2027-12-01");
  assert.equal(result[0].plan_tier, "enterprise");
});

test("entitlement query scopes both sources to the verified customer email", async () => {
  let sql = "", bound = [];
  const db = { prepare(query) { sql = query; return { bind(...values) { bound = values; return { async all() { return { results: [] }; } }; } }; } };
  await readCustomerEntitlements(db, " USER@EXAMPLE.COM ", "2026-12-14");
  assert.match(sql, /payment_status='verified'/);
  assert.match(sql, /activation_status='provisioned'/);
  assert.match(sql, /status='approved'/);
  assert.deepEqual(bound, ["user@example.com", "user@example.com"]);
});

test("start and expiry dates are inclusive", () => {
  const row = { product_key: "mdceo_pro", plan_tier: "pro", starts_at: "2026-12-14", expires_at: "2026-12-14", source: "manual_approval" };
  assert.equal(filterActiveEntitlements([row], "2026-12-14").length, 1);
  assert.equal(filterActiveEntitlements([row], "2026-12-15").length, 0);
});

test("entitlement endpoint denies unauthenticated requests", async () => {
  const response = await handleCustomerRequest(
    new Request("https://staging.example.workers.dev/api/customer/entitlements"),
    {}
  );
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, "Customer authentication required.");
});

test("customer entitlement endpoint is read-only", async () => {
  const response = await handleCustomerRequest(
    new Request("https://staging.example.workers.dev/api/customer/entitlements", { method: "POST" }),
    {}
  );
  assert.equal(response.status, 405);
});


test("customer workspace portal redirects unauthenticated visitors to Google sign-in", async () => {
  const response = await handleCustomerRequest(
    new Request("https://staging.example.workers.dev/customer/workspace"),
    { DB: {} }
  );
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "/customer/auth/login");
});

test("workspace API rejects unauthenticated callers", async () => {
  const response = await handleCustomerRequest(
    new Request("https://staging.example.workers.dev/api/pro-workspaces", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ product_key: "icms_pro", name: "Not allowed" })
    }),
    { DB: {} }
  );
  assert.equal(response.status, 401);
});


test("authenticated workspace serves extensionless asset path to avoid Cloudflare HTML redirect loop", async () => {
  let assetPath = "";
  const now = new Date().toISOString();
  const db = {
    prepare(query) {
      return {
        bind() {
          return {
            async first() {
              if (query.includes("SELECT * FROM customer_sessions")) {
                return {
                  id: "session-1", customer_email: "rezwana208@gmail.com",
                  expires_at: new Date(Date.now() + 60_000).toISOString(),
                  last_seen_at: now, revoked_at: null, csrf_hash: "unused"
                };
              }
              return null;
            },
            async run() { return { success: true }; }
          };
        }
      };
    }
  };
  const response = await handleCustomerRequest(
    new Request("https://staging.example.workers.dev/customer-workspace", {
      headers: { Cookie: "__Host-rtn_customer=test-token" }
    }),
    {
      DB: db,
      ASSETS: {
        async fetch(request) {
          assetPath = new URL(request.url).pathname;
          return new Response("<h1>Workspace</h1>", {
            status: 200, headers: { "content-type": "text/html; charset=utf-8" }
          });
        }
      }
    }
  );
  assert.equal(response.status, 200);
  assert.equal(assetPath, "/customer-workspace");
  assert.match(await response.text(), /Workspace/);
});
