import dataclasses
import json
import unittest
from unittest import mock

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes import phone_auth
from app.core.config import get_settings
from app.database.base import Base
from app.database.connection import get_db
import app.database.models  # noqa: F401
from app.main import app
from tests.test_practice_pro import call


class PhoneAuthTest(unittest.TestCase):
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
        self._use_settings(environment="development", msg91_auth_key=None, msg91_template_id=None)
        for store in (phone_auth._send_log, phone_auth._failed_checks, phone_auth._local_codes):
            store.clear()

    def _use_settings(self, **changes) -> None:
        settings = dataclasses.replace(get_settings(), **changes)
        patcher = mock.patch.object(phone_auth, "get_settings", return_value=settings)
        patcher.start()
        self.addCleanup(patcher.stop)

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.engine.dispose()

    def _send(self, phone: str) -> tuple[int, dict]:
        status, body, _ = call("POST", "/api/v1/auth/phone/send-code", {"phone": phone})
        return status, json.loads(body)

    def test_new_number_signs_up_with_email_then_signs_in(self) -> None:
        status, sent = self._send("+91 98765 43210")
        self.assertEqual(status, 200, sent)
        self.assertEqual(sent["phone"], "919876543210")
        code = sent["dev_code"]

        status, body, _ = call(
            "POST", "/api/v1/auth/phone/verify", {"phone": "9876543210", "code": code}
        )
        verified = json.loads(body)
        self.assertEqual(status, 200, verified)
        self.assertEqual(verified["status"], "needs_email")

        status, body, _ = call(
            "POST",
            "/api/v1/auth/phone/complete",
            {
                "phone_token": verified["phone_token"],
                "email": "Phone.User@example.com",
                "full_name": "Phone User",
                "consent_accepted": True,
            },
        )
        created = json.loads(body)
        self.assertEqual(status, 201, created)
        self.assertEqual(created["user"]["email"], "phone.user@example.com")

        status, me, _ = call("GET", "/api/v1/auth/me", token=created["access_token"])
        self.assertEqual(status, 200)

        phone_auth._send_log.clear()
        _, sent = self._send("09876543210")
        status, body, _ = call(
            "POST", "/api/v1/auth/phone/verify", {"phone": "9876543210", "code": sent["dev_code"]}
        )
        signed_in = json.loads(body)
        self.assertEqual(signed_in["status"], "signed_in")
        self.assertEqual(signed_in["user"]["user_id"], created["user"]["user_id"])

    def test_existing_email_is_not_taken_over(self) -> None:
        call(
            "POST",
            "/api/v1/auth/signup",
            {
                "email": "owner@example.com",
                "password": "password123",
                "full_name": "Owner",
                "consent_accepted": True,
            },
        )
        _, sent = self._send("9876543211")
        _, body, _ = call(
            "POST", "/api/v1/auth/phone/verify", {"phone": "9876543211", "code": sent["dev_code"]}
        )
        token = json.loads(body)["phone_token"]
        status, body, _ = call(
            "POST",
            "/api/v1/auth/phone/complete",
            {"phone_token": token, "email": "owner@example.com", "full_name": "X", "consent_accepted": True},
        )
        self.assertEqual(status, 409, body)

    def test_phone_token_cannot_be_used_as_login_token(self) -> None:
        _, sent = self._send("9876543212")
        _, body, _ = call(
            "POST", "/api/v1/auth/phone/verify", {"phone": "9876543212", "code": sent["dev_code"]}
        )
        token = json.loads(body)["phone_token"]
        status, _, _ = call("GET", "/api/v1/auth/me", token=token)
        self.assertEqual(status, 401)

    def test_invalid_numbers_rate_limits_and_wrong_codes(self) -> None:
        self.assertEqual(self._send("12345")[0], 422)
        self.assertEqual(self._send("5876543210")[0], 400)

        self.assertEqual(self._send("9876543213")[0], 200)
        status, body = self._send("9876543213")
        self.assertEqual(status, 429, body)

        for _ in range(phone_auth.MAX_FAILED_CHECKS):
            status, _, _ = call(
                "POST", "/api/v1/auth/phone/verify", {"phone": "9876543213", "code": "000000"}
            )
            self.assertEqual(status, 401)
        status, _, _ = call(
            "POST", "/api/v1/auth/phone/verify", {"phone": "9876543213", "code": "000000"}
        )
        self.assertEqual(status, 429)

    def test_production_without_keys_is_unavailable(self) -> None:
        self._use_settings(environment="production", msg91_auth_key=None, msg91_template_id=None)
        status, body = self._send("9876543214")
        self.assertEqual(status, 503, body)

    def test_msg91_is_called_when_configured(self) -> None:
        self._use_settings(msg91_auth_key="key", msg91_template_id="tmpl")
        calls: list[tuple[str, str, dict]] = []

        def fake_msg91(method: str, path: str, params: dict) -> dict:
            calls.append((method, path, params))
            return {"type": "success"}

        with mock.patch.object(phone_auth, "_msg91", side_effect=fake_msg91):
            status, sent = self._send("9876543215")
            self.assertEqual(status, 200, sent)
            self.assertIsNone(sent["dev_code"])
            status, body, _ = call(
                "POST", "/api/v1/auth/phone/verify", {"phone": "9876543215", "code": "123456"}
            )
            self.assertEqual(json.loads(body)["status"], "needs_email")
        self.assertEqual(calls[0][2]["template_id"], "tmpl")
        self.assertEqual(calls[0][2]["mobile"], "919876543215")
        self.assertEqual(calls[1], ("GET", "/verify", {"otp": "123456", "mobile": "919876543215"}))


if __name__ == "__main__":
    unittest.main()
