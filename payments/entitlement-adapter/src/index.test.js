import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "./index.js";

test("rejects public/unknown routes", async () => {
  const response = await handleRequest(new Request("https://adapter.test/"), {});
  assert.equal(response.status, 404);
});

test("fails closed when adapter secret or D1 binding is absent", async () => {
  const response = await handleRequest(new Request("https://adapter.test/internal/entitlements/check", { method: "POST" }), {});
  assert.equal(response.status, 503);
});

test("rejects unsigned entitlement lookup", async () => {
  const response = await handleRequest(new Request("https://adapter.test/internal/entitlements/check", {
    method: "POST",
    body: JSON.stringify({ email: "customer@example.com", product_key: "icms_pro" })
  }), { DB: {} , ENTITLEMENT_ADAPTER_SECRET: "test-secret" });
  assert.equal(response.status, 401);
});

test("rejects invalid product key after signed request", async () => {
  const secret = "test-secret";
  const body = JSON.stringify({ email: "customer@example.com", product_key: "finance_pro" });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = [...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(timestamp + "." + body)))]
    .map(value => value.toString(16).padStart(2, "0")).join("");
  const response = await handleRequest(new Request("https://adapter.test/internal/entitlements/check", {
    method: "POST",
    headers: { "x-rtn-timestamp": timestamp, "x-rtn-signature": signature },
    body
  }), { DB: {}, ENTITLEMENT_ADAPTER_SECRET: secret });
  assert.equal(response.status, 400);
});
