const ALLOWED_PRODUCTS = new Set(["icms_pro", "mdceo_pro"]);
const MAX_CLOCK_SKEW_SECONDS = 60;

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

function hex(bytes) {
  return [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join("");
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value)));
}

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i++) mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return mismatch === 0;
}

async function authorised(request, rawBody, secret) {
  if (!secret) return false;
  const timestamp = request.headers.get("x-rtn-timestamp") || "";
  const signature = request.headers.get("x-rtn-signature") || "";
  if (!/^\d{10}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(signature)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > MAX_CLOCK_SKEW_SECONDS) return false;
  const expected = await hmac(secret, timestamp + "." + rawBody);
  return constantTimeEqual(signature, expected);
}

export async function handleRequest(request, env) {
  const url = new URL(request.url);
  if (request.method !== "POST" || url.pathname !== "/internal/entitlements/check") {
    return json({ error: "Not found." }, 404);
  }
  if (!env.DB || !env.ENTITLEMENT_ADAPTER_SECRET) {
    return json({ error: "Entitlement adapter is not configured." }, 503);
  }

  const rawBody = await request.text();
  if (rawBody.length > 4096) return json({ error: "Request too large." }, 413);
  if (!await authorised(request, rawBody, env.ENTITLEMENT_ADAPTER_SECRET)) {
    return json({ error: "Unauthorised service request." }, 401);
  }

  let body;
  try { body = JSON.parse(rawBody); } catch { return json({ error: "Invalid JSON." }, 400); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request body." }, 400);
  const googleSub = typeof body.google_sub === "string" ? body.google_sub : "";
  const productKey = body.product_key;
  if (!googleSub || googleSub.length > 255 || /\\s/.test(googleSub) || !ALLOWED_PRODUCTS.has(productKey)) {
    return json({ error: "Invalid entitlement lookup." }, 400);
  }

  // Reuse the existing owner-managed subscription ledger. This adapter is
  // strictly read-only and creates no duplicate entitlement/payment records.
  let row;
  try {
    row = await env.DB.prepare(`
      SELECT s.plan_tier, s.subscription_end
      FROM managed_subscriptions AS s
      INNER JOIN customer_google_identity_links AS identity_link
        ON lower(s.customer_email) = lower(identity_link.customer_email)
      WHERE identity_link.google_sub = ?
        AND s.product_key = ?
        AND s.payment_status = 'verified'
        AND s.activation_status = 'provisioned'
        AND s.subscription_start IS NOT NULL
        AND s.subscription_end IS NOT NULL
        AND date(s.subscription_start) <= date('now')
        AND date(s.subscription_end) >= date('now')
      ORDER BY date(s.subscription_end) DESC, s.created_at DESC
      LIMIT 1
    `).bind(googleSub, productKey).first();
  } catch {
    return json({ error: "Entitlement lookup unavailable; access is not granted." }, 503);
  }

  if (!row) return json({ active: false, product_key: productKey, reason: "no_current_verified_provisioned_subscription" });
  return json({
    active: true,
    product_key: productKey,
    plan_tier: row.plan_tier,
    valid_until: row.subscription_end
  });
}

export default { fetch: handleRequest };
