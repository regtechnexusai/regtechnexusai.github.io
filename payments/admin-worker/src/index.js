import { handleCustomerRequest } from "./customer-entitlements.js";
const PRICES = {
  "pro:6": 6000, "pro:12": 10000,
  "enterprise:6": 55000, "enterprise:12": 100000
};
const PRODUCTS = { icms_pro: "ICMS Toolkit Pro", mdceo_pro: "MD/CEO KPI Calculator Pro" };
const SESSION_SECONDS = 8 * 60 * 60;
const IDLE_SECONDS = 30 * 60;
const OAUTH_STATE_SECONDS = 10 * 60;
const GOOGLE_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const OWNER_SUB_BOOTSTRAP_PREFIX = "owner-sub-bootstrap:";

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'",
    ...headers
  }});
}
function redirect(location, headers = {}) {
  // Preserve Headers instances (including repeated Set-Cookie values) passed by OAuth callbacks.
  // Object-spreading a Headers instance drops its non-enumerable header entries.
  const responseHeaders = new Headers(headers);
  responseHeaders.set("location", location);
  responseHeaders.set("cache-control", "no-store");
  responseHeaders.set("referrer-policy", "no-referrer");
  return new Response(null, { status: 302, headers: responseHeaders });
}
function b64url(bytes) {
  let binary = ""; for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function randomToken(size = 32) {
  const bytes = new Uint8Array(size); crypto.getRandomValues(bytes); return b64url(bytes);
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function cookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  const part = raw.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return part ? decodeURIComponent(part.slice(name.length + 1)) : "";
}
function setCookie(name, value, options = {}) {
  const bits = [name + "=" + encodeURIComponent(value), "Path=/", "Secure", "SameSite=Lax"];
  if (options.httpOnly !== false) bits.push("HttpOnly");
  if (options.maxAge !== undefined) bits.push("Max-Age=" + options.maxAge);
  return bits.join("; ");
}
function clearCookie(name, httpOnly = true) {
  return name + "=; Path=/; Secure; SameSite=Lax; Max-Age=0" + (httpOnly ? "; HttpOnly" : "");
}
function oauthClientConfigured(env) {
  return Boolean(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET &&
    env.GOOGLE_OWNER_EMAIL && env.PUBLIC_BASE_URL);
}
function configured(env) {
  return Boolean(oauthClientConfigured(env) && env.GOOGLE_OWNER_SUB);
}
async function logEvent(db, type, email = null, reason = null) {
  await db.prepare("INSERT INTO admin_login_events (id,event_type,owner_email,reason_code) VALUES (?,?,?,?)")
    .bind(crypto.randomUUID(), type, email, reason).run();
}
async function createSession(db, email, sub) {
  const token = randomToken(32), csrf = randomToken(32), now = new Date();
  const expires = new Date(now.getTime() + SESSION_SECONDS * 1000).toISOString();
  await db.prepare("INSERT INTO admin_sessions (id,token_hash,csrf_hash,owner_email,owner_sub,expires_at) VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), await sha256(token), await sha256(csrf), email, sub, expires).run();
  return { token, csrf, expires };
}
async function getSession(request, env) {
  const token = cookie(request, "__Host-rtn_admin");
  if (!token || !env.DB) return null;
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare("SELECT * FROM admin_sessions WHERE token_hash=? AND revoked_at IS NULL")
    .bind(tokenHash).first();
  if (!row) return null;
  const now = Date.now(), expiry = Date.parse(row.expires_at), last = Date.parse(row.last_seen_at);
  if (!Number.isFinite(expiry) || expiry <= now || !Number.isFinite(last) || now - last > IDLE_SECONDS * 1000) {
    await env.DB.prepare("UPDATE admin_sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL")
      .bind(new Date().toISOString(), row.id).run();
    return null;
  }
  // Extend idle activity only; absolute expiry remains fixed at eight hours.
  await env.DB.prepare("UPDATE admin_sessions SET last_seen_at=? WHERE id=?")
    .bind(new Date().toISOString(), row.id).run();
  return row;
}
async function verifyGoogleIdToken(idToken, env, expectedNonce, allowOwnerSubBootstrap = false) {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("invalid_token");
  const decode = value => JSON.parse(new TextDecoder().decode(Uint8Array.from(
    atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4)),
    c => c.charCodeAt(0)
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
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key,
    Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - parts[2].length % 4) % 4)), c => c.charCodeAt(0)),
    new TextEncoder().encode(parts[0] + "." + parts[1]));
  const now = Math.floor(Date.now() / 1000);
  if (!valid || !GOOGLE_ISSUERS.has(claims.iss) || claims.aud !== env.GOOGLE_CLIENT_ID ||
      !claims.exp || claims.exp <= now || (claims.iat && claims.iat > now + 60) ||
      claims.nonce !== expectedNonce || claims.email_verified !== true) throw new Error("invalid_claims");
  const email = String(claims.email || "").trim().toLowerCase();
  const sub = String(claims.sub || "");
  if (email !== String(env.GOOGLE_OWNER_EMAIL).trim().toLowerCase() || !sub)
    throw new Error("owner_not_authorised");
  if (allowOwnerSubBootstrap) {
    if (env.GOOGLE_OWNER_SUB) throw new Error("owner_sub_already_configured");
  } else if (sub !== String(env.GOOGLE_OWNER_SUB)) {
    throw new Error("owner_not_authorised");
  }
  return { email, sub };
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}
function ownerSubBootstrapPage(identity) {
  const sub = escapeHtml(identity.sub);
  const email = escapeHtml(identity.email);
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Owner identity verified</title><body style="font:16px Arial;max-width:620px;margin:8vh auto;padding:24px;color:#18344f"><h1>Owner identity verified</h1><p>Google verified <strong>${email}</strong>.</p><p>Copy this exact Google subject identifier into the <code>GOOGLE_OWNER_SUB</code> Text variable of the <strong>regtech-pro-subscription-admin-staging</strong> Worker only.</p><p><code id="owner-sub" style="display:block;padding:14px;background:#f1f5f9;overflow-wrap:anywhere;font-size:18px">${sub}</code></p><p>This verification did not create an administrator session. The value is not written to application logs.</p><p>After saving the variable, return to the subscription manager and use Continue with Google.</p></body></html>`;
  return new Response(html, { status: 200, headers: {
    "content-type": "text/html; charset=utf-8", "cache-control": "no-store, no-cache, max-age=0",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'",
    "x-content-type-options": "nosniff", "referrer-policy": "no-referrer"
  }});
}
async function startOwnerSubBootstrap(request, env) {
  if (env.ENABLE_OWNER_SUB_BOOTSTRAP !== "true" || env.GOOGLE_OWNER_SUB || !oauthClientConfigured(env))
    return json({ error: "Owner identity bootstrap is disabled or no longer required." }, 404);
  const state = randomToken(32), nonce = randomToken(32), verifier = randomToken(48);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  await env.DB.prepare("DELETE FROM admin_oauth_states WHERE created_at < datetime('now','-15 minutes')").run();
  await env.DB.prepare("INSERT INTO admin_oauth_states (state_hash,nonce,code_verifier) VALUES (?,?,?)")
    .bind(await sha256(state), OWNER_SUB_BOOTSTRAP_PREFIX + nonce, verifier).run();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: env.PUBLIC_BASE_URL.replace(/\/$/, "") + "/auth/callback",
    response_type: "code", scope: "openid email", state, nonce,
    code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account"
  }).toString();
  return redirect(url.toString());
}
async function startLogin(request, env) {
  if (!configured(env)) return json({ error: "Owner authentication is not configured. Staging setup is incomplete." }, 503);
  const state = randomToken(32), nonce = randomToken(32), verifier = randomToken(48);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  await env.DB.prepare("DELETE FROM admin_oauth_states WHERE created_at < datetime('now','-15 minutes')").run();
  await env.DB.prepare("INSERT INTO admin_oauth_states (state_hash,nonce,code_verifier) VALUES (?,?,?)")
    .bind(await sha256(state), nonce, verifier).run();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: env.PUBLIC_BASE_URL.replace(/\/$/, "") + "/auth/callback",
    response_type: "code", scope: "openid email", state, nonce,
    code_challenge: challenge, code_challenge_method: "S256",
    prompt: "select_account"
  }).toString();
  return redirect(url.toString());
}
async function finishLogin(request, env) {
  if (!oauthClientConfigured(env)) return json({ error: "Owner authentication is not configured." }, 503);
  const url = new URL(request.url), state = url.searchParams.get("state") || "", code = url.searchParams.get("code") || "";
  if (!state || !code || url.searchParams.has("error")) return json({ error: "Google sign-in was not completed." }, 400);
  const stateHash = await sha256(state);
  const saved = await env.DB.prepare("SELECT * FROM admin_oauth_states WHERE state_hash=?").bind(stateHash).first();
  if (!saved || !Number.isFinite(Date.parse(saved.created_at)) || Date.now() - Date.parse(saved.created_at) > OAUTH_STATE_SECONDS * 1000) {
    return json({ error: "Login state expired. Please try again." }, 400);
  }
  const isOwnerSubBootstrap = String(saved.nonce || "").startsWith(OWNER_SUB_BOOTSTRAP_PREFIX);
  if (isOwnerSubBootstrap && (env.ENABLE_OWNER_SUB_BOOTSTRAP !== "true" || env.GOOGLE_OWNER_SUB))
    return json({ error: "Owner identity bootstrap is disabled or no longer required." }, 404);
  if (!isOwnerSubBootstrap && !configured(env))
    return json({ error: "Owner authentication is not configured." }, 503);
  const expectedNonce = isOwnerSubBootstrap ? saved.nonce.slice(OWNER_SUB_BOOTSTRAP_PREFIX.length) : saved.nonce;
  await env.DB.prepare("DELETE FROM admin_oauth_states WHERE state_hash=?").bind(stateHash).run();
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.PUBLIC_BASE_URL.replace(/\/$/, "") + "/auth/callback",
      grant_type: "authorization_code", code_verifier: saved.code_verifier
    })
  });
  if (!tokenResponse.ok) {
    // Keep provider diagnostics tightly allowlisted. Never return token payloads,
    // client credentials, descriptions, or authorization codes to the browser.
    let providerError = "unknown";
    try {
      const failure = await tokenResponse.json();
      const allowed = new Set(["invalid_client", "invalid_grant", "redirect_uri_mismatch", "unauthorized_client", "invalid_request"]);
      if (allowed.has(failure?.error)) providerError = failure.error;
    } catch {}
    await logEvent(env.DB, "login_denied", null, "code_exchange_" + providerError);
    if (isOwnerSubBootstrap)
      return json({ error: "Google token exchange failed.", code: providerError }, 401);
    return json({ error: "Google sign-in could not be verified." }, 401);
  }
  const tokens = await tokenResponse.json();
  try {
    const identity = await verifyGoogleIdToken(tokens.id_token || "", env, expectedNonce, isOwnerSubBootstrap);
    if (isOwnerSubBootstrap) return ownerSubBootstrapPage(identity);
    const session = await createSession(env.DB, identity.email, identity.sub);
    await logEvent(env.DB, "login_succeeded", identity.email, null);
    const headers = new Headers();
    headers.append("set-cookie", setCookie("__Host-rtn_admin", session.token, { maxAge: SESSION_SECONDS }));
    headers.append("set-cookie", setCookie("__Host-rtn_csrf", session.csrf, { httpOnly: false, maxAge: SESSION_SECONDS }));
    return redirect("/", headers);
  } catch (error) {
    await logEvent(env.DB, "login_denied", null, error.message === "owner_not_authorised" ? "owner_not_authorised" : "token_validation_failed");
    return json({ error: "This Google account is not authorised for the subscription manager." }, 403);
  }
}
async function requireCsrf(request, session) {
  const csrfCookie = cookie(request, "__Host-rtn_csrf");
  const csrfHeader = request.headers.get("X-CSRF-Token") || "";
  if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader ||
      await sha256(csrfCookie) !== session.csrf_hash) return false;
  const origin = request.headers.get("Origin");
  const requestOrigin = new URL(request.url).origin;
  return !origin || origin === requestOrigin;
}
async function logout(request, env, session) {
  if (!await requireCsrf(request, session)) return json({ error: "CSRF validation failed." }, 403);
  await env.DB.prepare("UPDATE admin_sessions SET revoked_at=? WHERE id=?")
    .bind(new Date().toISOString(), session.id).run();
  await logEvent(env.DB, "logout", session.owner_email, null);
  const headers = new Headers({ "cache-control": "no-store" });
  headers.append("set-cookie", clearCookie("__Host-rtn_admin"));
  headers.append("set-cookie", clearCookie("__Host-rtn_csrf", false));
  return new Response(null, { status: 204, headers });
}
function addMonthsClamped(isoDate, months) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const targetMonthIndex = month - 1 + months, targetYear = year + Math.floor(targetMonthIndex / 12);
  const targetMonth = targetMonthIndex % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
}
export async function mutateWithAudit(db, mutation, id, actor, action, reason = null) {
  // D1 batch executes both statements in one transaction. The audit INSERT is
  // conditional on the immediately preceding guarded UPDATE changing one row.
  // If the audit insert fails, D1 rolls back the mutation as well.
  const auditInsert = db.prepare(`INSERT INTO subscription_admin_audit
    (id,subscription_id,actor_email,action,reason)
    SELECT ?,?,?,?,? WHERE changes() = 1`)
    .bind(crypto.randomUUID(), id, actor, action, reason);
  const results = await db.batch([mutation, auditInsert]);
  return Number(results?.[0]?.meta?.changes || 0) === 1;
}
async function readBody(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 16384) throw new Error("Request body too large.");
  const body = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid request body.");
  return body;
}
function cleanString(value, max = 200) { return typeof value === "string" ? value.trim().slice(0, max) : ""; }
async function handleApi(request, env, actor) {
  const url = new URL(request.url), path = url.pathname;
  if (!env.DB) return json({ error: "D1 database binding is not configured." }, 503);
  if (request.method === "GET" && path === "/api/session") return json({ authenticated: true, email: actor });
  if (request.method === "GET" && path === "/api/summary") {
    const row = await env.DB.prepare(`SELECT COUNT(*) AS total,
      SUM(CASE WHEN payment_status='pending_verification' THEN 1 ELSE 0 END) AS pending,
      SUM(CASE WHEN payment_status='verified' THEN 1 ELSE 0 END) AS verified,
      SUM(CASE WHEN activation_status='provisioned' AND subscription_end >= date('now') THEN 1 ELSE 0 END) AS active,
      SUM(CASE WHEN activation_status='provisioned' AND subscription_end < date('now') THEN 1 ELSE 0 END) AS expired,
      SUM(CASE WHEN payment_status='verified' AND activation_status='provisioning_required' THEN 1 ELSE 0 END) AS to_provision
      FROM managed_subscriptions`).first();
    return json(row || {});
  }
  if (request.method === "GET" && path === "/api/subscriptions") {
    const status = url.searchParams.get("status"), allowed = ["pending_verification","verified","rejected","reversed"];
    const result = status && allowed.includes(status)
      ? await env.DB.prepare("SELECT * FROM managed_subscriptions WHERE payment_status=? ORDER BY created_at DESC LIMIT 500").bind(status).all()
      : await env.DB.prepare("SELECT * FROM managed_subscriptions ORDER BY created_at DESC LIMIT 500").all();
    return json({ subscriptions: result.results || [] });
  }
  if (request.method === "POST" && path === "/api/subscriptions") {
    const body = await readBody(request);
    const name = cleanString(body.customer_name,120), email = cleanString(body.customer_email,254).toLowerCase();
    const institution = cleanString(body.institution_name,180), product = cleanString(body.product_key,30);
    const tier = cleanString(body.plan_tier,20), months = Number(body.term_months);
    const reference = cleanString(body.bank_transaction_reference,100), depositDate = cleanString(body.deposit_date,10);
    const notes = cleanString(body.internal_notes,1000), amount = PRICES[tier + ":" + months];
    const parsed = new Date(depositDate + "T00:00:00Z");
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(depositDate) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0,10) === depositDate;
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !PRODUCTS[product] || !amount || !reference || !validDate)
      return json({ error: "Check customer, email, product, plan, term, deposit date and transaction reference." },400);
    const id = crypto.randomUUID();
    try {
      const createRecord = env.DB.prepare(`INSERT INTO managed_subscriptions
        (id,customer_name,customer_email,institution_name,product_key,plan_tier,term_months,amount_bdt,bank_transaction_reference,deposit_date,internal_notes,created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id,name,email,institution||null,product,tier,months,amount,reference,depositDate,notes||null,actor);
      const createAudit = env.DB.prepare(`INSERT INTO subscription_admin_audit
        (id,subscription_id,actor_email,action,reason) VALUES (?,?,?,?,?)`)
        .bind(crypto.randomUUID(),id,actor,"created","Payment recorded; verification pending.");
      await env.DB.batch([createRecord,createAudit]);
      return json({ id,status:"pending_verification",amount_bdt:amount },201);
    } catch (error) {
      if (String(error).includes("UNIQUE")) return json({ error:"This bank transaction reference is already registered." },409);
      throw error;
    }
  }
  if (request.method === "GET" && path === "/api/access-requests") {
    const result = await env.DB.prepare("SELECT * FROM pro_access_requests ORDER BY created_at DESC LIMIT 500").all();
    return json({ requests: result.results || [] });
  }
  if (request.method === "POST" && path === "/api/access-requests") {
    const body = await readBody(request);
    const name = cleanString(body.customer_name,120), email = cleanString(body.customer_email,254).toLowerCase();
    const institution = cleanString(body.institution_name,180), product = cleanString(body.product_key,30);
    const tier = cleanString(body.plan_tier,20), months = Number(body.term_months), note = cleanString(body.note,500);
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !PRODUCTS[product] ||
        !["pro","enterprise"].includes(tier) || ![6,12].includes(months))
      return json({error:"Enter a valid customer, email, product, plan and 6- or 12-month term."},400);
    const id = crypto.randomUUID();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO pro_access_requests (id,customer_name,customer_email,institution_name,product_key,plan_tier,term_months,decision_note,created_by) VALUES (?,?,?,?,?,?,?,?,?)")
        .bind(id,name,email,institution||null,product,tier,months,note||null,actor),
      env.DB.prepare("INSERT INTO pro_access_audit (id,request_id,actor_email,action,reason) VALUES (?,?,?,?,?)")
        .bind(crypto.randomUUID(),id,actor,"created",note||"Manual Pro access request created by administrator.")
    ]);
    return json({success:true,id,status:"pending"},201);
  }
  const accessMatch = path.match(/^\/api\/access-requests\/([0-9a-f-]+)\/(approve|reject|revoke)$/i);
  if (request.method === "POST" && accessMatch) {
    const [,id,action] = accessMatch, body = await readBody(request), reason = cleanString(body.reason,500);
    const current = await env.DB.prepare("SELECT * FROM pro_access_requests WHERE id=?").bind(id).first();
    if (!current) return json({error:"Pro access request not found."},404);
    if (action === "approve" && current.status !== "pending") return json({error:"Only pending requests can be approved."},409);
    if (action === "reject" && current.status !== "pending") return json({error:"Only pending requests can be rejected."},409);
    if (action === "revoke" && current.status !== "approved") return json({error:"Only approved requests can be revoked."},409);
    if (action !== "approve" && !reason) return json({error:"A reason is required."},400);
    const now = new Date().toISOString(), today = now.slice(0,10);
    const start = action === "approve" ? today : null;
    const end = action === "approve" ? addMonthsClamped(today,current.term_months) : null;
    const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "revoked";
    const update = env.DB.prepare("UPDATE pro_access_requests SET status=?,starts_at=?,expires_at=?,decision_by=?,decision_at=?,decision_note=?,updated_at=? WHERE id=? AND status=?")
      .bind(status,start,end,actor,now,reason||"Approved by administrator.",now,id,current.status);
    const audit = env.DB.prepare("INSERT INTO pro_access_audit (id,request_id,actor_email,action,reason) VALUES (?,?,?,?,?)")
      .bind(crypto.randomUUID(),id,actor,status,reason||"Administrator approved Pro access.");
    const results = await env.DB.batch([update,audit]);
    if (!results[0]?.meta?.changes) return json({error:"Request status changed; refresh and retry."},409);
    return json({success:true,id,status,starts_at:start,expires_at:end});
  }
  const auditMatch = path.match(/^\/api\/subscriptions\/([0-9a-f-]+)\/audit$/i);
  if (request.method === "GET" && auditMatch) {
    const events = await env.DB.prepare("SELECT actor_email,action,reason,created_at FROM subscription_admin_audit WHERE subscription_id=? ORDER BY created_at DESC")
      .bind(auditMatch[1]).all();
    return json({ events:events.results||[] });
  }
  const match = path.match(/^\/api\/subscriptions\/([0-9a-f-]+)\/(verify|reject|provision|reverse)$/i);
  if (request.method === "POST" && match) {
    const [,id,action] = match, body = await readBody(request), reason = cleanString(body.reason,500);
    const current = await env.DB.prepare("SELECT * FROM managed_subscriptions WHERE id=?").bind(id).first();
    if (!current) return json({ error:"Subscription record not found." },404);
    const now = new Date().toISOString();
    if (action === "verify") {
      if (current.payment_status !== "pending_verification") return json({error:"Only pending payments can be verified."},409);
      const start = now.slice(0,10), end = addMonthsClamped(start,current.term_months);
      const transition = env.DB.prepare(`UPDATE managed_subscriptions SET payment_status='verified',activation_status='provisioning_required',
        verified_by=?,verified_at=?,subscription_start=?,subscription_end=?,updated_at=?
        WHERE id=? AND payment_status='pending_verification'`)
        .bind(actor,now,start,end,now,id);
      const committed = await mutateWithAudit(env.DB,transition,id,actor,"payment_verified",reason||"Bank credit independently verified.");
      if (!committed) return json({error:"Payment status changed before verification completed. Refresh the register."},409);
    } else if (action === "reject") {
      if (current.payment_status !== "pending_verification") return json({error:"Only pending payments can be rejected."},409);
      if (!reason) return json({error:"A rejection reason is required."},400);
      const transition = env.DB.prepare("UPDATE managed_subscriptions SET payment_status='rejected',updated_at=? WHERE id=? AND payment_status='pending_verification'").bind(now,id);
      const committed = await mutateWithAudit(env.DB,transition,id,actor,"payment_rejected",reason);
      if (!committed) return json({error:"Payment status changed before rejection completed. Refresh the register."},409);
    } else if (action === "provision") {
      if (current.payment_status !== "verified" || current.activation_status !== "provisioning_required")
        return json({error:"Only verified subscriptions awaiting provisioning can be marked provisioned."},409);
      const transition = env.DB.prepare(`UPDATE managed_subscriptions SET activation_status='provisioned',access_provisioned_by=?,
        access_provisioned_at=?,updated_at=? WHERE id=? AND payment_status='verified' AND activation_status='provisioning_required'`).bind(actor,now,now,id);
      const committed = await mutateWithAudit(env.DB,transition,id,actor,"access_provisioned",reason||"Administrator confirmed access provisioning.");
      if (!committed) return json({error:"Activation status changed before provisioning was recorded. Refresh the register."},409);
    } else if (action === "reverse") {
      if (current.payment_status !== "verified") return json({error:"Only verified payments can be marked reversed."},409);
      if (!reason) return json({error:"A reversal reason is required."},400);
      const transition = env.DB.prepare("UPDATE managed_subscriptions SET payment_status='reversed',activation_status='suspended',updated_at=? WHERE id=? AND payment_status='verified'").bind(now,id);
      const committed = await mutateWithAudit(env.DB,transition,id,actor,"payment_reversed",reason);
      if (!committed) return json({error:"Payment status changed before reversal completed. Refresh the register."},409);
    }
    return json({success:true,id,action});
  }
  return json({error:"Not found."},404);
}
async function submitPublicPayment(request, env) {
  // Resolve CORS before touching D1 so browser preflight remains healthy even
  // when the staging database binding is temporarily unavailable.
  const origin = request.headers.get("Origin") || "";
  const allowedOrigins = new Set(["https://regtechnexusai.com", "https://www.regtechnexusai.com"]);
  if (!allowedOrigins.has(origin)) return json({ error: "Origin not permitted." }, 403);
  const cors = { "access-control-allow-origin": origin, "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "Content-Type", "access-control-max-age": "600", "vary": "Origin" };
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405, cors);
  if (!env.DB) return json({ error: "Payment service is temporarily unavailable." }, 503, cors);

  let body;
  try {
    body = await readBody(request);
  } catch {
    return json({ error: "Invalid payment submission. Please check the submitted details." }, 400, cors);
  }
  if (cleanString(body.website, 200)) return json({ success: true, status: "received" }, 202, cors);

  const name = cleanString(body.customer_name, 120);
  const email = cleanString(body.customer_email, 254).toLowerCase();
  const institution = cleanString(body.institution_name, 180);
  const product = cleanString(body.product_key, 30);
  const tier = cleanString(body.plan_tier, 20);
  const months = Number(body.term_months);
  const reference = cleanString(body.bank_transaction_reference, 100);
  const depositDate = cleanString(body.deposit_date, 10);
  const parsed = new Date(depositDate + "T00:00:00Z");
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(depositDate) && !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0,10) === depositDate;
  const amount = PRICES[tier + ":" + months];
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !PRODUCTS[product] || !amount || !reference || !validDate)
    return json({ error: "Please check your name, email, selected plan, deposit date and transaction reference." }, 400, cors);

  const id = crypto.randomUUID();
  try {
    const createRecord = env.DB.prepare(`INSERT INTO managed_subscriptions
      (id,customer_name,customer_email,institution_name,product_key,plan_tier,term_months,amount_bdt,bank_transaction_reference,deposit_date,internal_notes,created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id,name,email,institution||null,product,tier,months,amount,reference,depositDate,null,"customer_portal");
    const createAudit = env.DB.prepare(`INSERT INTO subscription_admin_audit
      (id,subscription_id,actor_email,action,reason) VALUES (?,?,?,?,?)`)
      .bind(crypto.randomUUID(),id,email,"created","Customer submitted bank-transfer payment request; pending independent verification.");
    await env.DB.batch([createRecord, createAudit]);
    return json({ success: true, id, status: "pending_verification", amount_bdt: amount }, 201, cors);
  } catch (error) {
    if (String(error).toUpperCase().includes("UNIQUE")) return json({ error: "This transaction reference has already been submitted." }, 409, cors);
    // D1/runtime failures are service errors, not malformed customer input.
    return json({ error: "Payment service is temporarily unavailable. Please try again later." }, 503, cors);
  }
}

export default {
  async fetch(request, env) {
    let customerResponse;
    try { customerResponse = await handleCustomerRequest(request, env); }
    catch { return json({ error: "Customer identity service is temporarily unavailable." }, 503); }
    if (customerResponse) return customerResponse;
    const url = new URL(request.url), path = url.pathname;
    if (request.method !== "GET" && request.method !== "POST" && path.startsWith("/auth/"))
      return json({error:"Method not allowed."},405);
    if (path === "/public/payment-requests") return submitPublicPayment(request,env);
    if (path === "/auth/owner-sub-bootstrap" && request.method === "GET") return startOwnerSubBootstrap(request,env);
    if (path === "/auth/login" && request.method === "GET") return startLogin(request,env);
    if (path === "/auth/callback" && request.method === "GET") return finishLogin(request,env);
    if (path === "/auth/logout" && request.method === "POST") {
      const session = await getSession(request,env);
      if (session) return logout(request,env,session);
      const headers = new Headers({ "cache-control": "no-store" });
      headers.append("set-cookie", clearCookie("__Host-rtn_admin"));
      headers.append("set-cookie", clearCookie("__Host-rtn_csrf", false));
      return new Response(null, { status: 204, headers });
    }
    const session = await getSession(request,env);
    if (!session) {
      if (path.startsWith("/api/")) return json({error:"Authentication required."},401);
      if (path === "/") return new Response(
        '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Owner sign-in</title><body style="font:16px Arial;max-width:520px;margin:12vh auto;padding:24px;color:#18344f"><h1>RegTech Nexus AI</h1><h2>Pro Subscription Manager</h2><p>Owner authentication is required.</p><a href="/auth/login">Continue with Google</a></body></html>',
        {status:200,headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","content-security-policy":"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
      return new Response("Authentication required.",{status:401,headers:{"cache-control":"no-store"}});
    }
    if (path.startsWith("/api/")) {
      if (request.method !== "GET" && request.method !== "POST") return json({error:"Method not allowed."},405);
      if (request.method === "POST" && !await requireCsrf(request,session)) return json({error:"CSRF validation failed."},403);
      try { return await handleApi(request,env,session.owner_email); }
      catch { return json({error:"Subscription manager service error."},500); }
    }
    if (path !== "/" || !env.ASSETS) return new Response("Not found.",{status:404});
    // Fetch the canonical root through the Assets binding. Requesting /index.html\n    // can be canonicalised back to / by Cloudflare Assets, causing a 307 loop.\n    const response = await env.ASSETS.fetch(new Request(url,request));
    const headers = new Headers(response.headers);
    headers.set("cache-control","no-store");
    headers.set("content-security-policy","default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'; object-src 'none'");
    headers.set("x-content-type-options","nosniff"); headers.set("referrer-policy","no-referrer");
    return new Response(response.body,{status:response.status,headers});
  }
};
