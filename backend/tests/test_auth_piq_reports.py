import asyncio
import json
import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.database.connection import get_db
import app.database.models  # noqa: F401
from app.main import app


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
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: dict) -> None:
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
        elif message["type"] == "http.response.body":
            response_parts.append(message.get("body", b""))

    await app(scope, receive, send)
    return status_code, b"".join(response_parts)


class AuthPiqReportsEndToEndTest(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        TestingSessionLocal = sessionmaker(bind=self.engine, autocommit=False, autoflush=False)

        def override_get_db():
            db: Session = TestingSessionLocal()
            try:
                yield db
            finally:
                db.close()

        app.dependency_overrides[get_db] = override_get_db

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.engine.dispose()

    def test_signup_requires_consent(self) -> None:
        status, _ = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": "noconsent@example.com",
                    "password": "password123",
                    "full_name": "Test User",
                    "consent_accepted": False,
                },
            )
        )
        self.assertEqual(status, 400)

    def test_full_candidate_journey_and_isolation(self) -> None:
        # 1. Signup User 1
        s1, b1 = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": "aspirant1@example.com",
                    "password": "password123",
                    "full_name": "Aarav Sharma",
                    "target_entry": "CDS",
                    "consent_accepted": True,
                },
            )
        )
        self.assertEqual(s1, 201)
        pending1 = json.loads(b1)
        self.assertTrue(pending1["verification_required"])
        s_verify1, b_verify1 = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/verify-email",
                {"email": "aspirant1@example.com", "code": pending1["dev_code"]},
            )
        )
        self.assertEqual(s_verify1, 200)
        u1 = json.loads(b_verify1)
        token1 = u1["access_token"]
        user1_id = u1["user"]["user_id"]

        # 2. Login & /me
        s_login, b_login = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/login",
                {"email": "aspirant1@example.com", "password": "password123"},
            )
        )
        self.assertEqual(s_login, 200)
        self.assertEqual(json.loads(b_login)["user"]["email"], "aspirant1@example.com")

        s_me, _ = asyncio.run(_asgi_request("GET", "/api/v1/auth/me", token=token1))
        self.assertEqual(s_me, 200)

        # 3. Upsert PIQ & verify self-reported/unverified flags
        s_piq, b_piq = asyncio.run(
            _asgi_request(
                "PUT",
                "/api/v1/piq",
                {
                    "education_summary": "B.Tech Mechanical",
                    "responsibilities_held": "Hostel Secretary",
                },
                token=token1,
            )
        )
        self.assertEqual(s_piq, 200)
        piq_data = json.loads(b_piq)
        self.assertTrue(piq_data["is_self_reported"])
        self.assertFalse(piq_data["is_verified"])

        # 4. Create TAT stimulus, start session, submit response, complete
        s_stim, _ = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/test-engine/stimuli",
                {
                    "test_type": "TAT",
                    "prompt_text": "Synthetic: Two hikers checking a compass.",
                    "media_url": "/media/tat/tat_001.jpeg",
                    "annotation_tags": {"category": "normal"},
                },
            )
        )
        self.assertEqual(s_stim, 201)

        # TAT needs the candidate's gender to pick the right picture pool
        s_no_gender, b_no_gender = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/test-engine/sessions",
                {"user_id": user1_id, "test_type": "TAT", "mode": "practice", "item_count": 1},
            )
        )
        self.assertEqual(s_no_gender, 409)
        self.assertIn("gender", json.loads(b_no_gender)["detail"].lower())

        s_gender, b_gender = asyncio.run(
            _asgi_request(
                "PATCH",
                "/api/v1/auth/me",
                {"full_name": "Aarav Sharma", "gender": "Male", "target_entry": "CDS"},
                token=token1,
            )
        )
        self.assertEqual(s_gender, 200)
        self.assertEqual(json.loads(b_gender)["gender"], "Male")

        s_sess, b_sess = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/test-engine/sessions",
                {"user_id": user1_id, "test_type": "TAT", "mode": "practice", "item_count": 1},
            )
        )
        self.assertEqual(s_sess, 201)
        sess_data = json.loads(b_sess)
        session_id = sess_data["session_id"]
        item_id = sess_data["items"][0]["session_item_id"]

        s_resp, _ = asyncio.run(
            _asgi_request(
                "POST",
                f"/api/v1/test-engine/sessions/{session_id}/responses",
                {
                    "session_item_id": item_id,
                    "response_text": "Vikram checked the map and guided his team safely back to base camp.",
                    "response_duration_seconds": 190,
                },
            )
        )
        self.assertEqual(s_resp, 200)

        s_comp, _ = asyncio.run(
            _asgi_request("POST", f"/api/v1/test-engine/sessions/{session_id}/complete")
        )
        self.assertEqual(s_comp, 200)

        s_otp, b_otp = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/billing/phone/send",
                {"phone": "9876543210"},
                token=token1,
            )
        )
        self.assertEqual(s_otp, 200)
        otp = json.loads(b_otp)["dev_otp"]
        s_phone, _ = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/billing/phone/verify",
                {"phone": "9876543210", "code": otp},
                token=token1,
            )
        )
        self.assertEqual(s_phone, 200)

        # 5. Evaluate saved session & fetch report history
        s_eval, b_eval = asyncio.run(
            _asgi_request(
                "POST",
                f"/api/v1/evaluations/sessions/{session_id}/evaluate",
                token=token1,
            )
        )
        self.assertEqual(s_eval, 200)
        eval_report = json.loads(b_eval)
        self.assertTrue(eval_report["piq_context_used"])

        s_hist, b_hist = asyncio.run(_asgi_request("GET", "/api/v1/reports", token=token1))
        self.assertEqual(s_hist, 200)
        history = json.loads(b_hist)
        self.assertEqual(len(history), 1)
        report_id = history[0]["report_id"]

        s_det, b_det = asyncio.run(
            _asgi_request("GET", f"/api/v1/reports/{report_id}", token=token1)
        )
        self.assertEqual(s_det, 200)
        self.assertEqual(len(json.loads(b_det)["evidence_items"]), 1)

        # 6. User 2 cannot access User 1's session or report
        _, b2 = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": "aspirant2@example.com",
                    "password": "password123",
                    "full_name": "Other User",
                    "consent_accepted": True,
                },
            )
        )
        pending2 = json.loads(b2)
        _, b_verify2 = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/verify-email",
                {"email": "aspirant2@example.com", "code": pending2["dev_code"]},
            )
        )
        token2 = json.loads(b_verify2)["access_token"]
        _, b_otp2 = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/billing/phone/send",
                {"phone": "9988776655"},
                token=token2,
            )
        )
        asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/billing/phone/verify",
                {"phone": "9988776655", "code": json.loads(b_otp2)["dev_otp"]},
                token=token2,
            )
        )

        s_iso_eval, _ = asyncio.run(
            _asgi_request(
                "POST",
                f"/api/v1/evaluations/sessions/{session_id}/evaluate",
                token=token2,
            )
        )
        self.assertEqual(s_iso_eval, 404)

        s_iso_rep, _ = asyncio.run(
            _asgi_request("GET", f"/api/v1/reports/{report_id}", token=token2)
        )
        self.assertEqual(s_iso_rep, 404)

        # 7. User 1 deletes account
        s_del, _ = asyncio.run(_asgi_request("DELETE", "/api/v1/auth/account", token=token1))
        self.assertEqual(s_del, 204)

        s_after, _ = asyncio.run(_asgi_request("GET", "/api/v1/auth/me", token=token1))
        self.assertEqual(s_after, 401)


if __name__ == "__main__":
    unittest.main()
