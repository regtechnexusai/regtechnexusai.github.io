const PRODUCTS = new Set(["icms_pro", "mdceo_pro"]);
const ROLES = new Set(["owner", "editor", "viewer"]);
const TYPES = new Set(["obligation", "action", "evidence", "kpi_assessment", "submission"]);
const MAX_PAYLOAD = 20000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: {
    "content-type": "application/json; charset=utf-8", "cache-control": "no-store",
    "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
    "content-security-policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
  }});
}
function clean(value, max = 180) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}
async function body(request) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!/^application\\/json(?:\\s*;|$)/i.test(contentType)) throw new Error("invalid_body");
  const declaredLength = request.headers.get("Content-Length");
  if (declaredLength !== null && (!/^\\d+$/.test(declaredLength) || Number(declaredLength) > MAX_PAYLOAD))
    throw new Error("payload_too_large");
  if (!request.body) throw new Error("invalid_body");
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_PAYLOAD) {
        await reader.cancel();
        throw new Error("payload_too_large");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try { return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)); }
  catch { throw new Error("invalid_body"); }
}
function invalidBody(error) {
  return json({ error: error?.message === "payload_too_large"
    ? "Request body exceeds the 20 KB limit." : "Invalid request body." },
    error?.message === "payload_too_large" ? 413 : 400);
}
async function activeEntitlement(db, email, product) {
  if (!PRODUCTS.has(product)) return false;
  const today = new Date().toISOString().slice(0, 10);
  const row = await db.prepare(`
    SELECT 1 AS active FROM managed_subscriptions
    WHERE lower(customer_email)=? AND product_key=? AND payment_status='verified'
      AND activation_status='provisioned' AND subscription_start<=? AND subscription_end>=?
    UNION ALL
    SELECT 1 AS active FROM pro_access_requests
    WHERE lower(customer_email)=? AND product_key=? AND status='approved'
      AND starts_at<=? AND expires_at>=? LIMIT 1
  `).bind(email.toLowerCase(), product, today, today, email.toLowerCase(), product, today, today).first();
  return Boolean(row);
}
async function membership(db, workspaceId, email) {
  return db.prepare(`SELECT w.id,w.product_key,w.name,w.owner_email,m.role
    FROM pro_workspaces w JOIN pro_workspace_members m ON m.workspace_id=w.id
    WHERE w.id=? AND lower(m.member_email)=? AND w.status='active'`)
    .bind(workspaceId, email.toLowerCase()).first();
}
function audit(db, workspaceId, actor, action, objectType, objectId, details) {
  return db.prepare(`INSERT INTO pro_workspace_audit
    (id,workspace_id,actor_email,action,object_type,object_id,details_json)
    VALUES (?,?,?,?,?,?,?)`).bind(crypto.randomUUID(), workspaceId, actor,
      action, objectType, objectId || null, JSON.stringify(details || {}));
}
async function handleWorkspaceRequest(request, env, session, csrfValid) {
  const url = new URL(request.url), path = url.pathname;
  if (!path.startsWith("/api/pro-workspaces")) return null;
  if (!env.DB) return json({ error: "Workspace service unavailable." }, 503);
  if (!session) return json({ error: "Customer authentication required." }, 401);
  const email = String(session.customer_email || "").toLowerCase();
  if (request.method !== "GET" && !await csrfValid(request, session))
    return json({ error: "CSRF validation failed." }, 403);

  if (path === "/api/pro-workspaces" && request.method === "POST") {
    let input; try { input = await body(request); } catch (error) { return invalidBody(error); }
    const product = clean(input.product_key, 30), name = clean(input.name, 120);
    if (!PRODUCTS.has(product) || !name) return json({error:"A valid product and workspace name are required."},400);
    if (!await activeEntitlement(env.DB, email, product)) return json({error:"An active entitlement for this product is required."},403);
    const id = crypto.randomUUID();
    const statements = [
      env.DB.prepare("INSERT INTO pro_workspaces (id,product_key,name,owner_email) VALUES (?,?,?,?)").bind(id,product,name,email),
      env.DB.prepare("INSERT INTO pro_workspace_members (id,workspace_id,member_email,role) VALUES (?,?,?,'owner')").bind(crypto.randomUUID(),id,email),
      audit(env.DB,id,email,"workspace_created","workspace",id,{product_key:product,name})
    ];
    try { await env.DB.batch(statements); }
    catch { return json({error:"Workspace could not be created."},409); }
    return json({id,product_key:product,name,role:"owner"},201);
  }

  if (path === "/api/pro-workspaces" && request.method === "GET") {
    const product = clean(url.searchParams.get("product_key"),30);
    if (!PRODUCTS.has(product)) return json({error:"A valid product_key is required."},400);
    const rows = await env.DB.prepare(`SELECT w.id,w.product_key,w.name,w.owner_email,m.role,w.created_at
      FROM pro_workspaces w JOIN pro_workspace_members m ON m.workspace_id=w.id
      WHERE lower(m.member_email)=? AND w.product_key=? AND w.status='active'
      ORDER BY w.created_at DESC`).bind(email,product).all();
    const workspaces = [];
    for (const row of rows.results || []) {
      if (await activeEntitlement(env.DB,row.owner_email,row.product_key)) workspaces.push(row);
    }
    const canCreateWorkspace = await activeEntitlement(env.DB, email, product);
    return json({workspaces, can_create_workspace: canCreateWorkspace});
  }

  const match = path.match(/^\/api\/pro-workspaces\/([0-9a-f-]+)(?:\/(members|records|audit)(?:\/([0-9a-f-]+))?)?$/i);
  if (!match) return json({error:"Not found."},404);
  const [, workspaceId, resource, resourceId] = match;
  const ws = await membership(env.DB,workspaceId,email);
  if (!ws) return json({error:"Workspace not found."},404);
  if (!await activeEntitlement(env.DB,ws.owner_email,ws.product_key))
    return json({error:"The workspace owner's product entitlement is inactive."},403);

  if (!resource && request.method === "GET") return json({workspace:ws});
  if (resource === "audit" && request.method === "GET") {
    if (ws.role !== "owner") return json({error:"Workspace owner role required."},403);
    const events = await env.DB.prepare("SELECT actor_email,action,object_type,object_id,details_json,created_at FROM pro_workspace_audit WHERE workspace_id=? ORDER BY created_at DESC LIMIT 200")
      .bind(workspaceId).all();
    return json({events:events.results||[]});
  }

  if (resource === "members" && request.method === "GET") {
    const rows = await env.DB.prepare("SELECT member_email,role,created_at FROM pro_workspace_members WHERE workspace_id=? ORDER BY created_at")
      .bind(workspaceId).all();
    return json({members:rows.results||[]});
  }
  if (resource === "members" && request.method === "POST") {
    if (ws.role !== "owner") return json({error:"Workspace owner role required."},403);
    let input; try { input = await body(request); } catch { return json({error:"Invalid request body."},400); }
    const memberEmail = clean(input.email,254).toLowerCase(), role = clean(input.role,12);
    if (!validEmail(memberEmail) || !["editor","viewer"].includes(role))
      return json({error:"A valid member email and editor/viewer role are required."},400);
    try {
      const stmts = [
        env.DB.prepare("INSERT INTO pro_workspace_members (id,workspace_id,member_email,role) VALUES (?,?,?,?)")
          .bind(crypto.randomUUID(),workspaceId,memberEmail,role),
        audit(env.DB,workspaceId,email,"member_added","member",memberEmail,{role})
      ];
      await env.DB.batch(stmts);
    } catch { return json({error:"Member already exists or could not be added."},409); }
    return json({success:true,email:memberEmail,role},201);
  }
  if (resource === "members" && request.method === "DELETE" && !resourceId) {
    if (ws.role !== "owner") return json({error:"Workspace owner role required."},403);
    let input; try { input = await body(request); } catch { return json({error:"Invalid request body."},400); }
    const targetEmail = clean(input.email,254).toLowerCase();
    const target = await env.DB.prepare("SELECT role FROM pro_workspace_members WHERE workspace_id=? AND lower(member_email)=?")
      .bind(workspaceId,targetEmail).first();
    if (!validEmail(targetEmail) || !target || target.role === "owner") return json({error:"Member not found or cannot be removed."},404);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM pro_workspace_members WHERE workspace_id=? AND lower(member_email)=?")
        .bind(workspaceId,targetEmail),
      audit(env.DB,workspaceId,email,"member_removed","member",targetEmail,{})
    ]);
    return json({success:true});
  }
  if (resource === "records" && request.method === "GET" && !resourceId) {
    const rows = await env.DB.prepare("SELECT id,record_type,title,data_json,created_by,updated_by,created_at,updated_at FROM pro_workspace_records WHERE workspace_id=? ORDER BY updated_at DESC")
      .bind(workspaceId).all();
    return json({records:(rows.results||[]).map(row=>({...row,data:JSON.parse(row.data_json)}))});
  }
  if (resource === "records" && request.method === "POST" && !resourceId) {
    if (ws.role === "viewer") return json({error:"Read-only workspace role."},403);
    let input; try { input = await body(request); } catch { return json({error:"Invalid request body."},400); }
    const type=clean(input.record_type,30), title=clean(input.title,180);
    if (!TYPES.has(type) || !title || !input.data || typeof input.data!=="object" || Array.isArray(input.data))
      return json({error:"Valid record_type, title and object data are required."},400);
    const serialized=JSON.stringify(input.data);
    if (serialized.length>MAX_PAYLOAD) return json({error:"Record data exceeds the 20 KB limit."},413);
    const id=crypto.randomUUID();
    try { await env.DB.batch([
      env.DB.prepare("INSERT INTO pro_workspace_records (id,workspace_id,record_type,title,data_json,created_by,updated_by) VALUES (?,?,?,?,?,?,?)")
        .bind(id,workspaceId,type,title,serialized,email,email),
      audit(env.DB,workspaceId,email,"record_created",type,id,{title})
    ]); } catch { return json({error:"Record could not be saved."},409); }
    return json({id,record_type:type,title,data:input.data},201);
  }
  if (resource === "records" && request.method === "PUT" && resourceId) {
    if (ws.role === "viewer") return json({error:"Read-only workspace role."},403);
    let input; try { input = await body(request); } catch { return json({error:"Invalid request body."},400); }
    const type=clean(input.record_type,30), title=clean(input.title,180), serialized=JSON.stringify(input.data);
    if (!TYPES.has(type) || !title || !input.data || typeof input.data!=="object" || Array.isArray(input.data) || serialized.length>MAX_PAYLOAD)
      return json({error:"Valid record_type, title and object data are required; maximum data size is 20 KB."},400);
    const update=env.DB.prepare("UPDATE pro_workspace_records SET record_type=?,title=?,data_json=?,updated_by=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND workspace_id=?")
      .bind(type,title,serialized,email,resourceId,workspaceId);
    const auditAfterUpdate=env.DB.prepare(`INSERT INTO pro_workspace_audit
      (id,workspace_id,actor_email,action,object_type,object_id,details_json)
      SELECT ?,?,?, 'record_updated',?,?,? WHERE changes() > 0`)
      .bind(crypto.randomUUID(),workspaceId,email,type,resourceId,JSON.stringify({title}));
    const results=await env.DB.batch([update,auditAfterUpdate]);
    if (!results[0]?.meta?.changes) return json({error:"Record not found."},404);
    return json({success:true,id:resourceId});
  }
  if (resource === "records" && request.method === "DELETE" && resourceId) {
    if (ws.role === "viewer") return json({error:"Read-only workspace role."},403);
    const existing=await env.DB.prepare("SELECT record_type,title FROM pro_workspace_records WHERE id=? AND workspace_id=?")
      .bind(resourceId,workspaceId).first();
    if (!existing) return json({error:"Record not found."},404);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM pro_workspace_records WHERE id=? AND workspace_id=?").bind(resourceId,workspaceId),
      audit(env.DB,workspaceId,email,"record_deleted",existing.record_type,resourceId,{title:existing.title})
    ]);
    return json({success:true});
  }
  return json({error:"Method not allowed."},405);
}
export { handleWorkspaceRequest, activeEntitlement };
