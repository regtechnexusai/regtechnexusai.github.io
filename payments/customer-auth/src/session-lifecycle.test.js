import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "./index.js";

async function sha256(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function fixture() {
  const now = Date.now();
  const sessions = new Map();
  const auditEvents = [];
  const identities = [
    { token: "customer-a-session", csrf: "customer-a-csrf", id: "session-a", customer: "customer-a", email: "a@example.test" },
    { token: "customer-b-session", csrf: "customer-b-csrf", id: "session-b", customer: "customer-b", email: "b@example.test" }
  ];
  for (const identity of identities) {
    sessions.set(await sha256(identity.token), {
      session_id: identity.id,
      customer_id: identity.customer,
      csrf_hash: await sha256(identity.csrf),
      expires_at: new Date(now + 60 * 60 * 1000).toISOString(),
      last_seen_at: new Date(now).toISOString(),
      email: identity.email,
      display_name: identity.customer
    });
  }
  const db = {
    prepare(sql) {
      let params = [];
      return {
        bind(...values) { params = values; return this; },
        async first() {
          if (sql.includes("FROM customer_sessions")) { const row = sessions.get(params[0]); return row && !row.revoked_at ? row : null; }
          return null;
        },
        async run() {
          if (sql.includes("SET last_seen_at")) {
            const row = [...sessions.values()].find(value => value.session_id === params[1]);
            if (row) row.last_seen_at = params[0];
          } else if (sql.includes("SET revoked_at")) {
            const row = [...sessions.values()].find(value => value.session_id === params[1]);
            if (row) row.revoked_at = params[0];
          } else if (sql.includes("INSERT INTO customer_auth_audit")) {
            auditEvents.push({ event: params[1], customer: params[2], reason: params[3] });
          }
          return { success: true };
        }
      };
    }
  };
  return { db, sessions, auditEvents, identities };
}

function cookieHeader(...pairs) {
  return pairs.map(([name, value]) => name + "=" + encodeURIComponent(value)).join("; ");
}

test("authenticated session survives repeated /api/me requests (refresh-equivalent)", async () => {
  const { db, identities } = await fixture();
  const cookie = cookieHeader([ "__Host-rtn_customer", identities[0].token ]);
  const env = { DB: db, CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com" };

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await handleRequest(new Request("https://auth-staging.example.test/api/me", {
      headers: { cookie, origin: "https://regtechnexusai.com" }
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.authenticated, true);
    assert.equal(body.customer.email, "a@example.test");
  }
});

test("logout revokes the server-side session and the next /api/me is unauthorized", async () => {
  const { db, sessions, auditEvents, identities } = await fixture();
  const identity = identities[0];
  const cookie = cookieHeader(
    ["__Host-rtn_customer", identity.token],
    ["__Host-rtn_customer_csrf", identity.csrf]
  );
  const env = { DB: db, CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com" };

  const before = await handleRequest(new Request("https://auth-staging.example.test/api/me", {
    headers: { cookie: cookieHeader(["__Host-rtn_customer", identity.token]) }
  }), env);
  assert.equal(before.status, 200);

  const csrfResponse = await handleRequest(new Request("https://auth-staging.example.test/api/csrf", {
    headers: {
      cookie,
      origin: "https://regtechnexusai.com"
    }
  }), env);
  assert.equal(csrfResponse.status, 200);
  const csrfBody = await csrfResponse.json();

  const logout = await handleRequest(new Request("https://auth-staging.example.test/auth/logout", {
    method: "POST",
    headers: {
      cookie,
      origin: "https://regtechnexusai.com",
      "x-csrf-token": csrfBody.csrf_token
    }
  }), env);
  assert.equal(logout.status, 204);
  assert.ok(sessions.get(await sha256(identity.token)).revoked_at);
  assert.ok(auditEvents.some(event => event.event === "logout" && event.customer === identity.customer));

  const after = await handleRequest(new Request("https://auth-staging.example.test/api/me", {
    headers: { cookie: cookieHeader(["__Host-rtn_customer", identity.token]) }
  }), env);
  assert.equal(after.status, 401);
  assert.deepEqual(await after.json(), { authenticated: false });
});

test("customer session tokens remain isolated between two customers", async () => {
  const { db, identities } = await fixture();
  const env = { DB: db, CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com" };

  for (const identity of identities) {
    const response = await handleRequest(new Request("https://auth-staging.example.test/api/me", {
      headers: { cookie: cookieHeader(["__Host-rtn_customer", identity.token]) }
    }), env);
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.customer.email, identity.email);
    assert.equal(body.customer.display_name, identity.customer);
  }
});

test("expired server-side sessions are rejected and revoked", async () => {
  const { db, sessions, identities } = await fixture();
  const identity = identities[0];
  const row = sessions.get(await sha256(identity.token));
  row.expires_at = new Date(Date.now() - 1000).toISOString();

  const response = await handleRequest(new Request("https://auth-staging.example.test/api/me", {
    headers: { cookie: cookieHeader(["__Host-rtn_customer", identity.token]) }
  }), { DB: db });
  assert.equal(response.status, 401);
  assert.ok(row.revoked_at);
});

test("logout rejects a missing or mismatched CSRF token without revoking the session", async () => {
  const { db, sessions, identities } = await fixture();
  const identity = identities[0];
  const response = await handleRequest(new Request("https://auth-staging.example.test/auth/logout", {
    method: "POST",
    headers: {
      cookie: cookieHeader(
        ["__Host-rtn_customer", identity.token],
        ["__Host-rtn_customer_csrf", identity.csrf]
      ),
      origin: "https://regtechnexusai.com",
      "x-csrf-token": "incorrect-csrf-token"
    }
  }), { DB: db, CUSTOMER_FRONTEND_ORIGIN: "https://regtechnexusai.com" });

  assert.equal(response.status, 403);
  assert.equal(sessions.get(await sha256(identity.token)).revoked_at, undefined);
});
