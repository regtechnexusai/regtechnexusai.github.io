import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "migrations"


class AtomicSubscriptionTransitionTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.db.executescript((MIGRATIONS / "0001_subscription_manager.sql").read_text())
        self.db.execute(
            """INSERT INTO managed_subscriptions
            (id,customer_name,customer_email,product_key,plan_tier,term_months,amount_bdt,
             bank_transaction_reference,deposit_date,created_by)
            VALUES ('sub-1','Test Customer','test@example.com','icms_pro','pro',6,6000,
                    'TXN-1','2026-12-04','owner@example.com')"""
        )

    def tearDown(self):
        self.db.close()

    def test_only_one_concurrent_verification_transition_wins(self):
        sql = """UPDATE managed_subscriptions
                 SET payment_status='verified',activation_status='provisioning_required'
                 WHERE id=? AND payment_status='pending_verification'"""
        first = self.db.execute(sql, ("sub-1",)).rowcount
        second = self.db.execute(sql, ("sub-1",)).rowcount
        self.assertEqual((first, second), (1, 0))

    def test_rejection_cannot_overwrite_verified_payment(self):
        self.db.execute(
            "UPDATE managed_subscriptions SET payment_status='verified' WHERE id='sub-1'"
        )
        changed = self.db.execute(
            """UPDATE managed_subscriptions SET payment_status='rejected'
               WHERE id=? AND payment_status='pending_verification'""",
            ("sub-1",),
        ).rowcount
        self.assertEqual(changed, 0)
        self.assertEqual(
            self.db.execute("SELECT payment_status FROM managed_subscriptions").fetchone()[0],
            "verified",
        )

    def test_provisioning_requires_verified_pending_activation(self):
        sql = """UPDATE managed_subscriptions SET activation_status='provisioned'
                 WHERE id=? AND payment_status='verified'
                   AND activation_status='provisioning_required'"""
        self.assertEqual(self.db.execute(sql, ("sub-1",)).rowcount, 0)
        self.db.execute(
            """UPDATE managed_subscriptions
               SET payment_status='verified',activation_status='provisioning_required'
               WHERE id='sub-1'"""
        )
        self.assertEqual(self.db.execute(sql, ("sub-1",)).rowcount, 1)
        self.assertEqual(self.db.execute(sql, ("sub-1",)).rowcount, 0)

    def test_reversal_cannot_repeat_or_reverse_unverified_payment(self):
        sql = """UPDATE managed_subscriptions
                 SET payment_status='reversed',activation_status='suspended'
                 WHERE id=? AND payment_status='verified'"""
        self.assertEqual(self.db.execute(sql, ("sub-1",)).rowcount, 0)
        self.db.execute(
            """UPDATE managed_subscriptions SET payment_status='verified'
               WHERE id='sub-1'"""
        )
        self.assertEqual(self.db.execute(sql, ("sub-1",)).rowcount, 1)
        self.assertEqual(self.db.execute(sql, ("sub-1",)).rowcount, 0)


if __name__ == "__main__":
    unittest.main()
