import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mutateWithAudit } from "../src/index.js";

function sqliteD1({ rejectAudit = false } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`
    CREATE TABLE managed_subscriptions (
      id TEXT PRIMARY KEY,
      payment_status TEXT NOT NULL
    );
    CREATE TABLE subscription_admin_audit (
      id TEXT PRIMARY KEY,
      subscription_id TEXT NOT NULL,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      reason TEXT,
      CHECK (${rejectAudit ? "action <> 'payment_verified'" : "1 = 1"})
    );
    INSERT INTO managed_subscriptions (id, payment_status)
    VALUES ('sub-1', 'pending_verification');
  `);
  return {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        run() { return sqlite.prepare(sql).run(...values); },
        first() { return sqlite.prepare(sql).get(...values); },
        all() { return { results: sqlite.prepare(sql).all(...values) }; },
        _execute() { return sqlite.prepare(sql).run(...values); }
      };
    },
    async batch(statements) {
      sqlite.exec("BEGIN");
      try {
        const results = statements.map(statement => {
          const result = statement._execute();
          return { meta: { changes: Number(result.changes || 0) } };
        });
        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    },
    getSubscription() {
      return sqlite.prepare("SELECT * FROM managed_subscriptions WHERE id='sub-1'").get();
    },
    getAuditCount() {
      return sqlite.prepare("SELECT COUNT(*) AS count FROM subscription_admin_audit").get().count;
    },
    close() { sqlite.close(); }
  };
}

test("commits the guarded state change and its audit event together", async () => {
  const db = sqliteD1();
  try {
    const mutation = db.prepare(
      "UPDATE managed_subscriptions SET payment_status=? WHERE id=? AND payment_status='pending_verification'"
    ).bind("verified", "sub-1");
    const committed = await mutateWithAudit(db, mutation, "sub-1", "owner@example.com", "payment_verified", "bank checked");
    assert.equal(committed, true);
    assert.equal(db.getSubscription().payment_status, "verified");
    assert.equal(db.getAuditCount(), 1);
  } finally {
    db.close();
  }
});

test("does not create an audit event when the guarded update changes no row", async () => {
  const db = sqliteD1();
  try {
    const mutation = db.prepare(
      "UPDATE managed_subscriptions SET payment_status=? WHERE id=? AND payment_status='already_changed'"
    ).bind("verified", "sub-1");
    const committed = await mutateWithAudit(db, mutation, "sub-1", "owner@example.com", "payment_verified");
    assert.equal(committed, false);
    assert.equal(db.getSubscription().payment_status, "pending_verification");
    assert.equal(db.getAuditCount(), 0);
  } finally {
    db.close();
  }
});

test("rolls back the state mutation if the audit insert fails", async () => {
  const db = sqliteD1({ rejectAudit: true });
  try {
    const mutation = db.prepare(
      "UPDATE managed_subscriptions SET payment_status=? WHERE id=? AND payment_status='pending_verification'"
    ).bind("verified", "sub-1");
    await assert.rejects(
      mutateWithAudit(db, mutation, "sub-1", "owner@example.com", "payment_verified"),
      /constraint failed/i
    );
    assert.equal(db.getSubscription().payment_status, "pending_verification");
    assert.equal(db.getAuditCount(), 0);
  } finally {
    db.close();
  }
});
