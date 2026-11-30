const PRICES = {
  "pro:6": 6000,
  "pro:12": 10000,
  "enterprise:6": 55000,
  "enterprise:12": 100000
};
const PRODUCTS = {
  icms_pro: "ICMS Toolkit Pro",
  mdceo_pro: "MD/CEO KPI Calculator Pro"
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer"
    }
  });
}
function base64UrlToBytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, c => c.charCodeAt(0));
}
function decodePart(value) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value)));
}
async function verifyAccessJwt(request, env) {
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) throw new Error("Cloudflare Access authentication required.");
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.ADMIN_EMAILS) {
    throw new Error("Administrator authentication is not configured.");
  }
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid access token.");
  const header = decodePart(parts[0]);
  const claims = decodePart(parts[1]);
  if (header.alg !== "RS256" || !header.kid) throw new Error("Unsupported access token.");
  const issuer = env.ACCESS_TEAM_DOMAIN.replace(/\/$/, "");
  if (claims.iss !== issuer) throw new Error("Invalid token issuer.");
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(env.ACCESS_AUD)) throw new Error("Invalid access audience.");
  const now = Math.floor(Date.now() / 1000);
  if (!claims.exp || claims.exp <= now || (claims.nbf && claims.nbf > now + 60)) {
    throw new Error("Access token expired or not yet valid.");
  }
  const response = await fetch(issuer + "/cdn-cgi/access/certs", { cf: { cacheTtl: 300 } });
  if (!response.ok) throw new Error("Unable to verify administrator identity.");
  const jwks = await response.json();
  const jwk = (jwks.keys || []).find(key => key.kid === header.kid);
  if (!jwk) throw new Error("Access signing key not found.");
  const publicKey = await crypto.subtle.importKey(
    "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5", publicKey,
    base64UrlToBytes(parts[2]),
    new TextEncoder().encode(parts[0] + "." + parts[1])
  );
  if (!valid) throw new Error("Invalid access token signature.");
  const email = String(claims.email || "").trim().toLowerCase();
  const admins = env.ADMIN_EMAILS.split(",").map(x => x.trim().toLowerCase()).filter(Boolean);
  if (!email || !admins.includes(email)) throw new Error("Administrator access denied.");
  return email;
}
function addMonthsClamped(isoDate, months) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const targetMonthIndex = month - 1 + months;
  const targetYear = year + Math.floor(targetMonthIndex / 12);
  const targetMonth = targetMonthIndex % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(day, lastDay))).toISOString().slice(0, 10);
}
async function audit(db, id, actor, action, reason = null) {
  await db.prepare(
    "INSERT INTO subscription_admin_audit (id, subscription_id, actor_email, action, reason) VALUES (?, ?, ?, ?, ?)"
  ).bind(crypto.randomUUID(), id, actor, action, reason).run();
}
async function readBody(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 16384) throw new Error("Request body too large.");
  const body = await request.json();
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid request body.");
  return body;
}
function cleanString(value, max = 200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
async function handleApi(request, env, actor) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!env.DB) return json({ error: "D1 database binding is not configured." }, 503);

  if (request.method === "GET" && path === "/api/summary") {
    const row = await env.DB.prepare(`
      SELECT COUNT(*) AS total,
        SUM(CASE WHEN payment_status='pending_verification' THEN 1 ELSE 0 END) AS pending,
        SUM(CASE WHEN payment_status='verified' THEN 1 ELSE 0 END) AS verified,
        SUM(CASE WHEN activation_status='provisioned' AND subscription_end >= date('now') THEN 1 ELSE 0 END) AS active,
        SUM(CASE WHEN activation_status='provisioned' AND subscription_end < date('now') THEN 1 ELSE 0 END) AS expired,
        SUM(CASE WHEN payment_status='verified' AND activation_status='provisioning_required' THEN 1 ELSE 0 END) AS to_provision
      FROM managed_subscriptions
    `).first();
    return json(row || {});
  }

  if (request.method === "GET" && path === "/api/subscriptions") {
    const status = url.searchParams.get("status");
    const allowed = ["pending_verification", "verified", "rejected", "reversed"];
    let query = `SELECT * FROM managed_subscriptions ORDER BY created_at DESC LIMIT 500`;
    let result;
    if (status && allowed.includes(status)) {
      result = await env.DB.prepare(
        "SELECT * FROM managed_subscriptions WHERE payment_status = ? ORDER BY created_at DESC LIMIT 500"
      ).bind(status).all();
    } else {
      result = await env.DB.prepare(query).all();
    }
    return json({ subscriptions: result.results || [] });
  }

  if (request.method === "POST" && path === "/api/subscriptions") {
    const body = await readBody(request);
    const customerName = cleanString(body.customer_name, 120);
    const customerEmail = cleanString(body.customer_email, 254).toLowerCase();
    const institution = cleanString(body.institution_name, 180);
    const product = cleanString(body.product_key, 30);
    const tier = cleanString(body.plan_tier, 20);
    const months = Number(body.term_months);
    const reference = cleanString(body.bank_transaction_reference, 100);
    const depositDate = cleanString(body.deposit_date, 10);
    const notes = cleanString(body.internal_notes, 1000);
    const amount = PRICES[tier + ":" + months];
    const parsedDepositDate = new Date(depositDate + "T00:00:00Z");
    const validDepositDate = /^\d{4}-\d{2}-\d{2}$/.test(depositDate) && !Number.isNaN(parsedDepositDate.getTime()) && parsedDepositDate.toISOString().slice(0, 10) === depositDate;
    if (!customerName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail) ||
        !PRODUCTS[product] || !amount || !reference ||
        !validDepositDate) {
      return json({ error: "Check customer, email, product, plan, term, deposit date and transaction reference." }, 400);
    }
    const id = crypto.randomUUID();
    try {
      await env.DB.prepare(`
        INSERT INTO managed_subscriptions
        (id, customer_name, customer_email, institution_name, product_key, plan_tier, term_months,
         amount_bdt, bank_transaction_reference, deposit_date, internal_notes, created_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).bind(id, customerName, customerEmail, institution || null, product, tier, months,
        amount, reference, depositDate, notes || null, actor).run();
      await audit(env.DB, id, actor, "created", "Payment recorded; verification pending.");
      return json({ id, status: "pending_verification", amount_bdt: amount }, 201);
    } catch (error) {
      if (String(error).includes("UNIQUE")) return json({ error: "This bank transaction reference is already registered." }, 409);
      throw error;
    }
  }

  const auditMatch = path.match(/^\/api\/subscriptions\/([0-9a-f-]+)\/audit$/i);
  if (request.method === "GET" && auditMatch) {
    const events = await env.DB.prepare("SELECT actor_email, action, reason, created_at FROM subscription_admin_audit WHERE subscription_id = ? ORDER BY created_at DESC").bind(auditMatch[1]).all();
    return json({ events: events.results || [] });
  }

  const match = path.match(/^\/api\/subscriptions\/([0-9a-f-]+)\/(verify|reject|provision|reverse)$/i);
  if (request.method === "POST" && match) {
    const [, id, action] = match;
    const body = await readBody(request);
    const reason = cleanString(body.reason, 500);
    const current = await env.DB.prepare("SELECT * FROM managed_subscriptions WHERE id = ?").bind(id).first();
    if (!current) return json({ error: "Subscription record not found." }, 404);
    const now = new Date().toISOString();
    if (action === "verify") {
      if (current.payment_status !== "pending_verification") return json({ error: "Only pending payments can be verified." }, 409);
      const start = new Date().toISOString().slice(0, 10);
      const end = addMonthsClamped(start, current.term_months);
      await env.DB.prepare(`
        UPDATE managed_subscriptions SET payment_status='verified', activation_status='provisioning_required',
          verified_by=?, verified_at=?, subscription_start=?, subscription_end=?, updated_at=? WHERE id=?
      `).bind(actor, now, start, end, now, id).run();
      await audit(env.DB, id, actor, "payment_verified", reason || "Bank credit independently verified.");
    } else if (action === "reject") {
      if (current.payment_status !== "pending_verification") return json({ error: "Only pending payments can be rejected." }, 409);
      if (!reason) return json({ error: "A rejection reason is required." }, 400);
      await env.DB.prepare("UPDATE managed_subscriptions SET payment_status='rejected', updated_at=? WHERE id=?")
        .bind(now, id).run();
      await audit(env.DB, id, actor, "payment_rejected", reason);
    } else if (action === "provision") {
      if (current.payment_status !== "verified" || current.activation_status !== "provisioning_required") {
        return json({ error: "Only verified subscriptions awaiting provisioning can be marked provisioned." }, 409);
      }
      await env.DB.prepare(`
        UPDATE managed_subscriptions SET activation_status='provisioned', access_provisioned_by=?,
          access_provisioned_at=?, updated_at=? WHERE id=?
      `).bind(actor, now, now, id).run();
      await audit(env.DB, id, actor, "access_provisioned", reason || "Administrator confirmed access provisioning.");
    } else if (action === "reverse") {
      if (current.payment_status !== "verified") return json({ error: "Only verified payments can be marked reversed." }, 409);
      if (!reason) return json({ error: "A reversal reason is required." }, 400);
      await env.DB.prepare(`
        UPDATE managed_subscriptions SET payment_status='reversed', activation_status='suspended', updated_at=? WHERE id=?
      `).bind(now, id).run();
      await audit(env.DB, id, actor, "payment_reversed", reason);
    }
    return json({ success: true, id, action });
  }
  return json({ error: "Not found." }, 404);
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      if (request.method !== "GET" && request.method !== "POST") {
        return json({ error: "Method not allowed." }, 405);
      }
      try {
        const actor = await verifyAccessJwt(request, env);
        return await handleApi(request, env, actor);
      } catch (error) {
        const message = String(error.message || error);
        const status = message.includes("required") || message.includes("denied") ||
          message.includes("expired") || message.includes("signature") ||
          message.includes("issuer") || message.includes("audience") ? 403 : 500;
        return json({ error: status === 403 ? message : "Subscription manager service error." }, status);
      }
    }
    if (!env.ASSETS) return new Response("Admin interface assets are not configured.", { status: 503 });
    return env.ASSETS.fetch(request);
  }
};
