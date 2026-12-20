import dataclasses
import json
import unittest
from unittest import mock

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes import billing, phone_auth
from app.core.config import get_settings
from app.database.base import Base
from app.database.connection import get_db
import app.database.models  # noqa: F401
from app.main import app
from tests.test_practice_pro import call


class PhoneVerifyTest(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine, autocommit=False, autoflush=False)

        def override_get_db():
            db: Session = self.Session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db
        self._use_settings(
            environment="development",
            whatsapp_access_token=None,
            whatsapp_phone_number_id=None,
            whatsapp_otp_template_name=None,
        )
        for store in (
            phone_auth._send_log,
            phone_auth._failed_checks,
            phone_auth._local_codes,
        ):
            store.clear()

    def _use_settings(self, **changes) -> None:
        settings = dataclasses.replace(get_settings(), **changes)
        patcher = mock.patch.object(phone_auth, "get_settings", return_value=settings)
        patcher.start()
        self.addCleanup(patcher.stop)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        billing._IN_FLIGHT_EVALS.clear()
        self.engine.dispose()

    def _signup(self, email: str) -> str:
        status, body, _ = call(
            "POST",
            "/api/v1/auth/signup",
            {
                "email": email,
                "password": "password123",
                "full_name": "Test User",
                "consent_accepted": True,
            },
        )
        self.assertEqual(status, 201, body)
        return json.loads(body)["access_token"]

    def _send(self, token: str, phone: str) -> tuple[int, dict]:
        status, body, _ = call("POST", "/api/v1/auth/phone/send-code", {"phone": phone}, token=token)
        return status, json.loads(body)

    def _link(self, token: str, phone: str) -> dict:
        status, sent = self._send(token, phone)
        self.assertEqual(status, 200, sent)
        status, body, _ = call(
            "POST",
            "/api/v1/auth/phone/verify",
            {"phone": phone, "code": sent["dev_code"]},
            token=token,
        )
        verified = json.loads(body)
        self.assertEqual(status, 200, verified)
        return verified

    def test_sign_in_does_not_need_a_phone(self) -> None:
        token = self._signup("plain@example.com")
        status, body, _ = call("GET", "/api/v1/auth/me", token=token)
        self.assertEqual(status, 200, body)
        status, body, _ = call("GET", "/api/v1/billing/entitlement", token=token)
        self.assertEqual(status, 200, body)
        self.assertFalse(json.loads(body)["phone_verified"])

    def test_unauthenticated_send_is_rejected(self) -> None:
        status, _, _ = call("POST", "/api/v1/auth/phone/send-code", {"phone": "9876543210"})
        self.assertEqual(status, 401)

    def test_credit_purchase_does_not_need_a_phone(self) -> None:
        token = self._signup("buyer@example.com")
        with mock.patch.object(billing, "_create_razorpay_order", return_value=("order_test", True)):
            status, body, _ = call("POST", "/api/v1/billing/orders", token=token)
        self.assertEqual(status, 201, body)

        linked = self._link(token, "+91 98765 43210")
        self.assertTrue(linked["verified"])
        self.assertEqual(linked["phone"], "919876543210")

        status, body, _ = call("GET", "/api/v1/billing/entitlement", token=token)
        self.assertTrue(json.loads(body)["phone_verified"])

    def test_same_phone_cannot_unlock_a_second_account(self) -> None:
        first = self._signup("one@example.com")
        self._link(first, "9876543211")
        second = self._signup("two@example.com")
        status, body = self._send(second, "9876543211")
        self.assertEqual(status, 409, body)

    def test_free_evaluation_needs_a_verified_phone(self) -> None:
        token = self._signup("free@example.com")
        status, body, _ = call("GET", "/api/v1/auth/me", token=token)
        user_id = json.loads(body)["user_id"]
        with self.Session() as db:
            import uuid

            with self.assertRaises(Exception) as raised:
                billing.reserve_in_flight_credit(db, uuid.UUID(user_id), 199)
            self.assertEqual(raised.exception.status_code, 403)

        self._link(token, "9876543212")
        with self.Session() as db:
            import uuid

            reservation = billing.reserve_in_flight_credit(db, uuid.UUID(user_id), 199)
            self.assertEqual(reservation.funded_by, "free")
            billing.release_in_flight_credit(reservation)

    def test_pro_order_does_not_need_a_phone(self) -> None:
        token = self._signup("pro@example.com")
        with mock.patch.object(billing, "_create_razorpay_order", return_value=("order_pro_test", True)):
            status, body, _ = call("POST", "/api/v1/billing/pro/orders", token=token)
        self.assertEqual(status, 201, body)

    def test_invalid_numbers_rate_limits_and_wrong_codes(self) -> None:
        token = self._signup("limits@example.com")
        self.assertEqual(self._send(token, "12345")[0], 422)
        self.assertEqual(self._send(token, "5876543210")[0], 400)

        self.assertEqual(self._send(token, "9876543213")[0], 200)
        status, body = self._send(token, "9876543213")
        self.assertEqual(status, 429, body)

        for _ in range(phone_auth.MAX_FAILED_CHECKS):
            status, _, _ = call(
                "POST",
                "/api/v1/auth/phone/verify",
                {"phone": "9876543213", "code": "000000"},
                token=token,
            )
            self.assertEqual(status, 401)
        status, _, _ = call(
            "POST",
            "/api/v1/auth/phone/verify",
            {"phone": "9876543213", "code": "000000"},
            token=token,
        )
        self.assertEqual(status, 429)

    def test_production_without_keys_is_unavailable(self) -> None:
        token = self._signup("prod@example.com")
        self._use_settings(
            environment="production",
            whatsapp_access_token=None,
            whatsapp_phone_number_id=None,
            whatsapp_otp_template_name=None,
        )
        status, body = self._send(token, "9876543214")
        self.assertEqual(status, 503, body)

    def test_whatsapp_is_called_when_configured(self) -> None:
        token = self._signup("sms@example.com")
        self._use_settings(
            whatsapp_access_token="token",
            whatsapp_phone_number_id="12345",
            whatsapp_otp_template_name="reflect_otp",
            whatsapp_otp_template_lang="en",
        )
        sent_codes: list[tuple[str, str]] = []

        def fake_whatsapp(phone: str, code: str) -> None:
            sent_codes.append((phone, code))

        with mock.patch.object(phone_auth, "_send_whatsapp_otp", side_effect=fake_whatsapp):
            status, sent = self._send(token, "9876543215")
            self.assertEqual(status, 200, sent)
            self.assertIsNone(sent["dev_code"])
            self.assertEqual(len(sent_codes), 1)
            self.assertEqual(sent_codes[0][0], "919876543215")
            status, body, _ = call(
                "POST",
                "/api/v1/auth/phone/verify",
                {"phone": "9876543215", "code": sent_codes[0][1]},
                token=token,
            )
            self.assertEqual(status, 200, body)


if __name__ == "__main__":
    unittest.main()
