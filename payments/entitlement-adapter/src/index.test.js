import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "./index.js";

const SECRET = "staging-test-secret-only";

async function signedRequest(bodyValue, options = {}) {
  const body = typeof bodyValue === "string" ? bodyValue : JSON.stringify(bodyValue);
  const timestamp = options.timestamp ?? String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(SECRET),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = [...new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(timestamp + "." + body)
  ))].map(value => value.toString(16).padStart(2, "0")).join("");
  return new Request("https://adapter.test/internal/entitlements/check", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-rtn-timestamp": timestamp,
      "x-rtn-signature": options.signature ?? signature
    },
    body
  });
}

function fakeDb(row, onQuery = () => {}) {
  return {
    prepare(sql) {
      onQuery(sql);
      return {
        bind(googleSub, product) {
          assert.equal(googleSub, "google-sub-123");
          assert.equal(product, "icms_pro");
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
  const request = await signedRequest({ google_sub: "google-sub-123", product_key: "icms_pro" });
  const noSecret = await handleRequest(request, { DB: {} });
  assert.equal(noSecret.status, 503);
  const noDb = await handleRequest(await signedRequest({ google_sub: "google-sub-123", product_key: "icms_pro" }), {
    ENTITLEMENT_ADAPTER_SECRET: SECRET
  });
  assert.equal(noDb.status, 503);
});

test("rejects unsigned entitlement lookup", async () => {
  const response = await handleRequest(new Request("https://adapter.test/internal/entitlements/check", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ google_sub: "google-sub-123", product_key: "icms_pro" })
  }), { DB: {}, ENTITLEMENT_ADAPTER_SECRET: SECRET });
  assert.equal(response.status, 401);
});

test("rejects stale signed requests before querying D1", async () => {
  let queried = false;
  const stale = String(Math.floor(Date.now() / 1000) - 120);
  const response = await handleRequest(
    await signedRequest({ google_sub: "google-sub-123", product_key: "icms_pro" }, { timestamp: stale }),
    { DB: fakeDb(null, () => { queried = true; }), ENTITLEMENT_ADAPTER_SECRET: SECRET }
  );
  assert.equal(response.status, 401);
  assert.equal(queried, false);
});

test("rejects a tampered request body/signature before querying D1", async () => {
  let queried = false;
  const original = await signedRequest({ google_sub: "google-sub-123", product_key: "icms_pro" });
  const tampered = new Request(original.url, {
    method: "POST",
    headers: original.headers,
    body: JSON.stringify({ google_sub: "attacker-google-sub", product_key: "icms_pro" })
  });
  const response = await handleRequest(tampered, {
    DB: fakeDb(null, () => { queried = true; }),
    ENTITLEMENT_ADAPTER_SECRET: SECRET
  });
  assert.equal(response.status, 401);
  assert.equal(queried, false);
});

test("rejects invalid product key after signature validation", async () => {
  let queried = false;
  const response = await handleRequest(
    await signedRequest({ google_sub: "google-sub-123", product_key: "finance_pro" }),
    { DB: fakeDb(null, () => { queried = true; }), ENTITLEMENT_ADAPTER_SECRET: SECRET }
  );
  assert.equal(response.status, 400);
  assert.equal(queried, false);
});

test("rejects missing Google subject after signature validation", async () => {
  let queried = false;
  const response = await handleRequest(
    await signedRequest({ google_sub: "", product_key: "icms_pro" }),
    { DB: fakeDb(null, () => { queried = true; }), ENTITLEMENT_ADAPTER_SECRET: SECRET }
  );
  assert.equal(response.status, 400);
  assert.equal(queried, false);
});

test("returns inactive when no qualifying subscription row exists", async () => {
  let sqlSeen = "";
  const response = await handleRequest(
    await signedRequest({ google_sub: "google-sub-123", product_key: "icms_pro" }),
    {
      DB: fakeDb(null, sql => { sqlSeen = sql; }),
      ENTITLEMENT_ADAPTER_SECRET: SECRET
    }
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    active: false,
    product_key: "icms_pro",
    reason: "no_current_verified_provisioned_subscription"
  });
  assert.ok(sqlSeen.includes("customer_google_identity_links"));
  assert.ok(sqlSeen.includes("identity_link.google_sub = ?"));
  assert.match(sqlSeen, /product_key = \?/);
  assert.match(sqlSeen, /payment_status = 'verified'/);
  assert.match(sqlSeen, /activation_status = 'provisioned'/);
  assert.match(sqlSeen, /date\(s\.subscription_start\) <= date\('now'\)/);
  assert.match(sqlSeen, /date\(s\.subscription_end\) >= date\('now'\)/);
});

test("returns only a current verified and provisioned product-matched subscription", async () => {
  const response = await handleRequest(
    await signedRequest({ google_sub: "google-sub-123", product_key: "icms_pro" }),
    {
      DB: fakeDb({ plan_tier: "pro", subscription_end: "2027-06-17" }),
      ENTITLEMENT_ADAPTER_SECRET: SECRET
    }
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    active: true,
    product_key: "icms_pro",
    plan_tier: "pro",
    valid_until: "2027-06-17"
  });
});

test("rejects non-POST requests to the internal endpoint", async () => {
  const response = await handleRequest(
    new Request("https://adapter.test/internal/entitlements/check", { method: "GET" }),
    { DB: {}, ENTITLEMENT_ADAPTER_SECRET: SECRET }
  );
  assert.equal(response.status, 404);
});
