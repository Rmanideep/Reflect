import asyncio
import json
import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.identity import normalize_email, normalize_indian_mobile
from app.database.base import Base
from app.database.connection import get_db
import app.database.models  # noqa: F401
from app.main import app
from tests.test_auth_piq_reports import _asgi_request


class IdentityHelperTest(unittest.TestCase):
    def test_gmail_aliases_collapse_to_one_address(self) -> None:
        self.assertEqual(normalize_email("Name.Plus+ssb@Gmail.com"), "nameplus@gmail.com")
        self.assertEqual(normalize_email("nameplus@googlemail.com"), "nameplus@gmail.com")
        self.assertEqual(normalize_email("Student@Example.com"), "student@example.com")

    def test_indian_mobile_normalizes_to_e164(self) -> None:
        self.assertEqual(normalize_indian_mobile("98765 43210"), "+919876543210")
        self.assertEqual(normalize_indian_mobile("+91-9876543210"), "+919876543210")
        with self.assertRaises(ValueError):
            normalize_indian_mobile("12345")


class AbuseControlApiTest(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        testing_session = sessionmaker(bind=self.engine, autocommit=False, autoflush=False)

        def override_get_db():
            db: Session = testing_session()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.engine.dispose()

    def _signup_verified(self, email: str) -> str:
        status, body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": email,
                    "password": "password123",
                    "full_name": "Test User",
                    "consent_accepted": True,
                },
            )
        )
        self.assertEqual(status, 201)
        pending = json.loads(body)
        self.assertNotIn("access_token", pending)
        verify_status, verify_body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/verify-email",
                {"email": email, "code": pending["dev_code"]},
            )
        )
        self.assertEqual(verify_status, 200)
        return json.loads(verify_body)["access_token"]

    def test_password_signup_cannot_login_until_email_is_verified(self) -> None:
        status, body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": "fresh@example.com",
                    "password": "password123",
                    "full_name": "Fresh User",
                    "consent_accepted": True,
                },
            )
        )
        self.assertEqual(status, 201)
        self.assertTrue(json.loads(body)["dev_code"])

        login_status, _ = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/login",
                {"email": "fresh@example.com", "password": "password123"},
            )
        )
        self.assertEqual(login_status, 403)

    def test_gmail_alias_cannot_create_a_second_account(self) -> None:
        self._signup_verified("alias.user+one@gmail.com")
        status, _ = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": "aliasuser@googlemail.com",
                    "password": "password123",
                    "full_name": "Alias User",
                    "consent_accepted": True,
                },
            )
        )
        self.assertEqual(status, 409)

        login_status, login_body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/login",
                {"email": "alias.user@gmail.com", "password": "password123"},
            )
        )
        self.assertEqual(login_status, 200)
        self.assertEqual(json.loads(login_body)["user"]["email"], "aliasuser@gmail.com")

    def test_free_evaluation_requires_phone_and_blocks_reuse(self) -> None:
        token1 = self._signup_verified("phone1@example.com")
        status, body = asyncio.run(_asgi_request("GET", "/api/v1/billing/entitlement", token=token1))
        self.assertEqual(status, 200)
        entitlement = json.loads(body)
        self.assertTrue(entitlement["phone_verification_required"])
        self.assertFalse(entitlement["can_start_evaluation"])

        send_status, send_body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/billing/phone/send",
                {"phone": "9123456780"},
                token=token1,
            )
        )
        self.assertEqual(send_status, 200)
        otp = json.loads(send_body)["dev_otp"]

        reuse_status, reuse_body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/billing/phone/send",
                {"phone": "9123456780"},
                token=token1,
            )
        )
        self.assertEqual(reuse_status, 200)
        self.assertIn("still valid", json.loads(reuse_body)["message"])

        verify_status, verify_body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/billing/phone/verify",
                {"phone": "9123456780", "code": otp},
                token=token1,
            )
        )
        self.assertEqual(verify_status, 200)
        verified = json.loads(verify_body)
        self.assertTrue(verified["phone_verified"])
        self.assertTrue(verified["can_start_evaluation"])

        token2 = self._signup_verified("phone2@example.com")
        conflict_status, _ = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/billing/phone/send",
                {"phone": "9123456780"},
                token=token2,
            )
        )
        self.assertEqual(conflict_status, 409)
