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

  const configured = await handleRequest(new Request("https://customer-auth.example.test/health"), {
    ENTITLEMENT_ADAPTER: { fetch() {} }, ENTITLEMENT_ADAPTER_SECRET: "test-secret"
  });
  assert.deepEqual(await configured.json(), {
    status: "ok", service: "customer-auth", mode: "staging-only", entitlement_enforcement: "configured"
  });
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
  assert.match(response.headers.get("set-cookie"), /__Host-rtn_oauth_state=.*Max-Age=0/);
  assert.equal(databaseTouched, false);
});

test("authenticated CSRF endpoint returns the session-bound token only to the configured frontend", async () => {
  const sessionToken = "csrf-session-token";
  const csrfToken = "csrf-readable-token";
  const hash = async value => {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    return [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join("");
  };
  const sessionHash = await hash(sessionToken);
  const csrfHash = await hash(csrfToken);
  const now = new Date();
  const row = {
    session_id: "session-csrf",
    customer_id: "customer-csrf",
    csrf_hash: csrfHash,
    expires_at: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    last_seen_at: now.toISOString(),
    email: "verified.customer@example.com",
    display_name: "Verified Customer"
  };
  const db = {
    prepare(sql) {
      return {
        bind(value) { this.value = value; return this; },
        async first() { assert.equal(this.value, sessionHash); return row; },
        async run() { return { success: true }; }
      };
    }
  };
  const response = await handleRequest(new Request("https://auth-staging.example.test/api/csrf", {
    headers: {
      cookie: "__Host-rtn_customer=" + sessionToken + "; __Host-rtn_customer_csrf=" + csrfToken,
      Origin: "https://regtechnexusai.com"
    }
  }), { DB: db, CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://regtechnexusai.com");
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");
  assert.deepEqual(await response.json(), { csrf_token: csrfToken });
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
  assert.deepEqual(JSON.parse(body), { email: "verified.customer@example.com", product_key: "icms_pro" });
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
    last_seen_at: now.toISOString(), email: "verified.customer@example.com", display_name: null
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


test("authenticated entitlement lookup fails closed on adapter transport and response failures", async () => {
  const token = "session-token-for-adapter-failure-test";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  const tokenHash = [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
  const now = new Date();
  const row = {
    session_id: "session-adapter-failure",
    customer_id: "customer-adapter-failure",
    csrf_hash: "unused",
    expires_at: new Date(now.getTime() + 60 * 60 * 1000).toISOString(),
    last_seen_at: now.toISOString(),
    email: "verified.customer@example.com",
    display_name: null
  };
  const db = {
    prepare() {
      return {
        bind(value) { this.value = value; return this; },
        async first() { assert.equal(this.value, tokenHash); return row; },
        async run() { return {}; }
      };
    }
  };
  const adapters = [
    { async fetch() { throw new Error("service binding unavailable"); } },
    { async fetch() { return new Response("not-json", { status: 200 }); } },
    { async fetch() { return Response.json({ active: "true", product_key: "icms_pro", plan_tier: "pro", valid_until: "2027-06-17" }); } },
    { async fetch() { return Response.json({ active: true, product_key: "mdceo_pro", plan_tier: "pro", valid_until: "2027-06-17" }); } },
    { async fetch() { return Response.json({ active: true, product_key: "icms_pro", plan_tier: "unknown", valid_until: "2027-06-17" }); } },
    { async fetch() { return Response.json({ active: true, product_key: "icms_pro", plan_tier: "pro", valid_until: "2027-02-31" }); } }
  ];
  for (const adapter of adapters) {
    const response = await handleRequest(
      new Request("https://customer-auth.example.test/api/entitlements?product_key=icms_pro", {
        headers: { cookie: "__Host-rtn_customer=" + token }
      }),
      { DB: db, ENTITLEMENT_ADAPTER: adapter, ENTITLEMENT_ADAPTER_SECRET: "test-adapter-secret" }
    );
    assert.equal(response.status, 503);
    const body = await response.json();
    assert.match(body.error, /access is not granted/);
  }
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


test("login return path is restricted to exact product routes and ignores external redirects", async () => {
  const makeDb = () => ({
    prepare() {
      return { bind() { return this; }, async run() { return { success: true }; } };
    }
  });
  const env = {
    DB: makeDb(),
    GOOGLE_CLIENT_ID: "test-client-id",
    GOOGLE_CLIENT_SECRET: "test-client-secret",
    CUSTOMER_AUTH_ORIGIN: "https://customer-auth.example.test",
    CUSTOMER_AUTH_CALLBACK_URL: "https://customer-auth.example.test/auth/callback",
    CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com"
  };
  const allowed = await handleRequest(new Request(
    "https://customer-auth.example.test/auth/login?return_to=%2Fderivatives%2Fcalculators%2Fcommodity%2F"
  ), env);
  assert.equal(allowed.status, 302);
  assert.match(allowed.headers.get("location"), /^https:\/\/accounts\.google\.com\//);
  const cookies = typeof allowed.headers.getSetCookie === "function"
    ? allowed.headers.getSetCookie() : [allowed.headers.get("set-cookie") || ""];
  assert.ok(cookies.some(value => value.startsWith("__Host-rtn_return_to=%2Fderivatives%2Fcalculators%2Fcommodity%2F")));
  assert.ok(cookies.some(value => value.startsWith("__Host-rtn_oauth_state=")));

  const external = await handleRequest(new Request(
    "https://customer-auth.example.test/auth/login?return_to=https%3A%2F%2Fevil.example%2F"
  ), env);
  const externalCookies = typeof external.headers.getSetCookie === "function"
    ? external.headers.getSetCookie() : [external.headers.get("set-cookie") || ""];
  assert.ok(externalCookies.some(value => value.startsWith("__Host-rtn_return_to=%2F;")));
});

test("unsupported and encoded traversal return paths fall back to the homepage", async () => {
  const env = {
    DB: { prepare() { return { bind() { return this; }, async run() { return {}; } }; } },
    GOOGLE_CLIENT_ID: "test-client-id",
    GOOGLE_CLIENT_SECRET: "test-client-secret",
    CUSTOMER_AUTH_ORIGIN: "https://customer-auth.example.test",
    CUSTOMER_AUTH_CALLBACK_URL: "https://customer-auth.example.test/auth/callback",
    CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com"
  };
  for (const path of ["/unknown/", "/../admin", "//evil.example/", "/alfiq/?next=https://evil.example"]) {
    const response = await handleRequest(new Request(
      "https://customer-auth.example.test/auth/login?return_to=" + encodeURIComponent(path)
    ), env);
    assert.equal(response.status, 302);
    const cookies = typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie() : [response.headers.get("set-cookie") || ""];
    assert.ok(cookies.some(value => value.startsWith("__Host-rtn_return_to=%2F;")));
  }
});
