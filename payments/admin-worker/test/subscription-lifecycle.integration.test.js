import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import worker from "../src/index.js";

const OWNER = "regtechnexusai@gmail.com";
const TOKEN = "test-owner-session-token";
const CSRF = "test-owner-csrf-token";
const hash = value => createHash("sha256").update(value).digest("hex");

function makeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE admin_sessions (
      id TEXT PRIMARY KEY, token_hash TEXT NOT NULL UNIQUE, csrf_hash TEXT NOT NULL,
      owner_email TEXT NOT NULL, owner_sub TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      expires_at TEXT NOT NULL, revoked_at TEXT
    );
    CREATE TABLE managed_subscriptions (
      id TEXT PRIMARY KEY, customer_name TEXT NOT NULL, customer_email TEXT NOT NULL,
      institution_name TEXT, product_key TEXT NOT NULL CHECK(product_key IN ('icms_pro','mdceo_pro')),
      plan_tier TEXT NOT NULL CHECK(plan_tier IN ('pro','enterprise')),
      term_months INTEGER NOT NULL CHECK(term_months IN (6,12)),
      amount_bdt INTEGER NOT NULL CHECK(amount_bdt IN (6000,10000,55000,100000)),
      payment_method TEXT NOT NULL DEFAULT 'bank_transfer' CHECK(payment_method='bank_transfer'),
      bank_transaction_reference TEXT NOT NULL UNIQUE, deposit_date TEXT NOT NULL,
      payment_status TEXT NOT NULL DEFAULT 'pending_verification'
        CHECK(payment_status IN ('pending_verification','verified','rejected','reversed')),
      activation_status TEXT NOT NULL DEFAULT 'not_activated'
        CHECK(activation_status IN ('not_activated','provisioning_required','provisioned','expired','suspended')),
      verified_by TEXT, verified_at TEXT, subscription_start TEXT, subscription_end TEXT,
      access_provisioned_by TEXT, access_provisioned_at TEXT, internal_notes TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE subscription_admin_audit (
      id TEXT PRIMARY KEY, subscription_id TEXT NOT NULL REFERENCES managed_subscriptions(id),
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('created','payment_verified','payment_rejected','payment_reversed','access_provisioned','notes_updated')),
      reason TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE pro_access_requests (
      id TEXT PRIMARY KEY, customer_name TEXT NOT NULL, customer_email TEXT NOT NULL,
      institution_name TEXT, product_key TEXT NOT NULL CHECK(product_key IN ('icms_pro','mdceo_pro')),
      plan_tier TEXT NOT NULL CHECK(plan_tier IN ('pro','enterprise')),
      term_months INTEGER NOT NULL CHECK(term_months IN (6,12)),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','revoked','expired')),
      starts_at TEXT, expires_at TEXT, decision_by TEXT, decision_at TEXT, decision_note TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE pro_access_audit (
      id TEXT PRIMARY KEY, request_id TEXT NOT NULL REFERENCES pro_access_requests(id),
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('created','approved','rejected','revoked')),
      reason TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE admin_login_events (
      id TEXT PRIMARY KEY, event_type TEXT NOT NULL, owner_email TEXT, reason_code TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
  `);
  db.prepare(`INSERT INTO admin_sessions
    (id,token_hash,csrf_hash,owner_email,owner_sub,expires_at)
    VALUES (?,?,?,?,?,?)`).run("session-1",hash(TOKEN),hash(CSRF),OWNER,"test-owner-sub",
      new Date(Date.now()+3600000).toISOString());
  const d1 = {
    prepare(sql) {
      let args = [];
      const statement = {
        bind(...values) { args = values; return statement; },
        run() { const result=db.prepare(sql).run(...args); return {meta:{changes:Number(result.changes||0)}}; },
        first() { return db.prepare(sql).get(...args) || null; },
        all() { return {results:db.prepare(sql).all(...args)}; },
        _run() { const result=db.prepare(sql).run(...args); return {meta:{changes:Number(result.changes||0)}}; }
      };
      return statement;
    },
    async batch(statements) {
      db.exec("BEGIN");
      try { const results=statements.map(s=>s._run()); db.exec("COMMIT"); return results; }
      catch(error) { db.exec("ROLLBACK"); throw error; }
    },
    close() { db.close(); }
  };
  return d1;
}

function request(path, {method="GET",body,csrf=true}={}) {
  const headers = new Headers({
    cookie: "__Host-rtn_admin="+TOKEN+"; __Host-rtn_csrf="+CSRF
  });
  if (body !== undefined) headers.set("content-type","application/json");
  if (method === "POST" && csrf) headers.set("x-csrf-token",CSRF);
  return new Request("https://staging.example.workers.dev"+path,{
    method,headers,body:body===undefined?undefined:JSON.stringify(body)
  });
}
async function call(env,path,options) {
  return worker.fetch(request(path,options),env);
}
const baseRecord = (reference, overrides={}) => ({
  customer_name:"DEMO Lifecycle Customer", customer_email:"demo.lifecycle@example.test",
  institution_name:"DEMO — not a real customer", product_key:"icms_pro",
  plan_tier:"pro", term_months:6, deposit_date:"2026-12-15",
  bank_transaction_reference:reference, internal_notes:"AUTOMATED TEST DATA ONLY",
  ...overrides
});

test("staging subscription lifecycle: create, duplicate protection, verify, provision, audit, reverse", async () => {
  const DB=makeD1(), env={DB};
  try {
    let response=await call(env,"/api/subscriptions",{method:"POST",body:baseRecord("DEMO-INT-001")});
    assert.equal(response.status,201);
    const created=await response.json();
    assert.equal(created.status,"pending_verification");
    assert.equal(created.amount_bdt,6000);

    response=await call(env,"/api/subscriptions",{method:"POST",body:baseRecord("DEMO-INT-001")});
    assert.equal(response.status,409,"duplicate bank reference must be rejected");

    response=await call(env,"/api/subscriptions");
    assert.equal(response.status,200);
    let list=await response.json();
    assert.equal(list.subscriptions.length,1);
    assert.equal(list.subscriptions[0].payment_status,"pending_verification");

    response=await call(env,`/api/subscriptions/${created.id}/verify`,{method:"POST",body:{reason:"DEMO test: bank credit independently checked"}});
    assert.equal(response.status,200);
    response=await call(env,"/api/summary");
    const summary=await response.json();
    assert.equal(summary.total,1);
    assert.equal(summary.verified,1);
    assert.equal(summary.to_provision,1);

    response=await call(env,`/api/subscriptions/${created.id}/provision`,{method:"POST",body:{reason:"DEMO test: simulated provisioning confirmation"}});
    assert.equal(response.status,200);
    response=await call(env,"/api/summary");
    const provisioned=await response.json();
    assert.equal(provisioned.active,1);
    assert.equal(provisioned.to_provision,0);

    response=await call(env,`/api/subscriptions/${created.id}/audit`);
    const audit=await response.json();
    assert.deepEqual(audit.events.map(x=>x.action).sort(),
      ["access_provisioned","created","payment_verified"].sort());

    response=await call(env,`/api/subscriptions/${created.id}/reverse`,{method:"POST",body:{reason:"DEMO test reversal"}});
    assert.equal(response.status,200);
    response=await call(env,"/api/subscriptions");
    list=await response.json();
    assert.equal(list.subscriptions[0].payment_status,"reversed");
    assert.equal(list.subscriptions[0].activation_status,"suspended");
  } finally { DB.close(); }
});

test("staging subscription lifecycle: rejection requires a reason and is audited", async () => {
  const DB=makeD1(), env={DB};
  try {
    const createdResponse=await call(env,"/api/subscriptions",{method:"POST",body:baseRecord("DEMO-INT-002",{customer_email:"demo.reject@example.test"})});
    assert.equal(createdResponse.status,201);
    const {id}=await createdResponse.json();

    let response=await call(env,`/api/subscriptions/${id}/reject`,{method:"POST",body:{reason:""}});
    assert.equal(response.status,400);
    response=await call(env,`/api/subscriptions/${id}/reject`,{method:"POST",body:{reason:"DEMO test: simulated unmatched credit"}});
    assert.equal(response.status,200);

    response=await call(env,`/api/subscriptions/${id}/audit`);
    const audit=await response.json();
    assert.deepEqual(audit.events.map(x=>x.action).sort(),["created","payment_rejected"].sort());
  } finally { DB.close(); }
});

test("administrator APIs reject missing sessions and missing CSRF on mutations", async () => {
  const DB=makeD1(), env={DB};
  try {
    const unauth=new Request("https://staging.example.workers.dev/api/summary");
    const denied=await worker.fetch(unauth,env);
    assert.equal(denied.status,401);

    const noCsrf=await call(env,"/api/subscriptions",{method:"POST",body:baseRecord("DEMO-INT-003"),csrf:false});
    assert.equal(noCsrf.status,403);
  } finally { DB.close(); }
});

test("manual access approval has pending/approve/revoke transitions and audit events", async () => {
  const DB=makeD1(), env={DB};
  try {
    let response=await call(env,"/api/access-requests",{method:"POST",body:{
      customer_name:"DEMO Manual Access",customer_email:"demo.manual@example.test",
      institution_name:"DEMO — not a real customer",product_key:"mdceo_pro",
      plan_tier:"pro",term_months:6,note:"AUTOMATED TEST DATA ONLY"
    }});
    assert.equal(response.status,201);
    const created=await response.json();

    response=await call(env,`/api/access-requests/${created.id}/approve`,{method:"POST",body:{reason:"DEMO approval transition"}});
    assert.equal(response.status,200);
    const approved=await response.json();
    assert.equal(approved.status,"approved");
    assert.ok(approved.starts_at);
    assert.ok(approved.expires_at);

    response=await call(env,`/api/access-requests/${created.id}/revoke`,{method:"POST",body:{reason:"DEMO revoke transition"}});
    assert.equal(response.status,200);
    const revoked=await response.json();
    assert.equal(revoked.status,"revoked");

    const row=await DB.prepare("SELECT status FROM pro_access_requests WHERE id=?").bind(created.id).first();
    assert.equal(row.status,"revoked");
    const events=await DB.prepare("SELECT action FROM pro_access_audit WHERE request_id=? ORDER BY created_at").bind(created.id).all();
    assert.deepEqual(events.results.map(x=>x.action),["created","approved","revoked"]);
  } finally { DB.close(); }
});
