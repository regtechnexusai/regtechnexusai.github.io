import test from "node:test";
import assert from "node:assert/strict";
import { mutateWithAudit } from "../src/index.js";

function fakeDb(changes = 1, failBatch = false) {
  const prepared = [];
  return {
    prepared,
    prepare(sql) {
      const statement = {
        sql,
        values: null,
        bind(...values) { this.values = values; return this; }
      };
      prepared.push(statement);
      return statement;
    },
    async batch(statements) {
      assert.equal(statements.length, 2);
      if (failBatch) throw new Error("simulated audit insert failure");
      return [{ meta: { changes } }, { meta: { changes: changes ? 1 : 0 } }];
    }
  };
}

test("atomic transition batches guarded mutation and conditional audit insert", async () => {
  const db = fakeDb(1);
  const mutation = db.prepare("UPDATE managed_subscriptions SET payment_status=? WHERE id=?").bind("verified", "sub-1");
  const committed = await mutateWithAudit(db, mutation, "sub-1", "owner@example.com", "payment_verified", "bank checked");
  assert.equal(committed, true);
  assert.match(db.prepared[1].sql, /INSERT INTO subscription_admin_audit/);
  assert.match(db.prepared[1].sql, /SELECT \?,\?,\?,\?,\? WHERE changes\(\) = 1/);
  assert.deepEqual(db.prepared[1].values.slice(1), ["sub-1", "owner@example.com", "payment_verified", "bank checked"]);
});

test("does not report a transition when guarded update changed no row", async () => {
  const db = fakeDb(0);
  const mutation = db.prepare("UPDATE managed_subscriptions SET payment_status=? WHERE id=?").bind("verified", "sub-1");
  const committed = await mutateWithAudit(db, mutation, "sub-1", "owner@example.com", "payment_verified");
  assert.equal(committed, false);
});

test("propagates batch failure so caller cannot report success without audit", async () => {
  const db = fakeDb(1, true);
  const mutation = db.prepare("UPDATE managed_subscriptions SET payment_status=? WHERE id=?").bind("verified", "sub-1");
  await assert.rejects(
    mutateWithAudit(db, mutation, "sub-1", "owner@example.com", "payment_verified"),
    /simulated audit insert failure/
  );
});
