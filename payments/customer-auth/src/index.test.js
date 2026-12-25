import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest, redirect, signEntitlementRequest } from "./index.js";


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
    CUSTOMER_AUTH_CALLBACK_URL: "https://customer-auth.example.test/auth/callback",
    CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com"
  };
  const response = await handleRequest(
    new Request("https://customer-auth.example.test/auth/callback?code=fake-code&state=attacker-state"),
    env
  );
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: "Google sign-in state validation failed. Please restart sign-in."
  });
  const cookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie() : [response.headers.get("set-cookie") || ""];
  assert.ok(cookies.some(value => /__Host-rtn_oauth_state=.*Max-Age=0/.test(value)));
  assert.ok(cookies.some(value => /__Host-rtn_customer_test=.*Max-Age=0/.test(value)));
  assert.equal(databaseTouched, false);
});

test("authenticated entitlement lookup calls the internal adapter with session identity and signed request", async () => {
  const token = "session-token-for-test";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
  const now = new Date();
  const row = {
    session_id: "session-1",
    customer_id: "customer-1",
    csrf_hash: "unused",
    expires_at: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    last_seen_at: now.toISOString(),
    google_sub: "google-sub-verified-123",
    email: "verified.customer@example.com",
    display_name: "Verified Customer"
  };
  const db = {
    prepare(sql) {
      return {
        bind(value) { this.value = value; return this; },
        async first() { assert.equal(this.value, tokenHash); return row; },
        async run() { return { success: true }; }
      };
    }
  };
  let captured;
  const adapter = {
    async fetch(request) {
      captured = request;
      return new Response(JSON.stringify({
        active: true, product_key: "icms_pro", plan_tier: "pro", valid_until: "2027-06-17"
      }), { status: 200, headers: { "content-type": "application/json" } });
    }
  };
  const secret = "test-adapter-secret";
  const response = await handleRequest(
    new Request("https://customer-auth.example.test/api/entitlements?product_key=icms_pro", {
      headers: { cookie: "__Host-rtn_customer=" + token }
    }),
    { DB: db, ENTITLEMENT_ADAPTER: adapter, ENTITLEMENT_ADAPTER_SECRET: secret }
  );
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    active: true, product_key: "icms_pro", plan_tier: "pro", valid_until: "2027-06-17"
  });
  assert.equal(captured.method, "POST");
  const body = await captured.text();
  assert.deepEqual(JSON.parse(body), { google_sub: "google-sub-verified-123", product_key: "icms_pro" });
  const timestamp = captured.headers.get("x-rtn-timestamp");
  assert.equal(captured.headers.get("x-rtn-signature"), await signEntitlementRequest(secret, timestamp, body));
});

test("authenticated entitlement lookup fails closed when adapter binding is absent", async () => {
  const token = "session-token-for-test";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
  const now = new Date();
  const row = {
    session_id: "session-1", customer_id: "customer-1", csrf_hash: "unused",
    expires_at: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    last_seen_at: now.toISOString(), google_sub: "google-sub-verified-123", email: "verified.customer@example.com", display_name: null
  };
  const db = { prepare() { return { bind() { return this; }, async first() { return row; }, async run() { return {}; } }; } };
  const response = await handleRequest(
    new Request("https://customer-auth.example.test/api/entitlements?product_key=mdceo_pro", {
      headers: { cookie: "__Host-rtn_customer=" + token }
    }),
    { DB: db, ENTITLEMENT_ADAPTER_SECRET: "test-secret" }
  );
  assert.equal(response.status, 503);
});


test("CORS preflight permits only the configured frontend and approved headers", async () => {
  const env = { CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com" };
  const allowed = await handleRequest(new Request("https://customer-auth.example.test/api/me", {
    method: "OPTIONS",
    headers: { Origin: "https://regtechnexusai.com", "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type,x-csrf-token" }
  }), env);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://regtechnexusai.com");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
  const denied = await handleRequest(new Request("https://customer-auth.example.test/api/me", {
    method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "GET" }
  }), env);
  assert.equal(denied.status, 403);
});

test("API responses return credentialed CORS only to the exact configured frontend", async () => {
  const db = { prepare() { return { bind() { return this; }, async first() { return null; } }; } };
  const env = { DB: db, CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com" };
  const allowed = await handleRequest(new Request("https://customer-auth.example.test/api/me", {
    headers: { Origin: "https://regtechnexusai.com" }
  }), env);
  assert.equal(allowed.status, 401);
  assert.equal(allowed.headers.get("access-control-allow-origin"), "https://regtechnexusai.com");
  assert.equal(allowed.headers.get("access-control-allow-credentials"), "true");
  const denied = await handleRequest(new Request("https://customer-auth.example.test/api/me", {
    headers: { Origin: "https://evil.example" }
  }), env);
  assert.equal(denied.status, 403);
});

test("login rejects a frontend URL that is not an exact HTTPS origin", async () => {
  const response = await handleRequest(new Request("https://customer-auth.example.test/auth/login"), {
    DB: {}, GOOGLE_CLIENT_ID: "test-client-id", GOOGLE_CLIENT_SECRET: "test-client-secret",
    CUSTOMER_AUTH_ORIGIN: "https://customer-auth.example.test",
    CUSTOMER_AUTH_CALLBACK_URL: "https://customer-auth.example.test/auth/callback",
    CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com/path"
  });
  assert.equal(response.status, 503);
});


test("isolated login test page is served only when the staging flag is enabled", async () => {
  const enabled = await handleRequest(new Request("https://customer-auth.example.test/login-test"), {
    CUSTOMER_AUTH_TEST_PAGE_ENABLED: "true"
  });
  assert.equal(enabled.status, 200);
  assert.match(enabled.headers.get("content-type"), /text\/html/);
  const page = await enabled.text();
  assert.match(page, /Continue with Google/);
  assert.match(page, /\/auth\/test-login/);
  assert.match(page, /login-test\.js/);
  assert.match(page, /noindex,nofollow/);
  const disabled = await handleRequest(new Request("https://customer-auth.example.test/login-test"), {});
  assert.equal(disabled.status, 404);
});

test("isolated test page script is served with same-origin session calls", async () => {
  const response = await handleRequest(new Request("https://customer-auth.example.test/login-test.js"), {
    CUSTOMER_AUTH_TEST_PAGE_ENABLED: "true"
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /javascript/);
  const script = await response.text();
  assert.match(script, /fetch\("\/api\/me"/);
  assert.match(script, /fetch\("\/auth\/logout"/);
  assert.match(script, /X-CSRF-Token/);
});

test("test login uses the configured Google callback and sets a test-flow cookie", async () => {
  const origin = "https://customer-auth.example.test";
  const db = { prepare() { return { bind() { return this; }, async run() { return { success: true }; } }; } };
  const env = {
    DB: db,
    GOOGLE_CLIENT_ID: "staging-client-id",
    GOOGLE_CLIENT_SECRET: "test-only-secret",
    CUSTOMER_AUTH_ORIGIN: origin,
    CUSTOMER_AUTH_CALLBACK_URL: origin + "/auth/callback",
    CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com",
    CUSTOMER_AUTH_TEST_PAGE_ENABLED: "true"
  };
  const response = await handleRequest(new Request(origin + "/auth/test-login"), env);
  assert.equal(response.status, 302);
  const google = new URL(response.headers.get("location"));
  assert.equal(google.origin, "https://accounts.google.com");
  assert.equal(google.pathname, "/o/oauth2/v2/auth");
  assert.equal(google.searchParams.get("client_id"), "staging-client-id");
  assert.equal(google.searchParams.get("redirect_uri"), origin + "/auth/callback");
  assert.equal(google.searchParams.get("code_challenge_method"), "S256");
  const cookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie() : [response.headers.get("set-cookie") || ""];
  assert.ok(cookies.some(value => value.startsWith("__Host-rtn_oauth_state=")));
  assert.ok(cookies.some(value => value.startsWith("__Host-rtn_customer_test=1")));
  assert.ok(cookies.every(value => /Secure/.test(value) && /SameSite=Lax/.test(value)));
});
