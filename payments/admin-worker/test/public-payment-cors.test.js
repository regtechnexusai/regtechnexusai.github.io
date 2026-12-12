import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const ORIGIN = "https://regtechnexusai.com";
const ENDPOINT = "https://subscription-admin-staging.regtechnexusai.com/public/payment-requests";

function request(method, body) {
  return new Request(ENDPOINT, {
    method,
    headers: {
      Origin: ORIGIN,
      ...(body ? { "content-type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
}

test("answers allowed CORS preflight before requiring the D1 binding", async () => {
  const response = await worker.fetch(request("OPTIONS"), {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("access-control-allow-origin"), ORIGIN);
  assert.equal(response.headers.get("access-control-allow-methods"), "POST, OPTIONS");
  assert.equal(response.headers.get("access-control-allow-headers"), "Content-Type");
  assert.equal(response.headers.get("vary"), "Origin");
});

test("rejects a preflight from an unapproved origin", async () => {
  const response = await worker.fetch(new Request(ENDPOINT, {
    method: "OPTIONS",
    headers: { Origin: "https://example.invalid" }
  }), {});
  assert.equal(response.status, 403);
  assert.equal(response.headers.get("access-control-allow-origin"), null);
});

test("returns a CORS-readable service-unavailable response when D1 is missing", async () => {
  const response = await worker.fetch(request("POST", {}), {});
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("access-control-allow-origin"), ORIGIN);
  assert.match((await response.json()).error, /temporarily unavailable/i);
});

test("returns a CORS-readable service-unavailable response when D1 fails", async () => {
  const db = {
    prepare() {
      return { bind() { return this; } };
    },
    async batch() {
      throw new Error("simulated D1 outage");
    }
  };
  const payload = {
    customer_name: "Test Customer",
    customer_email: "test@example.com",
    product_key: "icms_pro",
    plan_tier: "pro",
    term_months: 6,
    deposit_date: "2026-12-05",
    bank_transaction_reference: "TEST-ONLY-REFERENCE"
  };
  const response = await worker.fetch(request("POST", payload), { DB: db });
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("access-control-allow-origin"), ORIGIN);
  assert.match((await response.json()).error, /temporarily unavailable/i);
});

test("returns 405 for unsupported methods on the public payment endpoint", async () => {
  const response = await worker.fetch(request("GET"), {});
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("access-control-allow-origin"), ORIGIN);
});
