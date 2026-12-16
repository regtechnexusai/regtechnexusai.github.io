import { handleWorkspaceRequest } from "./pro-workspaces.js";
const CUSTOMER_SESSION_SECONDS = 8 * 60 * 60;
const CUSTOMER_IDLE_SECONDS = 30 * 60;
const CUSTOMER_STATE_SECONDS = 10 * 60;
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    ...headers
  }});
}
function redirect(location, headers = {}) {
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store", "referrer-policy": "no-referrer", ...headers } });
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
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, "0")).join("");
}
function cookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  const part = raw.split(";").map(value => value.trim()).find(value => value.startsWith(name + "="));
  if (!part) return "";
  try { return decodeURIComponent(part.slice(name.length + 1)); } catch { return ""; }
}
function setCookie(name, value, options = {}) {
  const parts = [name + "=" + encodeURIComponent(value), "Path=/", "Secure", "SameSite=Lax"];
  if (options.httpOnly !== false) parts.push("HttpOnly");
  if (options.maxAge !== undefined) parts.push("Max-Age=" + options.maxAge);
  return parts.join("; ");
}
function clearCookie(name, httpOnly = true) {
  return name + "=; Path=/; Secure; SameSite=Lax; Max-Age=0" + (httpOnly ? "; HttpOnly" : "");
}
function configured(env) {
  return Boolean(env.DB && env.CUSTOMER_GOOGLE_CLIENT_ID &&
    env.CUSTOMER_GOOGLE_CLIENT_SECRET && env.CUSTOMER_PUBLIC_BASE_URL);
}
export function normalizeEmail(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}
export function filterActiveEntitlements(rows, today = new Date().toISOString().slice(0, 10)) {
  const active = new Map();
  for (const row of rows || []) {
    if (!["icms_pro", "mdceo_pro"].includes(row.product_key)) continue;
    if (!["pro", "enterprise"].includes(row.plan_tier)) continue;
    if (typeof row.starts_at !== "string" || typeof row.expires_at !== "string") continue;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.starts_at) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(row.expires_at) ||
        row.starts_at > today || row.expires_at < today) continue;
    const current = active.get(row.product_key);
    if (!current || row.expires_at > current.expires_at) {
      active.set(row.product_key, {
        product_key: row.product_key,
        plan_tier: row.plan_tier,
        starts_at: row.starts_at,
        expires_at: row.expires_at,
        source: row.source
      });
    }
  }
  return [...active.values()].sort((a, b) => a.product_key.localeCompare(b.product_key));
}
export async function readCustomerEntitlements(db, email, today = new Date().toISOString().slice(0, 10)) {
  const normalized = normalizeEmail(email);
  const result = await db.prepare(`
    SELECT product_key, plan_tier, subscription_start AS starts_at,
      subscription_end AS expires_at, 'verified_payment' AS source
    FROM managed_subscriptions
    WHERE lower(customer_email)=? AND payment_status='verified'
      AND activation_status='provisioned'
    UNION ALL
    SELECT product_key, plan_tier, starts_at, expires_at, 'manual_approval' AS source
    FROM pro_access_requests
    WHERE lower(customer_email)=? AND status='approved'
  `).bind(normalized, normalized).all();
  return filterActiveEntitlements(result.results || [], today);
}
async function verifyCustomerIdToken(idToken, env, expectedNonce) {
  const parts = String(idToken || "").split(".");
  if (parts.length !== 3) throw new Error("invalid_token");
  const decode = value => JSON.parse(new TextDecoder().decode(Uint8Array.from(
    atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4)),
    character => character.charCodeAt(0)
  )));
  const header = decode(parts[0]), claims = decode(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("invalid_token");
  const response = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!response.ok) throw new Error("jwks_unavailable");
  const jwks = await response.json();
  const jwk = (jwks.keys || []).find(key => key.kid === header.kid);
  if (!jwk) throw new Error("unknown_signing_key");
  const key = await crypto.subtle.importKey("jwk", jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signature = Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - parts[2].length % 4) % 4)), character => character.charCodeAt(0));
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature,
    new TextEncoder().encode(parts[0] + "." + parts[1]));
  const now = Math.floor(Date.now() / 1000);
  if (!valid || !GOOGLE_ISSUERS.has(claims.iss) ||
      claims.aud !== env.CUSTOMER_GOOGLE_CLIENT_ID || !claims.exp || claims.exp <= now ||
      (claims.iat && claims.iat > now + 60) || claims.nonce !== expectedNonce ||
      claims.email_verified !== true || !claims.sub) throw new Error("invalid_claims");
  const email = normalizeEmail(claims.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("invalid_email");
  return { email, sub: String(claims.sub) };
}
async function startCustomerLogin(env) {
  if (!configured(env)) return json({ error: "Customer authentication is not configured yet." }, 503);
  const state = randomToken(), nonce = randomToken(), verifier = randomToken(48);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest(
    "SHA-256", new TextEncoder().encode(verifier))));
  await env.DB.prepare("DELETE FROM customer_oauth_states WHERE created_at < datetime('now','-15 minutes')").run();
  await env.DB.prepare("INSERT INTO customer_oauth_states (state_hash,nonce,code_verifier) VALUES (?,?,?)")
    .bind(await sha256(state), nonce, verifier).run();
  const callback = env.CUSTOMER_PUBLIC_BASE_URL.replace(/\/$/, "") + "/customer/auth/callback";
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.CUSTOMER_GOOGLE_CLIENT_ID, redirect_uri: callback,
    response_type: "code", scope: "openid email", state, nonce,
    code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account"
  }).toString();
  return redirect(url.toString());
}
async function finishCustomerLogin(request, env) {
  if (!configured(env)) return json({ error: "Customer authentication is not configured yet." }, 503);
  const url = new URL(request.url), state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  if (!state || !code || url.searchParams.has("error"))
    return json({ error: "Google sign-in was not completed." }, 400);
  const stateHash = await sha256(state);
  const saved = await env.DB.prepare("SELECT * FROM customer_oauth_states WHERE state_hash=?")
    .bind(stateHash).first();
  if (!saved || !Number.isFinite(Date.parse(saved.created_at)) ||
      Date.now() - Date.parse(saved.created_at) > CUSTOMER_STATE_SECONDS * 1000) {
    return json({ error: "Login state expired. Please try again." }, 400);
  }
  await env.DB.prepare("DELETE FROM customer_oauth_states WHERE state_hash=?").bind(stateHash).run();
  const callback = env.CUSTOMER_PUBLIC_BASE_URL.replace(/\/$/, "") + "/customer/auth/callback";
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: env.CUSTOMER_GOOGLE_CLIENT_ID,
      client_secret: env.CUSTOMER_GOOGLE_CLIENT_SECRET, redirect_uri: callback,
      grant_type: "authorization_code", code_verifier: saved.code_verifier
    })
  });
  if (!tokenResponse.ok) return json({ error: "Google sign-in could not be verified." }, 401);
  const tokens = await tokenResponse.json();
  try {
    const identity = await verifyCustomerIdToken(tokens.id_token, env, saved.nonce);
    const token = randomToken(), csrf = randomToken();
    const expires = new Date(Date.now() + CUSTOMER_SESSION_SECONDS * 1000).toISOString();
    await env.DB.prepare(`INSERT INTO customer_sessions
      (id,token_hash,csrf_hash,customer_email,google_sub,expires_at)
      VALUES (?,?,?,?,?,?)`)
      .bind(crypto.randomUUID(), await sha256(token), await sha256(csrf),
        identity.email, identity.sub, expires).run();
    await env.DB.prepare("INSERT INTO customer_login_events (id,event_type,customer_email) VALUES (?,?,?)")
      .bind(crypto.randomUUID(), "login_succeeded", identity.email).run();
    const headers = new Headers({ location: "/api/customer/entitlements", "cache-control": "no-store" });
    headers.append("set-cookie", setCookie("__Host-rtn_customer", token, { maxAge: CUSTOMER_SESSION_SECONDS }));
    headers.append("set-cookie", setCookie("__Host-rtn_customer_csrf", csrf,
      { httpOnly: false, maxAge: CUSTOMER_SESSION_SECONDS }));
    return new Response(null, { status: 302, headers });
  } catch {
    return json({ error: "Google identity could not be validated." }, 403);
  }
}
export async function getCustomerSession(request, env) {
  if (!env.DB) return null;
  const token = cookie(request, "__Host-rtn_customer");
  if (!token) return null;
  const row = await env.DB.prepare("SELECT * FROM customer_sessions WHERE token_hash=? AND revoked_at IS NULL")
    .bind(await sha256(token)).first();
  if (!row) return null;
  const now = Date.now(), expiry = Date.parse(row.expires_at), last = Date.parse(row.last_seen_at);
  if (!Number.isFinite(expiry) || expiry <= now || !Number.isFinite(last) ||
      now - last > CUSTOMER_IDLE_SECONDS * 1000) {
    await env.DB.prepare("UPDATE customer_sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL")
      .bind(new Date().toISOString(), row.id).run();
    return null;
  }
  await env.DB.prepare("UPDATE customer_sessions SET last_seen_at=? WHERE id=?")
    .bind(new Date().toISOString(), row.id).run();
  return row;
}
export async function customerCsrfValid(request, session) {
  const csrfCookie = cookie(request, "__Host-rtn_customer_csrf");
  const csrfHeader = request.headers.get("X-CSRF-Token") || "";
  if (!csrfCookie || csrfCookie !== csrfHeader ||
      await sha256(csrfCookie) !== session.csrf_hash) return false;
  // Browser state-changing requests must prove the exact same origin.
  // Missing Origin is rejected rather than treated as implicitly trusted.
  const origin = request.headers.get("Origin");
  if (!origin) return false;
  try { return origin === new URL(request.url).origin; }
  catch { return false; }
}
async function handleCustomerRequest(request, env) {
  const requestUrl = new URL(request.url);
  if (["/customer/workspace", "/customer-workspace"].includes(requestUrl.pathname) && request.method === "GET") {
    const session = await getCustomerSession(request, env);
    if (!session) return redirect("/customer/auth/login");
    if (!env.ASSETS) return json({ error: "Customer workspace portal is unavailable." }, 503);
    const assetUrl = new URL(request.url);
    // Cloudflare Static Assets canonicalizes *.html to extensionless URLs by default.
    // Fetch the extensionless asset path directly to avoid a redirect back through this Worker.
    assetUrl.pathname = "/customer-workspace";
    const asset = await env.ASSETS.fetch(new Request(assetUrl, request));
    const headers = new Headers(asset.headers);
    headers.set("cache-control", "no-store");
    headers.set("content-security-policy", "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'");
    headers.set("x-content-type-options", "nosniff");
    headers.set("referrer-policy", "no-referrer");
    return new Response(asset.body, { status: asset.status, headers });
  }
  const workspacePath = requestUrl.pathname.startsWith("/api/pro-workspaces");
  if (workspacePath) {
    const session = await getCustomerSession(request, env);
    return handleWorkspaceRequest(request, env, session, customerCsrfValid);
  }
  const url = new URL(request.url), path = url.pathname;
  if (path === "/customer/auth/login" && request.method === "GET") return startCustomerLogin(env);
  if (path === "/customer/auth/callback" && request.method === "GET") return finishCustomerLogin(request, env);
  if (path === "/api/customer/session" || path === "/api/customer/entitlements") {
    if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);
    const session = await getCustomerSession(request, env);
    if (!session) return json({ error: "Customer authentication required." }, 401);
    if (path === "/api/customer/session") return json({
      authenticated: true, customer_email: session.customer_email
    });
    if (!env.DB) return json({ error: "Entitlement service unavailable." }, 503);
    const entitlements = await readCustomerEntitlements(env.DB, session.customer_email);
    return json({
      customer_email: session.customer_email,
      entitlements,
      access_model: "entitlement_status_only",
      note: "This endpoint reports subscription status. It does not protect public static calculator assets."
    });
  }
  if (path === "/customer/auth/logout" && request.method === "POST") {
    const session = await getCustomerSession(request, env);
    if (!session) {
      const headers = new Headers({ "cache-control": "no-store" });
      headers.append("set-cookie", clearCookie("__Host-rtn_customer"));
      headers.append("set-cookie", clearCookie("__Host-rtn_customer_csrf", false));
      return new Response(null, { status: 204, headers });
    }
    if (!await customerCsrfValid(request, session)) return json({ error: "CSRF validation failed." }, 403);
    await env.DB.prepare("UPDATE customer_sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL")
      .bind(new Date().toISOString(), session.id).run();
    await env.DB.prepare("INSERT INTO customer_login_events (id,event_type,customer_email) VALUES (?,?,?)")
      .bind(crypto.randomUUID(), "logout", session.customer_email).run();
    const headers = new Headers({ "cache-control": "no-store" });
    headers.append("set-cookie", clearCookie("__Host-rtn_customer"));
    headers.append("set-cookie", clearCookie("__Host-rtn_customer_csrf", false));
    return new Response(null, { status: 204, headers });
  }
  return null;
}
export { handleCustomerRequest };
