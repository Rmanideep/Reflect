import asyncio
import dataclasses
import hashlib
import hmac
import json
import unittest
import uuid
from unittest import mock

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.database.models  # noqa: F401
from app.api.routes import billing
from app.core.config import get_settings
from app.database.base import Base
from app.database.connection import get_db
from app.database.models.billing import PaymentOrder
from app.database.models.identity import User
from app.database.models.practice import ProPass
from app.main import app

SECRET = "whsec_test"


async def _post(body: bytes, signature: str | None) -> tuple[int, dict]:
    headers = [(b"content-type", b"application/json"), (b"content-length", str(len(body)).encode())]
    if signature is not None:
        headers.append((b"x-razorpay-signature", signature.encode()))
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/api/v1/billing/razorpay/webhook",
        "raw_path": b"/api/v1/billing/razorpay/webhook",
        "query_string": b"",
        "headers": headers,
        "server": ("127.0.0.1", 8000),
    }
    status_code = 500
    parts: list[bytes] = []

    async def receive() -> dict:
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message: dict) -> None:
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
        elif message["type"] == "http.response.body":
            parts.append(message.get("body", b""))

    await app(scope, receive, send)
    return status_code, json.loads(b"".join(parts) or b"{}")


def _event(order_id: str) -> bytes:
    return json.dumps(
        {
            "event": "payment.captured",
            "payload": {"payment": {"entity": {"id": "pay_123", "order_id": order_id}}},
        }
    ).encode()


def _sign(body: bytes) -> str:
    return hmac.new(SECRET.encode(), body, hashlib.sha256).hexdigest()


class RazorpayWebhookTest(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine, autocommit=False, autoflush=False)

        def override_get_db():
            db = self.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        settings = dataclasses.replace(get_settings(), razorpay_webhook_secret=SECRET)
        self.settings_patch = mock.patch.object(billing, "get_settings", return_value=settings)
        self.settings_patch.start()

        with self.Session() as db:
            user = User(email="pay@example.com", consent_accepted=True)
            db.add(user)
            db.flush()
            db.add(PaymentOrder(
                user_id=user.id, razorpay_order_id="order_eval", amount_paise=19900,
                currency="INR", credits_granted=1, status="created", is_sandbox=False,
            ))
            db.add(ProPass(
                user_id=user.id, razorpay_order_id="order_pro", amount_paise=29900,
                status="created", is_sandbox=False,
            ))
            db.commit()

    def tearDown(self) -> None:
        self.settings_patch.stop()
        app.dependency_overrides.clear()
        self.engine.dispose()

    def test_rejects_a_bad_signature(self) -> None:
        body = _event("order_eval")
        status, _ = asyncio.run(_post(body, "forged"))
        self.assertEqual(status, 400)
        with self.Session() as db:
            self.assertEqual(db.query(PaymentOrder).one().status, "created")

    def test_credits_an_evaluation_order_once(self) -> None:
        body = _event("order_eval")
        for _ in range(2):
            status, reply = asyncio.run(_post(body, _sign(body)))
            self.assertEqual((status, reply["status"]), (200, "ok"))
        with self.Session() as db:
            order = db.query(PaymentOrder).one()
            self.assertEqual((order.status, order.razorpay_payment_id), ("paid", "pay_123"))

    def test_activates_a_pro_pass_once(self) -> None:
        body = _event("order_pro")
        asyncio.run(_post(body, _sign(body)))
        with self.Session() as db:
            first = db.query(ProPass).one()
            ends_at = first.ends_at
            self.assertEqual(first.status, "paid")
        asyncio.run(_post(body, _sign(body)))
        with self.Session() as db:
            self.assertEqual(db.query(ProPass).one().ends_at, ends_at)

    def test_unknown_order_is_acknowledged(self) -> None:
        body = _event(f"order_{uuid.uuid4().hex}")
        status, reply = asyncio.run(_post(body, _sign(body)))
        self.assertEqual((status, reply["status"]), (200, "unknown_order"))


if __name__ == "__main__":
    unittest.main()
