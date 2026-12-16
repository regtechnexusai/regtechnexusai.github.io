import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { handleWorkspaceRequest } from "../src/pro-workspaces.js";
import { customerCsrfValid } from "../src/customer-entitlements.js";

function makeD1() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    PRAGMA foreign_keys=ON;
    CREATE TABLE managed_subscriptions (
      id TEXT PRIMARY KEY, customer_email TEXT, product_key TEXT,
      payment_status TEXT, activation_status TEXT, subscription_start TEXT, subscription_end TEXT
    );
    CREATE TABLE pro_access_requests (
      id TEXT PRIMARY KEY, customer_email TEXT, product_key TEXT, status TEXT, starts_at TEXT, expires_at TEXT
    );
    CREATE TABLE pro_workspaces (
      id TEXT PRIMARY KEY, product_key TEXT NOT NULL, name TEXT NOT NULL,
      owner_email TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE pro_workspace_members (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES pro_workspaces(id) ON DELETE CASCADE,
      member_email TEXT NOT NULL, role TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      UNIQUE(workspace_id,member_email)
    );
    CREATE TABLE pro_workspace_records (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES pro_workspaces(id) ON DELETE CASCADE,
      record_type TEXT NOT NULL, title TEXT NOT NULL, data_json TEXT NOT NULL,
      created_by TEXT NOT NULL, updated_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
    CREATE TABLE pro_workspace_audit (
      id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, actor_email TEXT NOT NULL,
      action TEXT NOT NULL, object_type TEXT NOT NULL, object_id TEXT,
      details_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    );
  `);
  const d1 = {
    prepare(sql) {
      let args=[];
      const stmt={
        bind(...values){args=values;return stmt;},
        run(){const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes||0)}};},
        first(){return db.prepare(sql).get(...args)||null;},
        all(){return {results:db.prepare(sql).all(...args)};},
        _run(){const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes||0)}};}
      };
      return stmt;
    },
    async batch(stmts){
      db.exec("BEGIN");
      try{const out=stmts.map(s=>s._run());db.exec("COMMIT");return out;}
      catch(e){db.exec("ROLLBACK");throw e;}
    },
    close(){db.close();}
  };
  return {DB:d1, raw:db};
}
const today=new Date().toISOString().slice(0,10);
function req(path,{method="GET",body}={}){
  return new Request("https://staging.example.workers.dev"+path,{
    method,headers:{"content-type":"application/json"},body:body===undefined?undefined:JSON.stringify(body)
  });
}
const session=email=>({customer_email:email});
const csrf=async()=>true;
async function call(env,email,path,options){return handleWorkspaceRequest(req(path,options),env,session(email),csrf);}
function entitlement(raw,email,product="icms_pro",days=180){
  const end=new Date(Date.now()+days*86400000).toISOString().slice(0,10);
  raw.prepare("INSERT INTO managed_subscriptions VALUES (?,?,?,?,?,?,?)")
    .run(crypto.randomUUID(),email,product,"verified","provisioned",today,end);
}

test("workspace API requires a product-specific active entitlement",async()=>{
  const env=makeD1();
  try{
    const denied=await call(env,"nobody@example.test","/api/pro-workspaces",{method:"POST",body:{product_key:"icms_pro",name:"Demo"}});
    assert.equal(denied.status,403);
    entitlement(env.raw,"owner@example.test");
    const wrongProduct=await call(env,"owner@example.test","/api/pro-workspaces",{method:"POST",body:{product_key:"mdceo_pro",name:"Wrong product"}});
    assert.equal(wrongProduct.status,403);
    const created=await call(env,"owner@example.test","/api/pro-workspaces",{method:"POST",body:{product_key:"icms_pro",name:"ICMS Demo Workspace"}});
    assert.equal(created.status,201);
    const payload=await created.json();
    assert.equal(payload.product_key,"icms_pro");
    const list=await call(env,"owner@example.test","/api/pro-workspaces?product_key=icms_pro");
    assert.equal((await list.json()).workspaces.length,1);
  }finally{env.DB.close();}
});

test("workspace tenant isolation, membership roles and product isolation",async()=>{
  const env=makeD1();
  try{
    entitlement(env.raw,"owner@example.test","icms_pro");
    const created=await call(env,"owner@example.test","/api/pro-workspaces",{method:"POST",body:{product_key:"icms_pro",name:"Tenant A"}});
    const {id}=await created.json();
    const hidden=await call(env,"stranger@example.test",`/api/pro-workspaces/${id}/records`);
    assert.equal(hidden.status,404);
    const added=await call(env,"owner@example.test",`/api/pro-workspaces/${id}/members`,{method:"POST",body:{email:"viewer@example.test",role:"viewer"}});
    assert.equal(added.status,201);
    const viewerWrite=await call(env,"viewer@example.test",`/api/pro-workspaces/${id}/records`,{method:"POST",body:{record_type:"action",title:"Blocked",data:{status:"open"}}});
    assert.equal(viewerWrite.status,403);
    const seedRecord=await call(env,"owner@example.test",`/api/pro-workspaces/${id}/records`,{method:"POST",body:{record_type:"action",title:"Owner record",data:{status:"open"}}});
    assert.equal(seedRecord.status,201);
    const {id:recordId}=await seedRecord.json();
    const viewerUpdate=await call(env,"viewer@example.test",`/api/pro-workspaces/${id}/records/${recordId}`,{method:"PUT",body:{record_type:"action",title:"Tampered",data:{status:"closed"}}});
    assert.equal(viewerUpdate.status,403);
    const viewerDelete=await call(env,"viewer@example.test",`/api/pro-workspaces/${id}/records/${recordId}`,{method:"DELETE"});
    assert.equal(viewerDelete.status,403);
    const viewerAudit=await call(env,"viewer@example.test",`/api/pro-workspaces/${id}/audit`);
    assert.equal(viewerAudit.status,403);
    const ownerAudit=await call(env,"owner@example.test",`/api/pro-workspaces/${id}/audit`);
    assert.equal(ownerAudit.status,200);
    assert.ok((await ownerAudit.json()).events.length>0);
    const editorAdd=await call(env,"viewer@example.test",`/api/pro-workspaces/${id}/members`,{method:"POST",body:{email:"other@example.test",role:"editor"}});
    assert.equal(editorAdd.status,403);
    const viewerRemove=await call(env,"viewer@example.test",`/api/pro-workspaces/${id}/members`,{method:"DELETE",body:{email:"owner@example.test"}});
    assert.equal(viewerRemove.status,403);
    const removed=await call(env,"owner@example.test",`/api/pro-workspaces/${id}/members`,{method:"DELETE",body:{email:"viewer@example.test"}});
    assert.equal(removed.status,200);
    const removedAccess=await call(env,"viewer@example.test",`/api/pro-workspaces/${id}/records`);
    assert.equal(removedAccess.status,404);
  }finally{env.DB.close();}
});

test("workspace records are tenant-scoped, size-limited and audit logged",async()=>{
  const env=makeD1();
  try{
    entitlement(env.raw,"owner@example.test");
    const created=await call(env,"owner@example.test","/api/pro-workspaces",{method:"POST",body:{product_key:"icms_pro",name:"ICMS Demo"}});
    const {id}=await created.json();
    const record=await call(env,"owner@example.test",`/api/pro-workspaces/${id}/records`,{method:"POST",body:{record_type:"obligation",title:"Control review",data:{owner:"Compliance",status:"open"}}});
    assert.equal(record.status,201);
    const saved=await record.json();
    const read=await call(env,"owner@example.test",`/api/pro-workspaces/${id}/records`);
    const rows=(await read.json()).records;
    assert.equal(rows.length,1);
    assert.equal(rows[0].data.owner,"Compliance");
    const update=await call(env,"owner@example.test",`/api/pro-workspaces/${id}/records/${saved.id}`,{method:"PUT",body:{record_type:"action",title:"Updated action",data:{status:"in_progress"}}});
    assert.equal(update.status,200);
    const oversized=await call(env,"owner@example.test",`/api/pro-workspaces/${id}/records`,{method:"POST",body:{record_type:"evidence",title:"Too large",data:{blob:"x".repeat(21000)}}});
    assert.equal(oversized.status,413,"request bodies above the 20 KB request limit return Payload Too Large");
    const audit=env.raw.prepare("SELECT action FROM pro_workspace_audit WHERE workspace_id=? ORDER BY created_at").all(id).map(x=>x.action);
    assert.deepEqual(audit,["workspace_created","record_created","record_updated"]);
  }finally{env.DB.close();}
});

test("workspace owner entitlement expiry disables access for all members",async()=>{
  const env=makeD1();
  try{
    const expired="2000-01-01";
    env.raw.prepare("INSERT INTO managed_subscriptions VALUES (?,?,?,?,?,?,?)")
      .run(crypto.randomUUID(),"owner@example.test","mdceo_pro","verified","provisioned","1999-01-01",expired);
    const created=await call(env,"owner@example.test","/api/pro-workspaces",{method:"POST",body:{product_key:"mdceo_pro",name:"Expired"}});
    assert.equal(created.status,403);
  }finally{env.DB.close();}
});


test("Viewer without an individual entitlement can read a shared workspace but cannot create one",async()=>{
  const env=makeD1();
  try{
    entitlement(env.raw,"owner@example.test","icms_pro");
    const created=await call(env,"owner@example.test","/api/pro-workspaces",{method:"POST",body:{product_key:"icms_pro",name:"Shared ICMS"}});
    assert.equal(created.status,201);
    const {id}=await created.json();
    const added=await call(env,"owner@example.test",`/api/pro-workspaces/${id}/members`,{method:"POST",body:{email:"viewer@example.test",role:"viewer"}});
    assert.equal(added.status,201);
    const list=await call(env,"viewer@example.test","/api/pro-workspaces?product_key=icms_pro");
    assert.equal(list.status,200);
    const payload=await list.json();
    assert.equal(payload.workspaces.length,1);
    assert.equal(payload.workspaces[0].role,"viewer");
    assert.equal(payload.can_create_workspace,false);
    const denied=await call(env,"viewer@example.test","/api/pro-workspaces",{method:"POST",body:{product_key:"icms_pro",name:"Unauthorized Viewer Workspace"}});
    assert.equal(denied.status,403);
    const records=await call(env,"viewer@example.test",`/api/pro-workspaces/${id}/records`);
    assert.equal(records.status,200);
  }finally{env.DB.close();}
});


test("customer workspace creation panel has the DOM id used by entitlement visibility logic",()=>{
  const html=readFileSync(new URL("../public/customer-workspace.html",import.meta.url),"utf8");
  assert.match(html,/<section id="create-workspace-panel" class="panel hidden">/);
  assert.match(html,/getElementById|\$\("create-workspace-panel"\)/);
});


test("Editor can create, update and delete records but cannot administer members or audit",async()=>{
  const env=makeD1();
  try{
    entitlement(env.raw,"owner@example.test","icms_pro");
    const created=await call(env,"owner@example.test","/api/pro-workspaces",{method:"POST",body:{product_key:"icms_pro",name:"Editor Test"}});
    assert.equal(created.status,201);
    const {id}=await created.json();
    const added=await call(env,"owner@example.test",`/api/pro-workspaces/${id}/members`,{method:"POST",body:{email:"editor@example.test",role:"editor"}});
    assert.equal(added.status,201);
    const record=await call(env,"editor@example.test",`/api/pro-workspaces/${id}/records`,{method:"POST",body:{record_type:"obligation",title:"Before edit",data:{status:"open"}}});
    assert.equal(record.status,201);
    const {id:recordId}=await record.json();
    const update=await call(env,"editor@example.test",`/api/pro-workspaces/${id}/records/${recordId}`,{method:"PUT",body:{record_type:"action",title:"After edit",data:{status:"in_progress"}}});
    assert.equal(update.status,200);
    const rows=await call(env,"editor@example.test",`/api/pro-workspaces/${id}/records`);
    const saved=(await rows.json()).records[0];
    assert.equal(saved.title,"After edit");
    assert.equal(saved.data.status,"in_progress");
    const audit=await call(env,"editor@example.test",`/api/pro-workspaces/${id}/audit`);
    assert.equal(audit.status,403);
    const member=await call(env,"editor@example.test",`/api/pro-workspaces/${id}/members`,{method:"POST",body:{email:"other@example.test",role:"viewer"}});
    assert.equal(member.status,403);
    const removeMember=await call(env,"editor@example.test",`/api/pro-workspaces/${id}/members`,{method:"DELETE",body:{email:"owner@example.test"}});
    assert.equal(removeMember.status,403);
    const remove=await call(env,"editor@example.test",`/api/pro-workspaces/${id}/records/${recordId}`,{method:"DELETE"});
    assert.equal(remove.status,200);
    const after=await call(env,"editor@example.test",`/api/pro-workspaces/${id}/records`);
    assert.equal((await after.json()).records.length,0);
  }finally{env.DB.close();}
});


test("workspace API rejects oversized request bodies before parsing",async()=>{
  const env=makeD1();
  try{
    const tooLarge=new Request("https://staging.example.workers.dev/api/pro-workspaces",{
      method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:"x".repeat(21000)})
    });
    const response=await handleWorkspaceRequest(tooLarge,env,session("owner@example.test"),csrf);
    assert.equal(response.status,413);
    const declaredTooLarge=new Request("https://staging.example.workers.dev/api/pro-workspaces",{
      method:"POST",headers:{"content-type":"application/json","content-length":"20001"},body:"{}"
    });
    const declaredResponse=await handleWorkspaceRequest(declaredTooLarge,env,session("owner@example.test"),csrf);
    assert.equal(declaredResponse.status,413);
  }finally{env.DB.close();}
});

test("workspace API requires JSON content type for state-changing requests",async()=>{
  const env=makeD1();
  try{
    const request=new Request("https://staging.example.workers.dev/api/pro-workspaces",{
      method:"POST",headers:{"content-type":"text/plain"},body:"{}"
    });
    const response=await handleWorkspaceRequest(request,env,session("owner@example.test"),csrf);
    assert.equal(response.status,400);
  }finally{env.DB.close();}
});

test("customer CSRF validation requires matching token and exact same Origin",async()=>{
  const token="csrf-test-token";
  const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));
  const hash=[...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,"0")).join("");
  const sessionRow={csrf_hash:hash};
  const makeRequest=origin=>{
    const headers={"Cookie":"__Host-rtn_customer_csrf="+token,"X-CSRF-Token":token};
    if(origin!==undefined)headers.Origin=origin;
    return new Request("https://staging.example.workers.dev/customer/auth/logout",{method:"POST",headers});
  };
  assert.equal(await customerCsrfValid(makeRequest("https://staging.example.workers.dev"),sessionRow),true);
  assert.equal(await customerCsrfValid(makeRequest("https://evil.example"),sessionRow),false);
  assert.equal(await customerCsrfValid(makeRequest(undefined),sessionRow),false);
  const wrongTokenRequest=new Request("https://staging.example.workers.dev/customer/auth/logout",{
    method:"POST",headers:{Cookie:"__Host-rtn_customer_csrf="+token,"X-CSRF-Token":"wrong","Origin":"https://staging.example.workers.dev"}
  });
  assert.equal(await customerCsrfValid(wrongTokenRequest,sessionRow),false);
});
