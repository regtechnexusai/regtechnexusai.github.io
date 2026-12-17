import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest, redirect } from "./index.js";


test("redirect preserves every Set-Cookie header when given a Headers object", () => {
  const headers = new Headers();
  headers.append("set-cookie", "__Host-rtn_oauth_state=; Path=/; Secure; Max-Age=0");
  headers.append("set-cookie", "__Host-rtn_customer=session-value; Path=/; Secure; HttpOnly; SameSite=Lax");
  headers.append("set-cookie", "__Host-rtn_customer_csrf=csrf-value; Path=/; Secure; SameSite=Lax");

  const response = redirect("https://customer-auth.example.test/", headers);
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "https://customer-auth.example.test/");
  const cookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie") || ""];
  assert.equal(cookies.length, 3);
  assert.ok(cookies.some(value => value.startsWith("__Host-rtn_oauth_state=")));
  assert.ok(cookies.some(value => value.startsWith("__Host-rtn_customer=")));
  assert.ok(cookies.some(value => value.startsWith("__Host-rtn_customer_csrf=")));
});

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

test("OAuth callback rejects state not bound to the initiating browser cookie", async () => {
  let databaseTouched = false;
  const db = {
    prepare() {
      databaseTouched = true;
      throw new Error("Database must not be queried for an unbound state");
    }
  };
  const env = {
    DB: db,
    GOOGLE_CLIENT_ID: "test-client-id",
    GOOGLE_CLIENT_SECRET: "test-client-secret",
    CUSTOMER_AUTH_ORIGIN: "https://customer-auth.example.test",
    CUSTOMER_AUTH_CALLBACK_URL: "https://customer-auth.example.test/auth/callback"
  };
  const response = await handleRequest(
    new Request("https://customer-auth.example.test/auth/callback?code=fake-code&state=attacker-state"),
    env
  );
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: "Google sign-in state validation failed. Please restart sign-in."
  });
  assert.match(response.headers.get("set-cookie"), /__Host-rtn_oauth_state=.*Max-Age=0/);
  assert.equal(databaseTouched, false);
});
