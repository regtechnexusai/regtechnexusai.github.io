const SESSION_TTL = 8 * 60 * 60;
const STATE_TTL = 10 * 60;
const ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
    ...headers
  }});
}
function redirect(url, headers = {}) {
  return new Response(null, { status: 302, headers: {
    location: url, "cache-control": "no-store", "referrer-policy": "no-referrer", ...headers
  }});
}
function b64url(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}
function randomToken(size = 32) {
  const bytes = new Uint8Array(size);
  crypto.getRandomValues(bytes);
  return b64url(bytes);
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function parseCookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  const item = raw.split(";").map(x => x.trim()).find(x => x.startsWith(name + "="));
  return item ? decodeURIComponent(item.slice(name.length + 1)) : "";
}
function cookie(name, value, maxAge, httpOnly = true) {
  return `${name}=${encodeURIComponent(value)}; Path=/; Secure; SameSite=Lax; Max-Age=${maxAge}${httpOnly ? "; HttpOnly" : ""}`;
}
function clearCookie(name, httpOnly = true) {
  return cookie(name, "", 0, httpOnly);
}
function allowedOrigins(env) {
  return String(env.ALLOWED_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);
}
function safeReturnOrigin(value, env) {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:" || !allowedOrigins(env).includes(u.origin)) return "";
    return u.origin;
  } catch { return ""; }
}
function decodeJwtPart(part) {
  const normalized = part.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - part.length % 4) % 4);
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(normalized), c => c.charCodeAt(0))));
}
async function verifyGoogleIdToken(token, env, nonce) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new Error("invalid_token");
  const header = decodeJwtPart(parts[0]), claims = decodeJwtPart(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("invalid_token");
  const response = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!response.ok) throw new Error("jwks_unavailable");
  const jwks = await response.json();
  const jwk = (jwks.keys || []).find(k => k.kid === header.kid);
  if (!jwk) throw new Error("unknown_key");
  const key = await crypto.subtle.importKey("jwk", jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signature = parts[2].replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - parts[2].length % 4) % 4);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key,
    Uint8Array.from(atob(signature), c => c.charCodeAt(0)),
    new TextEncoder().encode(parts[0] + "." + parts[1]));
  const now = Math.floor(Date.now() / 1000);
  if (!valid || !ISSUERS.has(claims.iss) || claims.aud !== env.GOOGLE_CLIENT_ID ||
      !claims.exp || claims.exp <= now || (claims.iat && claims.iat > now + 60) ||
      claims.nonce !== nonce || claims.email_verified !== true || !claims.sub || !claims.email) {
    throw new Error("invalid_claims");
  }
  return {
    google_sub: String(claims.sub),
    email: String(claims.email).trim().toLowerCase(),
    name: ""
  };
}
function configured(env) {
  return Boolean(env.DB && env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.PUBLIC_BASE_URL &&
    allowedOrigins(env).length);
}
async function startLogin(request, env) {
  if (!configured(env)) return json({ error: "Customer sign-in is not configured." }, 503);
  const url = new URL(request.url);
  const returnOrigin = safeReturnOrigin(url.searchParams.get("return_to") || "", env);
  if (!returnOrigin) return json({ error: "Return origin is not allowed." }, 400);
  const state = randomToken(), nonce = randomToken(), verifier = randomToken(48);
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
  const stateHash = await sha256(state);
  await env.DB.prepare("DELETE FROM customer_oauth_states WHERE created_at < datetime('now','-15 minutes')").run();
  await env.DB.prepare("INSERT INTO customer_oauth_states (state_hash,nonce,code_verifier,return_origin) VALUES (?,?,?,?)")
    .bind(stateHash, nonce, verifier, returnOrigin).run();
  const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  auth.search = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: env.PUBLIC_BASE_URL.replace(/\/$/, "") + "/auth/callback",
    response_type: "code", scope: "openid email", state, nonce,
    code_challenge: challenge, code_challenge_method: "S256", prompt: "select_account"
  }).toString();
  return redirect(auth.toString());
}
async function finishLogin(request, env) {
  const url = new URL(request.url);
  const state = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  if (!state || !code || url.searchParams.has("error")) return json({ error: "Google sign-in was not completed." }, 400);
  const stateHash = await sha256(state);
  const saved = await env.DB.prepare("SELECT * FROM customer_oauth_states WHERE state_hash=?").bind(stateHash).first();
  if (!saved || Date.now() - Date.parse(saved.created_at) > STATE_TTL * 1000) {
    return json({ error: "Login state expired. Please try again." }, 400);
  }
  // Consume state before exchanging the authorization code to prevent replay.
  await env.DB.prepare("DELETE FROM customer_oauth_states WHERE state_hash=?").bind(stateHash).run();
  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: env.PUBLIC_BASE_URL.replace(/\/$/, "") + "/auth/callback",
      grant_type: "authorization_code", code_verifier: saved.code_verifier
    })
  });
  if (!tokenResponse.ok) return json({ error: "Google sign-in could not be verified." }, 401);
  const tokens = await tokenResponse.json();
  try {
    const identity = await verifyGoogleIdToken(tokens.id_token, env, saved.nonce);
    const now = new Date();
    const expires = new Date(now.getTime() + SESSION_TTL * 1000).toISOString();
    const sessionToken = randomToken(32);
    const csrfToken = randomToken(32);
    await env.DB.prepare(`INSERT INTO customer_sessions
      (id,token_hash,csrf_hash,google_sub,email,display_name,created_at,last_seen_at,expires_at)
      VALUES (?,?,?,?,?,?,?,?,?)`)
      .bind(crypto.randomUUID(), await sha256(sessionToken), await sha256(csrfToken), identity.google_sub, identity.email,
        identity.name, now.toISOString(), now.toISOString(), expires).run();
    await env.DB.prepare("INSERT INTO customer_auth_events (id,event_type,email,created_at) VALUES (?,?,?,?)")
      .bind(crypto.randomUUID(), "login_succeeded", identity.email, now.toISOString()).run();
    const headers = new Headers();
    headers.append("set-cookie", cookie("__Host-rtn_customer", sessionToken, SESSION_TTL, true));
    headers.append("set-cookie", cookie("__Host-rtn_customer_csrf", csrfToken, SESSION_TTL, false));
    return redirect(saved.return_origin + "/?customer_login=success", headers);
  } catch {
    await env.DB.prepare("INSERT INTO customer_auth_events (id,event_type,created_at) VALUES (?,?,?)")
      .bind(crypto.randomUUID(), "login_denied", new Date().toISOString()).run();
    return json({ error: "Google identity verification failed." }, 401);
  }
}
async function getSession(request, env) {
  const token = parseCookie(request, "__Host-rtn_customer");
  if (!token) return null;
  const hash = await sha256(token);
  const row = await env.DB.prepare("SELECT * FROM customer_sessions WHERE token_hash=? AND revoked_at IS NULL")
    .bind(hash).first();
  if (!row) return null;
  const now = Date.now(), expires = Date.parse(row.expires_at), last = Date.parse(row.last_seen_at);
  if (!Number.isFinite(expires) || expires <= now || !Number.isFinite(last) || now - last > 30 * 60 * 1000) {
    await env.DB.prepare("UPDATE customer_sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL")
      .bind(new Date().toISOString(), row.id).run();
    return null;
  }
  await env.DB.prepare("UPDATE customer_sessions SET last_seen_at=? WHERE id=?")
    .bind(new Date().toISOString(), row.id).run();
  return row;
}
function cors(request, env) {
  const origin = request.headers.get("Origin") || "";
  if (!allowedOrigins(env).includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-credentials": "true",
    "vary": "Origin"
  };
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url), path = url.pathname;
    if (!configured(env)) return json({ error: "Customer sign-in service is not configured." }, 503);
    if (path === "/health" && request.method === "GET") return json({ ok: true, service: "customer-auth" });
    if (path === "/auth/login" && request.method === "GET") return startLogin(request, env);
    if (path === "/auth/callback" && request.method === "GET") return finishLogin(request, env);
    if ((path === "/api/session" || path === "/api/logout") && request.method === "OPTIONS") {
      const headers = cors(request, env);
      if (!headers["access-control-allow-origin"]) return new Response(null, { status: 403 });
      return new Response(null, { status: 204, headers: {
        ...headers, "access-control-allow-methods": "GET,POST,OPTIONS",
        "access-control-allow-headers": "content-type,x-csrf-token", "access-control-max-age": "600"
      }});
    }
    if (path === "/api/session" && request.method === "GET") {
      const headers = cors(request, env);
      if (!headers["access-control-allow-origin"]) return json({ error: "Origin not allowed." }, 403);
      const session = await getSession(request, env);
      return json(session ? { authenticated: true, email: session.email, name: session.display_name, csrf_token: parseCookie(request, "__Host-rtn_customer_csrf") } :
        { authenticated: false }, 200, headers);
    }
    if (path === "/api/logout" && request.method === "POST") {
      const corsHeaders = cors(request, env);
      if (!corsHeaders["access-control-allow-origin"]) return json({ error: "Origin not allowed." }, 403);
      const csrfCookie = parseCookie(request, "__Host-rtn_customer_csrf");
      const csrfHeader = request.headers.get("X-CSRF-Token") || "";
      if (!csrfCookie || !csrfHeader || csrfCookie !== csrfHeader) return json({ error: "CSRF validation failed." }, 403, corsHeaders);
      const session = await getSession(request, env);
      if (session && (await sha256(csrfCookie)) !== session.csrf_hash) return json({ error: "CSRF validation failed." }, 403, corsHeaders);
      const headers = new Headers({ ...corsHeaders, "cache-control": "no-store" });
      if (session) {
        await env.DB.prepare("UPDATE customer_sessions SET revoked_at=? WHERE id=? AND revoked_at IS NULL")
          .bind(new Date().toISOString(), session.id).run();
        await env.DB.prepare("INSERT INTO customer_auth_events (id,event_type,email,created_at) VALUES (?,?,?,?)")
          .bind(crypto.randomUUID(), "logout", session.email, new Date().toISOString()).run();
      }
      headers.append("set-cookie", clearCookie("__Host-rtn_customer"));
      headers.append("set-cookie", clearCookie("__Host-rtn_customer_csrf", false));
      return new Response(null, { status: 204, headers });
    }
    return json({ error: "Not found." }, 404);
  }
};
