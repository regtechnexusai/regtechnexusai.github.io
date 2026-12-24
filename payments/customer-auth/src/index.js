const SESSION_SECONDS = 8 * 60 * 60;
const IDLE_SECONDS = 30 * 60;
const STATE_SECONDS = 10 * 60;
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const PRODUCTS = new Set(["icms_pro", "mdceo_pro"]);

function json(data, status = 200, extra = {}) {
  const headers = new Headers({
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  });
  if (extra instanceof Headers) {
    const cookies = typeof extra.getSetCookie === "function" ? extra.getSetCookie() : [];
    extra.forEach((value, name) => {
      if (name.toLowerCase() !== "set-cookie") headers.set(name, value);
    });
    for (const value of cookies) headers.append("set-cookie", value);
    if (cookies.length === 0 && extra.has("set-cookie")) headers.append("set-cookie", extra.get("set-cookie"));
  } else {
    for (const [name, value] of Object.entries(extra)) headers.set(name, value);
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
async function beginLogin(env, testMode = false) {
  if (!configReady(env)) return json({ error: "Customer authentication staging is not configured." }, 503);
  let callback;
  try { callback = safeCallback(env); } catch { return json({ error: "Customer authentication callback configuration is invalid." }, 503); }
  const state = randomToken(), nonce = randomToken(), verifier = randomToken(48);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  await env.DB.prepare("DELETE FROM customer_oauth_states WHERE created_at < datetime('now','-15 minutes')").run();
  await env.DB.prepare("INSERT INTO customer_oauth_states (state_hash,nonce,code_verifier) VALUES (?,?,?)")
    .bind(await digest(state), nonce, verifier).run();
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID, redirect_uri: callback,
    response_type: "code", scope: "openid email", state, nonce,
    code_challenge: challenge, code_challenge_method: "S256",
    prompt: "select_account"
  }).toString();
  const headers = new Headers();
  headers.append("set-cookie", cookie("__Host-rtn_oauth_state", state, STATE_SECONDS, true));
  if (testMode) headers.append("set-cookie", cookie("__Host-rtn_customer_test", "1", STATE_SECONDS, true));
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
  const testMode = readCookie(request, "__Host-rtn_customer_test") === "1";
  const clearState = clearCookie("__Host-rtn_oauth_state", true);
  const clearTestMode = clearCookie("__Host-rtn_customer_test", true);
  if (!state || !browserState || state !== browserState || !code || url.searchParams.has("error")) {
    const headers = new Headers();
    headers.append("set-cookie", clearState);
    headers.append("set-cookie", clearTestMode);
    return json({ error: "Google sign-in state validation failed. Please restart sign-in." }, 400, headers);
  }
  const saved = await env.DB.prepare("DELETE FROM customer_oauth_states WHERE state_hash=? AND created_at >= datetime('now','-10 minutes') RETURNING nonce,code_verifier,created_at")
    .bind(await digest(state)).first();
  if (!saved) {
    const headers = new Headers();
    headers.append("set-cookie", clearState);
    headers.append("set-cookie", clearTestMode);
    return json({ error: "Login state expired or already used. Please try again." }, 400, headers);
  }
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: callback, grant_type: "authorization_code", code_verifier: saved.code_verifier
    })
  });
  if (!tokenResponse.ok) {
    await audit(env.DB, "login_denied", null, "code_exchange_failed");
    const headers = new Headers();
    headers.append("set-cookie", clearState);
    headers.append("set-cookie", clearTestMode);
    return json({ error: "Google sign-in could not be verified." }, 401, headers);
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
    headers.append("set-cookie", clearState);
    headers.append("set-cookie", cookie("__Host-rtn_customer", sessionToken, SESSION_SECONDS, true));
    headers.append("set-cookie", cookie("__Host-rtn_customer_csrf", csrfToken, SESSION_SECONDS, false));
    headers.append("set-cookie", clearTestMode);
    const destination = testMode
      ? new URL("/login-test?login=success", env.CUSTOMER_AUTH_ORIGIN).toString()
      : new URL("/", safeFrontendOrigin(env)).toString();
    return redirect(destination, headers);
  } catch (error) {
    const reason = ["email_already_linked", "identity_email_changed"].includes(error.message)
      ? error.message : "token_validation_failed";
    await audit(env.DB, "login_denied", null, reason);
    const headers = new Headers();
    headers.append("set-cookie", clearState);
    headers.append("set-cookie", clearTestMode);
    return json({ error: "This Google identity could not be linked to a customer account." }, 403, headers);
  }
}
async function getSession(request, env) {
  const token = readCookie(request, "__Host-rtn_customer");
  if (!token) return null;
  const row = await env.DB.prepare("SELECT s.id AS session_id,s.customer_id,s.csrf_hash,s.expires_at,s.last_seen_at,c.google_sub,c.email,c.display_name FROM customer_sessions s JOIN customer_identities c ON c.id=s.customer_id WHERE s.token_hash=? AND s.revoked_at IS NULL")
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
  let authOrigin;
  try { authOrigin = new URL(env.CUSTOMER_AUTH_ORIGIN).origin; } catch { return false; }
  return Boolean(origin && (origin === expectedOrigin || origin === authOrigin));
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
function loginTestHtml() {
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RegTech Nexus AI — Google Login Test</title><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer">
<style>
:root{color-scheme:light;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif;background:#f4f8fb;color:#14283d}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px}
main{width:min(100%,520px);background:#fff;border:1px solid #dce6ee;border-radius:20px;padding:32px;box-shadow:0 16px 48px #163b5512}
.brand{font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#087c83;font-weight:700}
h1{font-size:28px;margin:12px 0 8px}p{line-height:1.55;color:#52677a}
button,a.button{display:flex;width:100%;justify-content:center;align-items:center;gap:10px;padding:14px 18px;border-radius:10px;border:1px solid #cbd7e1;background:#fff;color:#17324b;font-weight:650;text-decoration:none;font-size:15px;margin-top:12px;cursor:pointer}
a.primary{background:#0956a8;color:#fff;border-color:#0956a8}
#status{margin-top:22px;padding:14px;border-radius:10px;background:#f1f6fa;overflow-wrap:anywhere}
small{display:block;margin-top:22px;color:#718295;line-height:1.5}
</style></head><body><main><div class="brand">RegTech Nexus AI</div><h1>Google Login Test</h1>
<p>This isolated staging page tests Google sign-in, the server-side session cookie, session lookup and logout. It does not change the main website.</p>
<a class="button primary" href="/auth/test-login">Continue with Google</a>
<button id="refresh" type="button">Check login status</button><button id="logout" type="button">Sign out</button>
<div id="status" role="status" aria-live="polite">Checking session…</div>
<small>Staging test only. No password or Google Client Secret is entered on this page. Do not use this page for production access.</small>
</main><script src="/login-test.js" defer></script></body></html>`,
  {status:200,headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store",
    "x-content-type-options":"nosniff","referrer-policy":"no-referrer",
    "content-security-policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"}});
}
function loginTestScript() {
  return new Response(`"use strict";
const statusNode=document.getElementById("status");
function csrfCookie(){const item=document.cookie.split(";").map(v=>v.trim()).find(v=>v.startsWith("__Host-rtn_customer_csrf="));return item?decodeURIComponent(item.slice(item.indexOf("=")+1)):"";}
async function refresh(){statusNode.textContent="Checking session…";try{const r=await fetch("/api/me",{credentials:"same-origin",cache:"no-store"});const data=await r.json();if(r.ok&&data.authenticated){statusNode.textContent="Signed in as "+(data.customer?.email||"verified Google account")+". Session is active on this staging Worker.";}else{statusNode.textContent="Not signed in. Use “Continue with Google” to start a fresh test.";}}catch{statusNode.textContent="Could not reach the staging session endpoint.";}}
document.getElementById("refresh").addEventListener("click",refresh);
document.getElementById("logout").addEventListener("click",async()=>{const csrf=csrfCookie();if(!csrf){statusNode.textContent="No active CSRF session token found. Refresh login status.";return;}try{const r=await fetch("/auth/logout",{method:"POST",credentials:"same-origin",headers:{"X-CSRF-Token":csrf}});if(r.status===204){statusNode.textContent="Signed out. The staging session was revoked.";return;}const data=await r.json().catch(()=>({}));statusNode.textContent=data.error||"Sign-out failed (HTTP "+r.status+").";}catch{statusNode.textContent="Could not reach the staging logout endpoint.";}});
refresh();`,{status:200,headers:{"content-type":"text/javascript; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff","referrer-policy":"no-referrer"}});
}
async function routeRequest(request, env) {
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === "/login-test") {
    return env.CUSTOMER_AUTH_TEST_PAGE_ENABLED === "true" ? loginTestHtml() : json({ error: "Not found." }, 404);
  }
  if (request.method === "GET" && url.pathname === "/login-test.js") {
    return env.CUSTOMER_AUTH_TEST_PAGE_ENABLED === "true" ? loginTestScript() : json({ error: "Not found." }, 404);
  }
  if (request.method === "GET" && url.pathname === "/auth/test-login") {
    return env.CUSTOMER_AUTH_TEST_PAGE_ENABLED === "true" ? beginLogin(env, true) : json({ error: "Not found." }, 404);
  }
  if (request.method === "GET" && url.pathname === "/health") {
    return json({ status: "ok", service: "customer-auth", mode: "staging-only", entitlement_enforcement: "not_configured" });
  }
  if (!env.DB) return json({ error: "Customer authentication database is not bound." }, 503);
  if (request.method === "GET" && url.pathname === "/auth/login") return beginLogin(env);
  if (request.method === "GET" && url.pathname === "/auth/callback") return finishLogin(request, env);
  if (request.method === "GET" && url.pathname === "/api/me") {
    const session = await getSession(request, env);
    return session ? json({ authenticated: true, customer: { google_sub: session.google_sub, email: session.email, display_name: session.display_name } })
      : json({ authenticated: false }, 401);
  }
  if (request.method === "POST" && url.pathname === "/auth/logout") {
    const session = await getSession(request, env);
    return session ? logout(request, env, session) : json({ error: "Authentication required." }, 401);
  }
  if (request.method === "GET" && url.pathname === "/api/entitlements") {
    const session = await getSession(request, env);
    if (!session) return json({ error: "Authentication required." }, 401);
    const product = url.searchParams.get("product_key");
    if (!PRODUCTS.has(product)) return json({ error: "Unsupported product." }, 400);
    if (!env.ENTITLEMENT_ADAPTER || !env.ENTITLEMENT_ADAPTER_SECRET) {
      return json({ error: "Product entitlement service is not connected; access is not granted." }, 503);
    }
    const body = JSON.stringify({ google_sub: session.google_sub, product_key: product });
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = await signEntitlementRequest(env.ENTITLEMENT_ADAPTER_SECRET, timestamp, body);
    const adapterResponse = await env.ENTITLEMENT_ADAPTER.fetch(new Request(
      "https://entitlement-adapter.internal/internal/entitlements/check",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-rtn-timestamp": timestamp,
          "x-rtn-signature": signature
        },
        body
      }
    ));
    if (!adapterResponse.ok) {
      return json({ error: "Entitlement verification is temporarily unavailable; access is not granted." }, 503);
    }
    const entitlement = await adapterResponse.json();
    if (entitlement.active !== true || entitlement.product_key !== product) {
      return json({ active: false, product_key: product });
    }
    return json({
      active: true,
      product_key: product,
      plan_tier: entitlement.plan_tier,
      valid_until: entitlement.valid_until
    });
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
  let authOrigin = "";
  try { authOrigin = new URL(env.CUSTOMER_AUTH_ORIGIN).origin; } catch {}
  if (origin !== allowed && origin !== authOrigin) return json({ error: "Origin is not allowed." }, 403);
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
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
    let authOrigin = "";
    try { authOrigin = new URL(env.CUSTOMER_AUTH_ORIGIN).origin; } catch {}
    if (origin !== allowed && origin !== authOrigin) return json({ error: "Origin is not allowed." }, 403);
    const requestedMethod = request.headers.get("Access-Control-Request-Method") || "";
    const requestedHeaders = (request.headers.get("Access-Control-Request-Headers") || "")
      .split(",").map(value => value.trim().toLowerCase()).filter(Boolean);
    if (!["GET", "POST"].includes(requestedMethod) ||
        requestedHeaders.some(value => !["content-type", "x-csrf-token"].includes(value))) {
      return json({ error: "CORS preflight request is not allowed." }, 403);
    }
    return new Response(null, { status: 204, headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Credentials": "true",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, X-CSRF-Token",
      "Access-Control-Max-Age": "600",
      "Vary": "Origin"
    }});
  }
  const response = await routeRequest(request, env);
  return corsResponse(request, env, response);
}
export default { fetch: handleRequest };
