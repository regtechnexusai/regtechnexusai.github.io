import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "./index.js";

test("health endpoint identifies staging mode without exposing configuration", async () => {
  const response = await handleRequest(new Request("https://customer-auth.example.test/health"), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "customer-auth",
    mode: "staging-only",
    entitlement_enforcement: "not_configured"
  });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("unknown route is not served when the database binding is absent", async () => {
  const response = await handleRequest(new Request("https://customer-auth.example.test/unknown"), {});
  assert.equal(response.status, 503);
});

test("unauthenticated identity request is denied", async () => {
  const db = {
    prepare() {
      return {
        bind() { return this; },
        async first() { return null; }
      };
    }
  };
  const response = await handleRequest(new Request("https://customer-auth.example.test/api/me"), { DB: db });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { authenticated: false });
});

test("unauthenticated entitlement request is denied before product lookup", async () => {
  const db = {
    prepare() {
      return {
        bind() { return this; },
        async first() { return null; }
      };
    }
  };
  const response = await handleRequest(
    new Request("https://customer-auth.example.test/api/entitlements?product_key=icms_pro"),
    { DB: db }
  );
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Authentication required." });
});
