const SESSION_SECONDS = 8 * 60 * 60;
const IDLE_SECONDS = 30 * 60;
const STATE_SECONDS = 10 * 60;
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const PRODUCTS = new Set(["icms_pro", "mdceo_pro"]);
const RETURN_PATHS = new Set([
  "/",
  "/icms-2026/",
  "/icms-2026/pro/",
  "/md-ceo-performance-calculator/",
  "/md-ceo-performance-calculator/pro/",
  "/finance-operations/",
  "/alfiq/",
  "/gaas/",
  "/regulatory-gap-analyzer/",
  "/derivatives/calculators/commodity/",
  "/adgm/",
  "/regulatory-landscape/"
]);

function json(data, status = 200, extra = {}) {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  });
  const supplied = extra instanceof Headers ? extra : new Headers(extra);
  const cookies = typeof supplied.getSetCookie === "function" ? supplied.getSetCookie() : [];
  supplied.forEach((value, name) => {
    if (name.toLowerCase() !== "set-cookie") headers.set(name, value);
  });
  for (const value of cookies) headers.append("set-cookie", value);
  if (cookies.length === 0 && supplied.has("set-cookie")) {
    headers.append("set-cookie", supplied.get("set-cookie"));
  }
  return new Response(JSON.stringify(data), { status, headers });
}
export function redirect(url, headers = {}) {
  const responseHeaders = new Headers({
    location: url,
    "cache-control": "no-store",
    "referrer-policy": "no-referrer"
  });
  const suppliedHeaders = headers instanceof Headers ? headers : new Headers(headers);
  const cookies = typeof suppliedHeaders.getSetCookie === "function"
    ? suppliedHeaders.getSetCookie() : [];
  suppliedHeaders.forEach((value, name) => {
    if (name.toLowerCase() !== "set-cookie") responseHeaders.set(name, value);
  });
  for (const value of cookies) responseHeaders.append("set-cookie", value);
  if (cookies.length === 0 && suppliedHeaders.has("set-cookie")) {
    responseHeaders.append("set-cookie", suppliedHeaders.get("set-cookie"));
  }
  return new Response(null, { status: 302, headers: responseHeaders });
}
function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function randomToken(size = 32) {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return b64url(bytes);
}
async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function readCookie(request, name) {
  const entry = (request.headers.get("Cookie") || "").split(";").map(x => x.trim())
    .find(x => x.startsWith(name + "="));
  if (!entry) return "";
  try { return decodeURIComponent(entry.slice(name.length + 1)); } catch { return ""; }
}
function cookie(name, value, maxAge, httpOnly = true) {
  return name + "=" + encodeURIComponent(value) +
    "; Path=/; Secure; SameSite=Lax; Max-Age=" + maxAge + (httpOnly ? "; HttpOnly" : "");
}
function clearCookie(name, httpOnly = true) {
  return name + "=; Path=/; Secure; SameSite=Lax; Max-Age=0" + (httpOnly ? "; HttpOnly" : "");
}
function configReady(env) {
  try {
    return Boolean(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET &&
      env.CUSTOMER_AUTH_CALLBACK_URL && env.CUSTOMER_AUTH_ORIGIN &&
      safeFrontendOrigin(env));
  } catch {
    return false;
  }
}
function safeFrontendOrigin(env) {
  const frontend = new URL(env.CUSTOMER_FRONTEND_ORIGIN);
  if (frontend.protocol !== "https:" || frontend.username || frontend.password ||
      frontend.pathname !== "/" || frontend.search || frontend.hash) {
    throw new Error("invalid_customer_frontend_origin");
  }
  return frontend.origin;
}
function safeCallback(env) {
  const callback = new URL(env.CUSTOMER_AUTH_CALLBACK_URL);
  const origin = new URL(env.CUSTOMER_AUTH_ORIGIN);
  if (callback.protocol !== "https:" || origin.protocol !== "https:" ||
      callback.origin !== origin.origin || callback.username || callback.password ||
      callback.search || callback.hash || callback.pathname !== "/auth/callback") {
    throw new Error("invalid_customer_auth_origin");
  }
  return callback.toString();
}
async function audit(db, eventType, customerId = null, reasonCode = null) {
  await db.prepare("INSERT INTO customer_auth_audit (id,event_type,customer_id,reason_code) VALUES (?,?,?,?)")
    .bind(crypto.randomUUID(), eventType, customerId, reasonCode).run();
}
function safeReturnPath(value) {
  if (typeof value !== "string") return "/";
  if (RETURN_PATHS.has(value)) return value;
  // Canonicalise a known route when a browser supplies it without its trailing slash.
  const canonical = value.endsWith("/") ? value : value + "/";
  return RETURN_PATHS.has(canonical) ? canonical : "/";
}
function clearOAuthCookies() {
  const headers = new Headers();
  headers.append("set-cookie", clearCookie("__Host-rtn_oauth_state", true));
  headers.append("set-cookie", clearCookie("__Host-rtn_return_to", true));
  return headers;
}
async function beginLogin(request, env) {
  if (!configReady(env)) return json({ error: "Customer authentication staging is not configured." }, 503);
  let callback;
  try { callback = safeCallback(env); } catch { return json({ error: "Customer authentication callback configuration is invalid." }, 503); }
  const returnPath = safeReturnPath(new URL(request.url).searchParams.get("return_to"));
  const state = randomToken(), nonce = randomToken(), verifier = randomToken(48);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  await env.DB.prepare("DELETE FROM customer_oauth_states WHERE created_at < datetime('now','-15 minutes')").run();
  await env.DB.prepare("INSERT INTO customer_oauth_states (state_hash,nonce,code_verifier,return_to) VALUES (?,?,?,?)")
    .bind(await digest(state), nonce, verifier, returnPath).run();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: callback,
    response_type: "code", scope: "openid email", state, nonce,
    code_challenge: challenge, code_challenge_method: "S256",
    prompt: "select_account"
  }).toString();
  const headers = new Headers();
  headers.append("set-cookie", cookie("__Host-rtn_oauth_state", state, STATE_SECONDS, true));
  headers.append("set-cookie", cookie("__Host-rtn_return_to", returnPath, STATE_SECONDS, true));
  return redirect(url.toString(), headers);
}
function decodePart(part) {
  const padded = part.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - part.length % 4) % 4);
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(padded), c => c.charCodeAt(0))));
}
async function verifyIdToken(token, env, expectedNonce) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("invalid_token");
  const header = decodePart(parts[0]), claims = decodePart(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("invalid_token");
  const response = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!response.ok) throw new Error("jwks_unavailable");
  const jwks = await response.json();
  const jwk = (jwks.keys || []).find(key => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) throw new Error("unknown_signing_key");
  const key = await crypto.subtle.importKey("jwk", jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - parts[2].length % 4) % 4)), c => c.charCodeAt(0));
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature,
    new TextEncoder().encode(parts[0] + "." + parts[1]));
  const now = Math.floor(Date.now() / 1000);
  const audience = claims.aud === env.GOOGLE_CLIENT_ID ||
    (Array.isArray(claims.aud) && claims.aud.includes(env.GOOGLE_CLIENT_ID));
  if (!valid || !ISSUERS.has(claims.iss) || !audience ||
      (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== env.GOOGLE_CLIENT_ID) ||
      !Number.isFinite(claims.exp) || claims.exp <= now ||
      (!Number.isFinite(claims.iat) || claims.iat > now + 60) || claims.nonce !== expectedNonce ||
      claims.email_verified !== true || typeof claims.sub !== "string" || !claims.sub) {
    throw new Error("invalid_claims");
  }
  const email = String(claims.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("invalid_email");
  return { sub: claims.sub, email, name: String(claims.name || "").slice(0, 200) };
}
async function finishLogin(request, env) {
  if (!configReady(env)) return json({ error: "Customer authentication staging is not configured." }, 503);
  let callback;
  try { callback = safeCallback(env); } catch { return json({ error: "Customer callback configuration is invalid." }, 503); }
  const url = new URL(request.url);
  if (url.origin !== new URL(env.CUSTOMER_AUTH_ORIGIN).origin) return json({ error: "Invalid callback origin." }, 400);
  const state = url.searchParams.get("state") || "", code = url.searchParams.get("code") || "";
  const browserState = readCookie(request, "__Host-rtn_oauth_state");
  const clearState = clearOAuthCookies();
  if (!state || !browserState || state !== browserState || !code || url.searchParams.has("error")) {
    return json({ error: "Google sign-in state validation failed. Please restart sign-in." }, 400,
      clearState);
  }
  const saved = await env.DB.prepare("DELETE FROM customer_oauth_states WHERE state_hash=? AND created_at >= datetime('now','-10 minutes') RETURNING nonce,code_verifier,return_to,created_at")
    .bind(await digest(state)).first();
  if (!saved) return json({ error: "Login state expired or already used. Please try again." }, 400,
    clearState);
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callback, grant_type: "authorization_code", code_verifier: saved.code_verifier
    })
  });
  if (!tokenResponse.ok) {
    await audit(env.DB, "login_denied", null, "code_exchange_failed");
    return json({ error: "Google sign-in could not be verified." }, 401, clearState);
  }
  const tokens = await tokenResponse.json();
  try {
    const identity = await verifyIdToken(tokens.id_token, env, saved.nonce);
    const existing = await env.DB.prepare("SELECT id,email FROM customer_identities WHERE google_sub=?")
      .bind(identity.sub).first();
    if (existing && existing.email !== identity.email) throw new Error("identity_email_changed");
    if (!existing) {
      const emailOwner = await env.DB.prepare("SELECT id FROM customer_identities WHERE email=?")
        .bind(identity.email).first();
      if (emailOwner) throw new Error("email_already_linked");
    }
    const customerId = existing?.id || crypto.randomUUID();
    if (!existing) {
      await env.DB.prepare("INSERT INTO customer_identities (id,google_sub,email,display_name) VALUES (?,?,?,?)")
        .bind(customerId, identity.sub, identity.email, identity.name || null).run();
    }
    const sessionToken = randomToken(), csrfToken = randomToken();
    await env.DB.prepare("INSERT INTO customer_sessions (id,customer_id,token_hash,csrf_hash,expires_at) VALUES (?,?,?,?,?)")
      .bind(crypto.randomUUID(), customerId, await digest(sessionToken), await digest(csrfToken),
        new Date(Date.now() + SESSION_SECONDS * 1000).toISOString()).run();
    await audit(env.DB, "login_succeeded", customerId, null);
    const headers = new Headers();
    headers.append("set-cookie", clearCookie("__Host-rtn_oauth_state", true));
    headers.append("set-cookie", clearCookie("__Host-rtn_return_to", true));
    headers.append("set-cookie", cookie("__Host-rtn_customer", sessionToken, SESSION_SECONDS, true));
    headers.append("set-cookie", cookie("__Host-rtn_customer_csrf", csrfToken, SESSION_SECONDS, false));
    const returnPath = safeReturnPath(saved.return_to);
    return redirect(new URL(returnPath, safeFrontendOrigin(env)).toString(), headers);
  } catch (error) {
    const reason = ["email_already_linked", "identity_email_changed"].includes(error.message)
      ? error.message : "token_validation_failed";
    await audit(env.DB, "login_denied", null, reason);
    return json({ error: "This Google identity could not be linked to a customer account." }, 403,
      clearState);
  }
}
async function getSession(request, env) {
  const token = readCookie(request, "__Host-rtn_customer");
  if (!token) return null;
  const row = await env.DB.prepare("SELECT s.id AS session_id,s.customer_id,s.csrf_hash,s.expires_at,s.last_seen_at,c.email,c.display_name FROM customer_sessions s JOIN customer_identities c ON c.id=s.customer_id WHERE s.token_hash=? AND s.revoked_at IS NULL")
    .bind(await digest(token)).first();
  if (!row) return null;
  const now = Date.now(), expiry = Date.parse(row.expires_at), last = Date.parse(row.last_seen_at);
  if (!Number.isFinite(expiry) || expiry <= now || !Number.isFinite(last) || now - last > IDLE_SECONDS * 1000) {
    await env.DB.prepare("UPDATE customer_sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL")
      .bind(new Date().toISOString(), row.session_id).run();
    return null;
  }
  await env.DB.prepare("UPDATE customer_sessions SET last_seen_at=? WHERE id=?")
    .bind(new Date().toISOString(), row.session_id).run();
  return row;
}
export async function signEntitlementRequest(secret, timestamp, body) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(timestamp + "." + body));
  return [...new Uint8Array(signature)].map(value => value.toString(16).padStart(2, "0")).join("");
}

async function csrfValid(request, session, env) {
  const cookieToken = readCookie(request, "__Host-rtn_customer_csrf");
  const headerToken = request.headers.get("X-CSRF-Token") || "";
  if (!cookieToken || !headerToken || cookieToken !== headerToken ||
      await digest(cookieToken) !== session.csrf_hash) return false;
  const origin = request.headers.get("Origin");
  let expectedOrigin;
  try { expectedOrigin = safeFrontendOrigin(env); } catch { return false; }
  return Boolean(origin && origin === expectedOrigin);
}
async function logout(request, env, session) {
  if (!await csrfValid(request, session, env)) return json({ error: "CSRF validation failed." }, 403);
  await env.DB.prepare("UPDATE customer_sessions SET revoked_at=? WHERE id=?")
    .bind(new Date().toISOString(), session.session_id).run();
  await audit(env.DB, "logout", session.customer_id, null);
  const headers = new Headers();
  headers.append("set-cookie", clearCookie("__Host-rtn_customer", true));
  headers.append("set-cookie", clearCookie("__Host-rtn_customer_csrf", false));
  return new Response(null, { status: 204, headers });
}

async function lookupEntitlement(email, product, env) {
  if (!env.ENTITLEMENT_ADAPTER || !env.ENTITLEMENT_ADAPTER_SECRET) {
    return { response: json({ error: "Product entitlement service is not connected; access is not granted." }, 503) };
  }
  const body = JSON.stringify({ email, product_key: product });
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = await signEntitlementRequest(env.ENTITLEMENT_ADAPTER_SECRET, timestamp, body);
  let adapterResponse;
  try {
    adapterResponse = await env.ENTITLEMENT_ADAPTER.fetch(new Request(
      "https://entitlement-adapter.internal/internal/entitlements/check",
      { method: "POST", headers: {
        "content-type": "application/json",
        "x-rtn-timestamp": timestamp,
        "x-rtn-signature": signature
      }, body }
    ));
  } catch {
    return { response: json({ error: "Entitlement verification is temporarily unavailable; access is not granted." }, 503) };
  }
  if (!adapterResponse.ok) {
    return { response: json({ error: "Entitlement verification is temporarily unavailable; access is not granted." }, 503) };
  }
  let entitlement;
  try { entitlement = await adapterResponse.json(); } catch {
    return { response: json({ error: "Entitlement verification response is invalid; access is not granted." }, 503) };
  }
  if (!entitlement || typeof entitlement !== "object" || Array.isArray(entitlement) ||
      typeof entitlement.active !== "boolean" || entitlement.product_key !== product) {
    return { response: json({ error: "Entitlement verification response is invalid; access is not granted." }, 503) };
  }
  if (entitlement.active !== true) return { entitlement: { active: false, product_key: product } };
  const validUntil = entitlement.valid_until;
  const validUntilDate = typeof validUntil === "string" ? new Date(validUntil + "T00:00:00Z") : null;
  if (!["pro", "enterprise"].includes(entitlement.plan_tier) ||
      !validUntilDate || !Number.isFinite(validUntilDate.getTime()) ||
      validUntilDate.toISOString().slice(0, 10) !== validUntil) {
    return { response: json({ error: "Entitlement verification response is invalid; access is not granted." }, 503) };
  }
  return { entitlement: {
    active: true, product_key: product,
    plan_tier: entitlement.plan_tier, valid_until: validUntil
  } };
}
const ICMS_STATUSES = new Set(["Open", "In progress", "Evidence pending", "Under review", "Closed", "Overdue"]);
const ICMS_PRIORITIES = new Set(["Low", "Medium", "High"]);
function validIsoDate(value) {
  if (value === "") return true;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function validateIcmsRecord(value, id) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const fields = ["ref", "title", "authority", "issued", "due", "owner", "status", "priority", "evidence", "notes"];
  const record = { id };
  const limits = { ref: 300, title: 500, authority: 200, issued: 10, due: 10, owner: 200,
    status: 32, priority: 16, evidence: 2000, notes: 4000 };
  for (const field of fields) {
    const item = value[field] === undefined || value[field] === null ? "" : value[field];
    if (typeof item !== "string" || item.length > limits[field]) return null;
    record[field] = item.trim();
  }
  if (!record.ref || !record.title || !ICMS_STATUSES.has(record.status) ||
      !ICMS_PRIORITIES.has(record.priority) || !validIsoDate(record.issued) || !validIsoDate(record.due)) return null;
  return record;
}
async function readJsonBody(request) {
  if (!(request.headers.get("content-type") || "").toLowerCase().includes("application/json")) return null;
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > 12000) return null;
  const raw = await request.text();
  if (!raw || raw.length > 12000) return null;
  try { return JSON.parse(raw); } catch { return null; }
}
async function handleIcmsWorkspace(request, env, url) {
  const match = url.pathname.match(/^\/api\/icms\/workspace\/obligations(?:\/([^/]+))?$/);
  if (!match) return json({ error: "Not found." }, 404);
  let id = "";
  try { id = match[1] ? decodeURIComponent(match[1]) : ""; } catch {
    return json({ error: "Invalid record identifier." }, 400);
  }
  if (id && !/^[A-Za-z0-9_-]{1,80}$/.test(id)) return json({ error: "Invalid record identifier." }, 400);
  if (!["GET", "PUT", "DELETE"].includes(request.method)) return json({ error: "Method not allowed." }, 405);
  if (request.method === "GET" && id) return json({ error: "Not found." }, 404);
  if (request.method !== "GET" && !id) return json({ error: "Record identifier is required." }, 400);

  const session = await getSession(request, env);
  if (!session) return json({ error: "Authentication required." }, 401);
  const check = await lookupEntitlement(session.email, "icms_pro", env);
  if (check.response) return check.response;
  if (!check.entitlement || check.entitlement.active !== true) {
    return json({ error: "An active ICMS Pro subscription is required." }, 403);
  }
  const db = env.ICMS_WORKSPACE_DB;
  if (!db) return json({ error: "ICMS Pro workspace storage is not configured; access is not granted." }, 503);
  if (request.method !== "GET" && !await csrfValid(request, session, env)) {
    return json({ error: "CSRF validation failed." }, 403);
  }
  try {
    if (request.method === "GET") {
      const result = await db.prepare(
        "SELECT id,ref,title,authority,issued,due,owner,status,priority,evidence,notes,created_at,updated_at " +
        "FROM icms_workspace_obligations WHERE customer_id=? ORDER BY due ASC, created_at ASC"
      ).bind(session.customer_id).all();
      return json({ records: result.results || [], count: (result.results || []).length });
    }
    if (request.method === "PUT") {
      const body = await readJsonBody(request);
      const record = validateIcmsRecord(body, id);
      if (!record) return json({ error: "Invalid obligation record. Check required fields, allowed status/priority and field lengths." }, 400);
      await db.prepare(
        "INSERT INTO icms_workspace_obligations " +
        "(customer_id,id,ref,title,authority,issued,due,owner,status,priority,evidence,notes) " +
        "VALUES (?,?,?,?,?,?,?,?,?,?,?,?) " +
        "ON CONFLICT(customer_id,id) DO UPDATE SET ref=excluded.ref,title=excluded.title," +
        "authority=excluded.authority,issued=excluded.issued,due=excluded.due,owner=excluded.owner," +
        "status=excluded.status,priority=excluded.priority,evidence=excluded.evidence,notes=excluded.notes," +
        "updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')"
      ).bind(session.customer_id, record.id, record.ref, record.title, record.authority, record.issued,
        record.due, record.owner, record.status, record.priority, record.evidence, record.notes).run();
      await db.prepare(
        "INSERT INTO icms_workspace_audit (id,customer_id,action,record_id) VALUES (?,?,?,?)"
      ).bind(crypto.randomUUID(), session.customer_id, "obligation_upserted", id).run();
      return json({ saved: true, id });
    }
    const deleted = await db.prepare(
      "DELETE FROM icms_workspace_obligations WHERE customer_id=? AND id=?"
    ).bind(session.customer_id, id).run();
    if (!deleted.meta || deleted.meta.changes !== 1) return json({ error: "Record not found." }, 404);
    await db.prepare(
      "INSERT INTO icms_workspace_audit (id,customer_id,action,record_id) VALUES (?,?,?,?)"
    ).bind(crypto.randomUUID(), session.customer_id, "obligation_deleted", id).run();
    return json({ deleted: true, id });
  } catch {
    return json({ error: "ICMS Pro workspace storage is temporarily unavailable; no access is granted." }, 503);
  }
}

async function routeRequest(request, env) {
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === "/health") {
    return json({ status: "ok", service: "customer-auth", mode: "staging-only", entitlement_enforcement: (env.ENTITLEMENT_ADAPTER && env.ENTITLEMENT_ADAPTER_SECRET) ? "configured" : "not_configured" });
  }
  if (!env.DB) return json({ error: "Customer authentication database is not bound." }, 503);
  if (request.method === "GET" && url.pathname === "/auth/login") return beginLogin(request, env);
  if (request.method === "GET" && url.pathname === "/auth/callback") return finishLogin(request, env);
  if (request.method === "GET" && url.pathname === "/api/csrf") {
    const session = await getSession(request, env);
    if (!session) return json({ error: "Authentication required." }, 401);
    const csrfToken = readCookie(request, "__Host-rtn_customer_csrf");
    if (!csrfToken || await digest(csrfToken) !== session.csrf_hash) {
      return json({ error: "CSRF token is unavailable; sign in again." }, 403);
    }
    return json({ csrf_token: csrfToken });
  }
  if (request.method === "GET" && url.pathname === "/api/me") {
    const session = await getSession(request, env);
    return session ? json({ authenticated: true, customer: { email: session.email, display_name: session.display_name } })
      : json({ authenticated: false }, 401);
  }
  if (request.method === "POST" && url.pathname === "/auth/logout") {
    const session = await getSession(request, env);
    return session ? logout(request, env, session) : json({ error: "Authentication required." }, 401);
  }
  if (url.pathname === "/api/entitlements" && request.method === "GET") {
    const session = await getSession(request, env);
    if (!session) return json({ error: "Authentication required." }, 401);
    const product = url.searchParams.get("product_key");
    if (!PRODUCTS.has(product)) return json({ error: "Unsupported product." }, 400);
    const check = await lookupEntitlement(session.email, product, env);
    if (check.response) return check.response;
    return json(check.entitlement);
  }
  if (url.pathname.startsWith("/api/icms/workspace/")) {
    return handleIcmsWorkspace(request, env, url);
  }
  return json({ error: "Not found." }, 404);
}
function corsResponse(request, env, response) {
  const origin = request.headers.get("Origin");
  if (!origin) return response;
  let allowed;
  try { allowed = safeFrontendOrigin(env); } catch {
    return json({ error: "Customer frontend origin is not configured." }, 503);
  }
  if (origin !== allowed) return json({ error: "Origin is not allowed." }, 403);
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", allowed);
  headers.set("Access-Control-Allow-Credentials", "true");
  headers.append("Vary", "Origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
export async function handleRequest(request, env) {
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") {
    if (!origin) return new Response(null, { status: 204 });
    let allowed;
    try { allowed = safeFrontendOrigin(env); } catch {
      return json({ error: "Customer frontend origin is not configured." }, 503);
    }
    if (origin !== allowed) return json({ error: "Origin is not allowed." }, 403);
    const requestedMethod = request.headers.get("Access-Control-Request-Method") || "";
    const requestedHeaders = (request.headers.get("Access-Control-Request-Headers") || "")
      .split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
    if (!["GET", "POST", "PUT", "DELETE"].includes(requestedMethod) ||
        requestedHeaders.some(value => !["content-type", "x-csrf-token"].includes(value))) {
      return json({ error: "CORS preflight request is not allowed." }, 403);
    }
    return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": allowed,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
      "Access-Control-Max-Age": "600",
      "Vary": "Origin"
    }});
  }
  const response = await routeRequest(request, env);
  return corsResponse(request, env, response);
}
export default { fetch: handleRequest };
