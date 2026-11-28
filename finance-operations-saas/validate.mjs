import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const html = readFileSync("index.html", "utf8");
const app = readFileSync("app.js", "utf8");
const sql = readFileSync("supabase/migrations/202611280001_initial_saas_schema.sql", "utf8");
const edge = readFileSync("supabase/functions/invite-member/index.ts", "utf8");
const config = readFileSync("functions/api/config.js", "utf8");

for (const id of ["authView","appView","googleSignIn","inviteForm","invoiceForm","invoiceRows","stats"]) {
  assert.match(html, new RegExp('id="' + id + '"'), "Missing required UI element: " + id);
}
assert.ok(app.includes('.eq("organisation_id",state.organisation.id)'), "Invoice reads must be scoped to the active organisation");
assert.ok(app.includes("organisation_id:state.organisation.id"), "Invoice writes must include the required tenant identifier");
assert.ok(app.includes("function canManageInvoices()") && app.includes("function canManageTeam()"), "Workspace role capability checks missing");
assert.ok(app.includes('$("addInvoiceBtn").hidden=!canManageInvoices()'), "Invoice creation control must be role-aware");
assert.ok(app.includes("Only workspace owners and admins can invite colleagues"), "Invitation handler must enforce team-management role");
for (const marker of ["signInWithPassword","signInWithOAuth","signUp","get_my_organisation","create_my_organisation","accept_my_pending_invitations","functions.invoke","from(\"invoices\")"]) {
  assert.ok(app.includes(marker), "Missing application capability: " + marker);
}
for (const table of ["organisations","organisation_members","invoices","audit_events","pending_organisation_invitations"]) {
  assert.match(sql, new RegExp("create table public\\." + table + "\\b"), "Missing database table: " + table);
  assert.match(sql, new RegExp("alter table public\\." + table + " enable row level security"), "RLS not enabled: " + table);
}
for (const policy of ["invoices_read_member","invoices_insert_finance","invoices_update_finance","invoices_delete_admin","audit_read_admin"]) {
  assert.ok(sql.includes(policy), "Missing RLS policy: " + policy);
}
assert.ok(sql.includes("Invoice tenant and creator are immutable"), "Tenant ownership immutability guard missing");
assert.ok(sql.includes("regtechnexusai@gmail.com") && sql.includes("Only the configured Workspace Owner"), "Workspace Owner bootstrap allowlist missing");
assert.ok(sql.includes("revoke all on function public.create_my_organisation(text) from public, anon"), "Public organisation-creation RPC execution must be revoked");
assert.ok(sql.includes("revoke all on function public.accept_my_pending_invitations() from public, anon"), "Invitation acceptance RPC must be authenticated-only");
assert.ok(!sql.includes("with check (created_by=(select auth.uid()) and public.has_org_role"), "Team members must be able to update invoices created by colleagues");
assert.ok(sql.split("as $").length - 1 >= 7 && sql.split("$;").length - 1 >= 7, "PL/pgSQL dollar-quoted function bodies may be malformed");
assert.ok(sql.includes("invoice_number)"), "Organisation-scoped invoice uniqueness missing");
assert.ok(edge.includes("auth.getUser(token)") && edge.includes("SUPABASE_SERVICE_ROLE_KEY"), "Invitation endpoint must verify JWT and use server-only admin key");
assert.ok(edge.indexOf(".from(\"pending_organisation_invitations\").upsert") < edge.indexOf("auth.admin.inviteUserByEmail"), "Invitation must be staged before email delivery");
assert.ok(edge.includes("Pending membership is staged, but the invitation email could not be sent"), "Invitation delivery failure must be explicit");
assert.ok(config.includes("SUPABASE_ANON_KEY") && !config.includes("SERVICE_ROLE"), "Runtime config must expose only the public anon key");
assert.ok(!app.includes("service_role") && !html.includes("service_role"), "Server role key must never appear in browser code");
console.log("Finance Operations SaaS static validation passed.");
