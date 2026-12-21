import asyncio
import dataclasses
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import unittest
from unittest import mock
import uuid

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes import billing, lecturette, practice
from app.core.config import get_settings
from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models.identity import User
from app.database.models.practice import ProPass


class _FakeRequest:
    def __init__(self, body: bytes) -> None:
        self._body = body

    async def body(self) -> bytes:
        return self._body


class ProAccessSafetyTests(unittest.TestCase):
    """Ways someone might try to get Pro without a captured Razorpay payment."""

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
            pro_full_evaluations_per_pass=0,
        )
        patcher = mock.patch.object(billing, "get_settings", return_value=self.settings)
        patcher.start()
        self.addCleanup(patcher.stop)
        with self.Session() as db:
            owner = User(email="owner@example.com", consent_accepted=True)
            other = User(email="other@example.com", consent_accepted=True)
            db.add_all([owner, other])
            db.commit()
            self.owner_id, self.other_id = owner.id, other.id

    def _pass(self, order_id: str, *, user_id=None, sandbox: bool = False) -> None:
        with self.Session() as db:
            db.add(
                ProPass(
                    user_id=user_id or self.owner_id,
                    razorpay_order_id=order_id,
                    amount_paise=29900,
                    status="created",
                    is_sandbox=sandbox,
                )
            )
            db.commit()

    def _verify(self, user_id, order_id: str, payment_id: str | None, signature: str | None):
        with self.Session() as db:
            user = db.get(User, user_id)
            return billing.verify_pro_payment(
                billing.VerifyPaymentRequest(
                    razorpay_order_id=order_id,
                    razorpay_payment_id=payment_id,
                    razorpay_signature=signature,
                ),
                user,
                db,
            )

    def _is_pro(self, user_id) -> bool:
        with self.Session() as db:
            return billing.is_pro_active(db, user_id)

    @staticmethod
    def _checkout_signature(order_id: str, payment_id: str) -> str:
        return hmac.new(b"secret", f"{order_id}|{payment_id}".encode(), hashlib.sha256).hexdigest()

    def test_valid_checkout_signature_activates_pro(self) -> None:
        self._pass("order_ok")
        self._verify(self.owner_id, "order_ok", "pay_ok", self._checkout_signature("order_ok", "pay_ok"))
        self.assertTrue(self._is_pro(self.owner_id))

    def test_forged_or_missing_signature_is_rejected(self) -> None:
        self._pass("order_forged")
        for signature in ("0" * 64, None, self._checkout_signature("order_other", "pay_1")):
            with self.assertRaises(HTTPException) as ctx:
                self._verify(self.owner_id, "order_forged", "pay_1", signature)
            self.assertEqual(ctx.exception.status_code, 400)
        self.assertFalse(self._is_pro(self.owner_id))

    def test_cannot_verify_another_users_order(self) -> None:
        self._pass("order_theirs", user_id=self.other_id)
        sig = self._checkout_signature("order_theirs", "pay_x")
        with self.assertRaises(HTTPException) as ctx:
            self._verify(self.owner_id, "order_theirs", "pay_x", sig)
        self.assertEqual(ctx.exception.status_code, 404)
        self.assertFalse(self._is_pro(self.owner_id))
        self.assertFalse(self._is_pro(self.other_id))

    def test_sandbox_orders_cannot_unlock_pro_in_production(self) -> None:
        self._pass("order_sandbox_1", sandbox=True)
        with self.assertRaises(HTTPException) as ctx:
            self._verify(self.owner_id, "order_sandbox_1", None, None)
        self.assertEqual(ctx.exception.status_code, 403)
        with self.Session() as db:
            self.assertFalse(billing.mark_order_paid(db, "order_sandbox_1", "pay_fake"))
        self.assertFalse(self._is_pro(self.owner_id))

    def test_webhook_needs_a_valid_signature_and_a_known_order(self) -> None:
        self._pass("order_hook")

        def send(order_id: str, sig_for: bytes | None = None) -> dict:
            body = json.dumps(
                {
                    "event": "payment.captured",
                    "payload": {"payment": {"entity": {"id": "pay_h", "order_id": order_id}}},
                }
            ).encode()
            sig = hmac.new(b"whsec", sig_for or body, hashlib.sha256).hexdigest()
            with self.Session() as db:
                return asyncio.run(billing.razorpay_webhook(_FakeRequest(body), sig, db))

        with self.assertRaises(HTTPException):
            send("order_hook", sig_for=b"tampered")
        self.assertFalse(self._is_pro(self.owner_id))
        self.assertEqual(send("order_unknown")["status"], "ok")
        self.assertFalse(self._is_pro(self.owner_id))
        self.assertEqual(send("order_hook")["status"], "granted")
        self.assertTrue(self._is_pro(self.owner_id))

    def test_unpaid_and_expired_passes_do_not_count(self) -> None:
        self._pass("order_unpaid")
        self.assertFalse(self._is_pro(self.owner_id))
        now = datetime.now(timezone.utc)
        with self.Session() as db:
            db.add(
                ProPass(
                    user_id=self.owner_id,
                    razorpay_order_id="order_old",
                    amount_paise=29900,
                    status="paid",
                    is_sandbox=False,
                    starts_at=now - timedelta(days=40),
                    ends_at=now - timedelta(days=10),
                )
            )
            db.commit()
        self.assertFalse(self._is_pro(self.owner_id))

    def test_pro_only_routes_refuse_free_users(self) -> None:
        with self.Session() as db:
            user = db.get(User, self.owner_id)
            with self.assertRaises(HTTPException) as ctx:
                practice._require_pro(db, user)
            self.assertEqual(ctx.exception.status_code, 402)
            with mock.patch.object(lecturette, "get_settings", return_value=self.settings):
                with self.assertRaises(HTTPException) as ctx:
                    lecturette.analyze_attempt(attempt_id=uuid.uuid4(), current_user=user, db=db)
            self.assertEqual(ctx.exception.status_code, 402)


if __name__ == "__main__":
    unittest.main()
