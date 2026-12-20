import asyncio
import dataclasses
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import unittest
from unittest import mock
import uuid

from sqlalchemy import create_engine, update
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.ai.providers.base import LLMProviderError
from app.api.routes import billing
from app.api.routes import evaluations as routes
from app.core.config import get_settings
from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models.billing import PaymentOrder
from app.database.models.identity import User
from app.database.models.practice import EvaluationRequest, EvaluationRun, ProPass
from app.evaluation_engine.schemas import MultiAgentEvaluationRequest


class _FakeRequest:
    def __init__(self, body: bytes) -> None:
        self._body = body

    async def body(self) -> bytes:
        return self._body


class BillingSafetyTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine, autocommit=False, autoflush=False)
        self.settings = dataclasses.replace(
            get_settings(),
            environment="production",
            razorpay_key_id="rzp_live_x",
            razorpay_key_secret="secret",
            razorpay_webhook_secret="whsec",
            free_eval_reset_at=None,
            pro_full_evaluations_per_pass=0,
            pro_daily_evaluation_limit=5,
        )
        patcher = mock.patch.object(billing, "get_settings", return_value=self.settings)
        patcher.start()
        self.addCleanup(patcher.stop)
        billing._LAST_RECONCILED.clear()
        with self.Session() as db:
            user = User(email="safe@example.com", consent_accepted=True)
            db.add(user)
            db.commit()
            self.user_id = user.id

    def _order(self, order_id: str = "order_live_1") -> None:
        with self.Session() as db:
            db.add(
                PaymentOrder(
                    user_id=self.user_id,
                    razorpay_order_id=order_id,
                    amount_paise=14900,
                    status="created",
                    is_sandbox=False,
                )
            )
            db.commit()

    def _hold(self, db) -> uuid.UUID:
        row = EvaluationRequest(user_id=self.user_id, fingerprint=uuid.uuid4().hex, status="pending")
        db.add(row)
        db.commit()
        return row.id

    def _paid_credits(self) -> int:
        with self.Session() as db:
            return billing.compute_entitlement(db, self.user_id).paid_credits

    def test_reconcile_grants_a_captured_order_once(self) -> None:
        self._order()
        with mock.patch.object(billing, "_fetch_captured_payment_id", return_value="pay_1") as fetch:
            with self.Session() as db:
                self.assertEqual(billing.reconcile_unpaid_orders(db, self.user_id), 1)
                billing._LAST_RECONCILED.clear()
                self.assertEqual(billing.reconcile_unpaid_orders(db, self.user_id), 0)
        self.assertEqual(fetch.call_count, 1)
        self.assertEqual(self._paid_credits(), 1)

    def test_reconcile_skips_uncaptured_and_survives_razorpay_errors(self) -> None:
        self._order("order_a")
        self._order("order_b")
        with mock.patch.object(
            billing, "_fetch_captured_payment_id", side_effect=[None, OSError("timeout")]
        ), self.Session() as db:
            self.assertEqual(billing.reconcile_unpaid_orders(db, self.user_id), 0)
        self.assertEqual(self._paid_credits(), 0)

    def test_webhook_grants_once_and_rejects_bad_signatures(self) -> None:
        self._order()
        body = json.dumps(
            {
                "event": "payment.captured",
                "payload": {"payment": {"entity": {"id": "pay_9", "order_id": "order_live_1"}}},
            }
        ).encode("utf-8")
        signature = hmac.new(b"whsec", body, hashlib.sha256).hexdigest()

        def send(sig: str) -> dict:
            with self.Session() as db:
                return asyncio.run(billing.razorpay_webhook(_FakeRequest(body), sig, db))

        with self.assertRaises(billing.HTTPException) as bad:
            send("0" * 64)
        self.assertEqual(bad.exception.status_code, 400)
        self.assertEqual(send(signature)["status"], "granted")
        self.assertEqual(send(signature)["status"], "ok")
        self.assertEqual(self._paid_credits(), 1)

    def test_webhook_activates_a_pro_pass(self) -> None:
        with self.Session() as db:
            db.add(
                ProPass(
                    user_id=self.user_id,
                    razorpay_order_id="order_pro_1",
                    amount_paise=29900,
                    status="created",
                    is_sandbox=False,
                )
            )
            db.commit()
            self.assertTrue(billing.mark_order_paid(db, "order_pro_1", "pay_pro"))
            self.assertTrue(billing.compute_entitlement(db, self.user_id).pro_unlimited)

    def test_hold_is_seen_from_another_session_and_expires_when_stale(self) -> None:
        with self.Session() as first:
            request_id = self._hold(first)
            billing.reserve_in_flight_credit(first, self.user_id, 149, request_id)
        with self.Session() as second:
            ent = billing.compute_entitlement(second, self.user_id)
            self.assertEqual(ent.free_remaining, 0)
            with self.assertRaises(billing.HTTPException) as blocked:
                billing.reserve_in_flight_credit(second, self.user_id, 149, self._hold(second))
            self.assertEqual(blocked.exception.status_code, 402)

            old = datetime.now(timezone.utc) - billing.IN_FLIGHT_STALE_AFTER - timedelta(minutes=1)
            second.execute(
                update(EvaluationRequest).where(EvaluationRequest.id == request_id).values(updated_at=old)
            )
            second.commit()
            self.assertEqual(billing.compute_entitlement(second, self.user_id).free_remaining, 1)

    def test_released_hold_frees_the_allowance(self) -> None:
        with self.Session() as db:
            reservation = billing.reserve_in_flight_credit(db, self.user_id, 149, self._hold(db))
            self.assertEqual(billing.compute_entitlement(db, self.user_id).free_remaining, 0)
            billing.release_in_flight_credit(db, reservation)
            self.assertEqual(billing.compute_entitlement(db, self.user_id).free_remaining, 1)

    def test_ai_failure_fallback_report_is_free_and_retryable(self) -> None:
        report = mock.Mock(report_id=uuid.uuid4())

        def run(request, db=None):
            if request.use_ai:
                raise LLMProviderError("provider down")
            return report

        with self.Session() as db:
            request_id, _ = routes._claim_request(db, self.user_id, "fp")
            reservation = billing.reserve_in_flight_credit(db, self.user_id, 149, request_id)
            request = MultiAgentEvaluationRequest.model_construct(user_id=self.user_id, sessions=[], use_ai=True)
            with mock.patch.object(routes.EvaluationOrchestrator, "run", side_effect=run):
                got, charged = routes._run_with_optional_fallback(request, db, True, reservation)
            self.assertIs(got, report)
            self.assertFalse(charged)
            routes._finish_after_run(db, request_id, got, charged)
            billing.release_in_flight_credit(db, reservation)

            self.assertEqual(db.query(EvaluationRun).count(), 0)
            self.assertEqual(billing.compute_entitlement(db, self.user_id).free_remaining, 1)
            retry_id, reply = routes._claim_request(db, self.user_id, "fp")
            self.assertEqual(retry_id, request_id)
            self.assertIsNone(reply)


if __name__ == "__main__":
    unittest.main()
