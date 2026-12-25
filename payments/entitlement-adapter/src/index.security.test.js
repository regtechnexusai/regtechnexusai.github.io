import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "./index.js";

const SECRET = "staging-test-secret-only";
const ENDPOINT = "https://adapter.test/internal/entitlements/check";

async function signedRequest(payload, { timestamp = String(Math.floor(Date.now() / 1000)), secret = SECRET, body } = {}) {
  const rawBody = body ?? JSON.stringify(payload);
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = [...new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(timestamp + "." + rawBody)
  ))].map(value => value.toString(16).padStart(2, "0")).join("");
  return new Request(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", "x-rtn-timestamp": timestamp, "x-rtn-signature": signature },
    body: rawBody
  });
}

function fakeDb(row = null) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      calls.push({ sql });
      return {
        bind(...values) {
          calls[calls.length - 1].values = values;
          return this;
        },
        async first() { return row; }
      };
    }
  };
}

test("rejects public and unknown routes", async () => {
  const response = await handleRequest(new Request("https://adapter.test/"), {});
  assert.equal(response.status, 404);
});

test("fails closed when adapter secret or D1 binding is absent", async () => {
  const request = new Request(ENDPOINT, { method: "POST", body: "{}" });
  assert.equal((await handleRequest(request, {})).status, 503);
  assert.equal((await handleRequest(request, { DB: {} })).status, 503);
  assert.equal((await handleRequest(request, { ENTITLEMENT_ADAPTER_SECRET: SECRET })).status, 503);
});

test("rejects unsigned and tampered requests", async () => {
  const payload = { google_sub: "google-sub-123", product_key: "icms_pro" };
  const unsigned = new Request(ENDPOINT, { method: "POST", body: JSON.stringify(payload) });
  assert.equal((await handleRequest(unsigned, { DB: fakeDb(), ENTITLEMENT_ADAPTER_SECRET: SECRET })).status, 401);

  const signed = await signedRequest(payload);
  const tampered = new Request(ENDPOINT, {
    method: "POST",
    headers: signed.headers,
    body: JSON.stringify({ ...payload, product_key: "mdceo_pro" })
  });
  assert.equal((await handleRequest(tampered, { DB: fakeDb(), ENTITLEMENT_ADAPTER_SECRET: SECRET })).status, 401);
});

test("rejects malformed, stale and future timestamps", async () => {
  const payload = { google_sub: "google-sub-123", product_key: "icms_pro" };
  const old = await signedRequest(payload, { timestamp: String(Math.floor(Date.now() / 1000) - 61) });
  const future = await signedRequest(payload, { timestamp: String(Math.floor(Date.now() / 1000) + 61) });
  const malformed = await signedRequest(payload, { timestamp: "not-a-timestamp" });
  const env = { DB: fakeDb(), ENTITLEMENT_ADAPTER_SECRET: SECRET };
  assert.equal((await handleRequest(old, env)).status, 401);
  assert.equal((await handleRequest(future, env)).status, 401);
  assert.equal((await handleRequest(malformed, env)).status, 401);
});

test("rejects an oversized request before parsing", async () => {
  const request = new Request(ENDPOINT, { method: "POST", body: "x".repeat(4097) });
  const response = await handleRequest(request, { DB: fakeDb(), ENTITLEMENT_ADAPTER_SECRET: SECRET });
  assert.equal(response.status, 413);
});

test("rejects malformed JSON and invalid Google subject/product after valid signature", async () => {
  const env = { DB: fakeDb(), ENTITLEMENT_ADAPTER_SECRET: SECRET };
  const malformedJson = await signedRequest(null, { body: "{" });
  assert.equal((await handleRequest(malformedJson, env)).status, 400);

  const invalidEmail = await signedRequest({ google_sub: "", product_key: "icms_pro" });
  assert.equal((await handleRequest(invalidEmail, env)).status, 400);

  const whitespaceSubject = await signedRequest({ google_sub: "google sub", product_key: "icms_pro" });
  assert.equal((await handleRequest(whitespaceSubject, env)).status, 400);

  const invalidProduct = await signedRequest({ google_sub: "google-sub-123", product_key: "finance_pro" });
  assert.equal((await handleRequest(invalidProduct, env)).status, 400);
});

test("returns inactive when no eligible subscription row exists", async () => {
  const db = fakeDb(null);
  const request = await signedRequest({ google_sub: "google-sub-123", product_key: "icms_pro" });
  const response = await handleRequest(request, { DB: db, ENTITLEMENT_ADAPTER_SECRET: SECRET });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    active: false,
    product_key: "icms_pro",
    reason: "no_current_verified_provisioned_subscription"
  });
  assert.deepEqual(db.calls[0].values, ["google-sub-123", "icms_pro"]);
  const sql = db.calls[0].sql;
  assert.ok(sql.includes("customer_google_identity_links"));
  assert.ok(sql.includes("identity_link.google_sub = ?"));
  assert.match(sql, /product_key = \?/);
  assert.match(sql, /payment_status = 'verified'/);
  assert.match(sql, /activation_status = 'provisioned'/);
  assert.match(sql, /date\(s\.subscription_start\) <= date\('now'\)/);
  assert.match(sql, /date\(s\.subscription_end\) >= date\('now'\)/);
});

test("returns only minimal active entitlement fields for a matching product", async () => {
  const db = fakeDb({ plan_tier: "pro", subscription_end: "2027-06-17" });
  const request = await signedRequest({ google_sub: "google-sub-123", product_key: "mdceo_pro" });
  const response = await handleRequest(request, { DB: db, ENTITLEMENT_ADAPTER_SECRET: SECRET });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    active: true, product_key: "mdceo_pro", plan_tier: "pro", valid_until: "2027-06-17"
  });
  assert.deepEqual(db.calls[0].values, ["google-sub-123", "mdceo_pro"]);
});

test("does not query the database for an unapproved product", async () => {
  const db = fakeDb();
  const request = await signedRequest({ google_sub: "google-sub-123", product_key: "finance_pro" });
  assert.equal((await handleRequest(request, { DB: db, ENTITLEMENT_ADAPTER_SECRET: SECRET })).status, 400);
  assert.equal(db.calls.length, 0);
});


test("fails closed when the staging ledger lacks the identity column or D1 query fails", async () => {
  const db = {
    prepare() {
      return {
        bind() { return this; },
        async first() { throw new Error("no such column: google_sub"); }
      };
    }
  };
  const request = await signedRequest({ google_sub: "google-sub-123", product_key: "icms_pro" });
  const response = await handleRequest(request, { DB: db, ENTITLEMENT_ADAPTER_SECRET: SECRET });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "Entitlement lookup unavailable; access is not granted."
  });
});

test("rejects non-object JSON bodies", async () => {
  const request = await signedRequest(null, { body: "null" });
  const response = await handleRequest(request, { DB: fakeDb(), ENTITLEMENT_ADAPTER_SECRET: SECRET });
  assert.equal(response.status, 400);
});
