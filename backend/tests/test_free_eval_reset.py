import dataclasses
from datetime import datetime, timedelta, timezone
import unittest
from unittest import mock
import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes import billing
from app.core.config import get_settings
from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models.billing import PaymentOrder
from app.database.models.identity import User
from app.database.models.practice import EvaluationRun

RESET_AT = datetime(2026, 12, 21, tzinfo=timezone.utc)
BEFORE = RESET_AT - timedelta(days=3)
AFTER = RESET_AT + timedelta(hours=1)


class FreeEvaluationResetTests(unittest.TestCase):
    def setUp(self) -> None:
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(engine)
        self.Session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
        settings = dataclasses.replace(get_settings(), free_eval_reset_at=RESET_AT)
        patcher = mock.patch.object(billing, "get_settings", return_value=settings)
        patcher.start()
        self.addCleanup(patcher.stop)

    def _user(self, db) -> uuid.UUID:
        user = User(email=f"{uuid.uuid4().hex[:8]}@example.com", hashed_password="x")
        db.add(user)
        db.commit()
        return user.id

    def _run(self, db, user_id: uuid.UUID, when: datetime, funded_by: str = "free") -> None:
        db.add(
            EvaluationRun(user_id=user_id, funded_by=funded_by, report_ids=[], created_at=when)
        )
        db.commit()

    def _buy(self, db, user_id: uuid.UUID, credits: int) -> None:
        db.add(
            PaymentOrder(
                user_id=user_id,
                razorpay_order_id=f"order_{uuid.uuid4().hex[:12]}",
                razorpay_payment_id="pay_x",
                amount_paise=credits * 19900,
                currency="INR",
                credits_granted=credits,
                status="paid",
                is_sandbox=True,
                paid_at=BEFORE,
            )
        )
        db.commit()

    def test_used_free_evaluation_comes_back_after_reset(self) -> None:
        with self.Session() as db:
            uid = self._user(db)
            self._run(db, uid, BEFORE)
            ent = billing.compute_entitlement(db, uid)
            self.assertEqual(ent.free_remaining, 1)
            self.assertEqual(ent.total_available, 1)

    def test_paid_credits_spent_before_reset_stay_spent(self) -> None:
        with self.Session() as db:
            uid = self._user(db)
            self._buy(db, uid, 3)
            for _ in range(3):  # free + 2 paid, all before the reset
                self._run(db, uid, BEFORE)
            ent = billing.compute_entitlement(db, uid)
            self.assertEqual(ent.free_remaining, 1)
            self.assertEqual(ent.paid_credits, 1)

    def test_free_evaluation_is_used_once_after_reset(self) -> None:
        with self.Session() as db:
            uid = self._user(db)
            self._run(db, uid, BEFORE)
            self._run(db, uid, AFTER)
            ent = billing.compute_entitlement(db, uid)
            self.assertEqual(ent.free_remaining, 0)
            self.assertFalse(ent.can_start_evaluation)

    def test_unused_free_evaluation_stays_one(self) -> None:
        with self.Session() as db:
            uid = self._user(db)
            ent = billing.compute_entitlement(db, uid)
            self.assertEqual(ent.free_remaining, 1)


if __name__ == "__main__":
    unittest.main()
