import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"


class ManualProAccessApprovalTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        for migration in sorted(MIGRATIONS.glob("*.sql")):
            self.db.executescript(migration.read_text())
        self.db.execute("""INSERT INTO pro_access_requests
          (id,customer_name,customer_email,product_key,plan_tier,term_months,created_by)
          VALUES ('req-1','Test User','test@example.com','icms_pro','pro',6,'owner@example.com')""")

    def tearDown(self):
        self.db.close()

    def test_new_request_is_pending_and_has_no_payment_dependency(self):
        row = self.db.execute("SELECT status,starts_at,expires_at FROM pro_access_requests WHERE id='req-1'").fetchone()
        self.assertEqual(row, ("pending", None, None))

    def test_approval_records_term_and_actor(self):
        changed = self.db.execute("""UPDATE pro_access_requests
          SET status='approved',starts_at='2026-12-04',expires_at='2027-06-04',
              decision_by='owner@example.com',decision_at='2026-12-04T00:00:00Z'
          WHERE id='req-1' AND status='pending'""").rowcount
        self.assertEqual(changed, 1)
        repeated = self.db.execute("""UPDATE pro_access_requests SET status='approved'
          WHERE id='req-1' AND status='pending'""").rowcount
        self.assertEqual(repeated, 0)
        row = self.db.execute("SELECT status,decision_by,expires_at FROM pro_access_requests WHERE id='req-1'").fetchone()
        self.assertEqual(row, ("approved","owner@example.com","2027-06-04"))

    def test_rejected_request_cannot_be_approved_later(self):
        self.db.execute("UPDATE pro_access_requests SET status='rejected' WHERE id='req-1' AND status='pending'")
        changed = self.db.execute("UPDATE pro_access_requests SET status='approved' WHERE id='req-1' AND status='pending'").rowcount
        self.assertEqual(changed, 0)

    def test_product_and_term_constraints(self):
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.execute("""INSERT INTO pro_access_requests
              (id,customer_name,customer_email,product_key,plan_tier,term_months,created_by)
              VALUES ('bad','Test','bad@example.com','unknown','pro',6,'owner@example.com')""")


if __name__ == "__main__":
    unittest.main()
