import asyncio
import json
import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes import auth as auth_routes
from app.core.config import _assert_production_secrets, _safe_admin_secret
from app.core.rate_limit import reset_rate_limits
from app.database.base import Base
from app.database.connection import get_db
import app.database.models  # noqa: F401
from app.main import app

_PASSWORD = "Password123!"


async def _asgi_request(
    method: str,
    path: str,
    payload: dict | None = None,
    token: str | None = None,
) -> tuple[int, bytes]:
    body_bytes = json.dumps(payload).encode("utf-8") if payload is not None else b""
    headers: list[tuple[bytes, bytes]] = [
        (b"content-type", b"application/json"),
        (b"content-length", str(len(body_bytes)).encode("ascii")),
    ]
    if token:
        headers.append((b"authorization", f"Bearer {token}".encode("ascii")))

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method,
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": headers,
        "server": ("127.0.0.1", 8000),
    }

    status_code = 500
    response_parts: list[bytes] = []
    sent = False

    async def receive() -> dict:
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": body_bytes, "more_body": False}
        return {"type": "http.disconnect"}

    async def send(message: dict) -> None:
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
        elif message["type"] == "http.response.body":
            response_parts.append(message.get("body", b""))

    await app(scope, receive, send)
    return status_code, b"".join(response_parts)


class SecurityHardeningTests(unittest.TestCase):
    def setUp(self) -> None:
        reset_rate_limits()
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

    def _signup(self, email: str) -> tuple[str, dict]:
        status, body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": email,
                    "password": _PASSWORD,
                    "full_name": "Test User",
                    "consent_accepted": True,
                },
            )
        )
        self.assertEqual(status, 201)
        payload = json.loads(body)
        return payload["access_token"], payload

    def test_unverified_signup_cannot_start_evaluation(self) -> None:
        token, payload = self._signup("unverified@example.com")
        self.assertFalse(payload["user"]["email_verified"])
        status, body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/evaluations/sessions/00000000-0000-0000-0000-000000000001/evaluate",
                token=token,
            )
        )
        self.assertEqual(status, 403)
        self.assertIn("Verify your email", json.loads(body)["detail"])

    def test_verified_signup_passes_email_gate(self) -> None:
        token, _ = self._signup("verified@example.com")
        code = auth_routes._VERIFY_CODES["verified@example.com"][0]
        status, body = asyncio.run(
            _asgi_request("POST", "/api/v1/auth/verify-email", {"code": code}, token=token)
        )
        self.assertEqual(status, 200)
        self.assertTrue(json.loads(body)["email_verified"])

    def test_forgot_password_does_not_reveal_missing_accounts(self) -> None:
        status, body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/forgot-password",
                {"email": "missing@example.com"},
            )
        )
        self.assertEqual(status, 200)
        payload = json.loads(body)
        self.assertTrue(payload["email_sent"])
        self.assertIn("reset_token", payload)
        self.assertNotIn("No account", payload["message"])

        self._signup("known@example.com")
        known_status, known_body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/forgot-password",
                {"email": "known@example.com"},
            )
        )
        self.assertEqual(known_status, 200)
        known = json.loads(known_body)
        self.assertEqual(known["message"], payload["message"])

    def test_tat_catalog_csv_is_not_public(self) -> None:
        status, _ = asyncio.run(_asgi_request("GET", "/media/tat/annotated_tat.csv"))
        self.assertEqual(status, 404)

    def test_oir_pages_require_login(self) -> None:
        status, _ = asyncio.run(_asgi_request("GET", "/api/v1/screening/oir/pages/p0001.webp"))
        self.assertEqual(status, 401)
        key_status, _ = asyncio.run(
            _asgi_request("GET", "/api/v1/screening/oir/answer-keys/ak_p0001.webp")
        )
        self.assertEqual(key_status, 401)
        nv_status, _ = asyncio.run(
            _asgi_request("GET", "/api/v1/screening/oir/nv/s1_q01_fs_01.webp")
        )
        self.assertEqual(nv_status, 401)

    def test_oir_nv_image_loads_when_logged_in(self) -> None:
        token, payload = self._signup("oir.media@example.com")
        code = auth_routes._VERIFY_CODES["oir.media@example.com"][0]
        verify_status, _ = asyncio.run(
            _asgi_request("POST", "/api/v1/auth/verify-email", {"code": code}, token=token)
        )
        self.assertEqual(verify_status, 200)
        status, body = asyncio.run(
            _asgi_request(
                "GET",
                "/api/v1/screening/oir/nv/s1_q01_fs_01.webp",
                token=token,
            )
        )
        self.assertEqual(status, 200)
        from app.screening.oir_sets import get_oir_nv_image_path

        path = get_oir_nv_image_path("s1_q01_fs_01.webp")
        self.assertIsNotNone(path)
        self.assertGreater(path.stat().st_size, 100)
        _ = payload
        _ = body

    def test_production_rejects_default_secret_key(self) -> None:
        with self.assertRaises(RuntimeError):
            _assert_production_secrets("production", "dev-only-insecure-secret-change-me")
        _assert_production_secrets("development", "dev-only-insecure-secret-change-me")

    def test_compromised_admin_secret_is_disabled(self) -> None:
        self.assertIsNone(_safe_admin_secret(None))
        self.assertEqual(_safe_admin_secret("a-new-admin-secret"), "a-new-admin-secret")
