import asyncio
from datetime import datetime, timedelta, timezone
import json
from unittest.mock import patch
import unittest

import pymupdf
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.rate_limit import reset_rate_limits
from app.database.base import Base
from app.database.connection import get_db
import app.database.models  # noqa: F401
from app.database.models.identity import User
from app.database.models.practice import ProPass
from app.lecturette.cards import LECTURETTE_CARDS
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


class LecturetteTest(unittest.TestCase):
    def setUp(self) -> None:
        reset_rate_limits()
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

    def test_cards_structure(self) -> None:
        self.assertEqual(len(LECTURETTE_CARDS), 50)
        for card in LECTURETTE_CARDS:
            topics = card["topics"]
            self.assertEqual(len(topics), 4)
            self.assertEqual(
                [topic["level"] for topic in topics],
                [
                    "Easy",
                    "Social / Economic",
                    "Defence / Current Affairs",
                    "Abstract / Conceptual",
                ],
            )
            titles = [topic["title"] for topic in topics]
            self.assertEqual(len(set(titles)), 4)

    def test_free_vs_pro_lecturette_flow(self) -> None:
        s1, b1 = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": "lec1@example.com",
                    "password": "Password123!",
                    "full_name": "Cadet Lec",
                    "consent_accepted": True,
                },
            )
        )
        self.assertEqual(s1, 201, b1.decode())
        token = json.loads(b1)["access_token"]

        s_cards, b_cards = asyncio.run(_asgi_request("GET", "/api/v1/lecturette/cards", token=token))
        self.assertEqual(s_cards, 200)
        self.assertEqual(len(json.loads(b_cards)["cards"]), 50)

        s_custom, b_custom = asyncio.run(_asgi_request("GET", "/api/v1/lecturette/cards/custom", token=token))
        self.assertEqual(s_custom, 200)
        self.assertEqual(len(json.loads(b_custom)["card"]["topics"]), 4)

        s_att, b_att = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/lecturette/attempts",
                {
                    "card_id": "card-01",
                    "topic_title": "Importance of Discipline",
                    "topic_level": "Easy",
                    "prep_notes": "Intro, habits, team impact.",
                    "speech_text": (
                        "Discipline shapes daily consistency. In sports and academics, small routines "
                        "build reliability under pressure and help teams trust each other."
                    ),
                    "duration_seconds": 145,
                },
                token=token,
            )
        )
        self.assertEqual(s_att, 201)
        attempt_id = json.loads(b_att)["id"]

        # Free user blocked from AI analysis (402)
        s_free_ai, _ = asyncio.run(
            _asgi_request("POST", f"/api/v1/lecturette/attempts/{attempt_id}/analyze", token=token)
        )
        self.assertEqual(s_free_ai, 402)

        # Free user PDF contains transcript only, no AI analysis
        s_free_pdf, free_pdf = asyncio.run(
            _asgi_request("GET", f"/api/v1/lecturette/attempts/{attempt_id}/pdf", token=token)
        )
        self.assertEqual(s_free_pdf, 200)
        free_text = "\n".join(p.get_text("text") for p in pymupdf.open(stream=free_pdf, filetype="pdf"))
        self.assertIn("Recorded Talk Only", free_text)
        self.assertIn("Importance of Discipline", free_text)
        self.assertNotIn("GTO AI Analysis (Pro)", free_text)

        # Grant Pro pass
        db_override = next(app.dependency_overrides[get_db]())
        u = db_override.query(User).filter(User.email == "lec1@example.com").one()
        now = datetime.now(timezone.utc)
        db_override.add(
            ProPass(
                user_id=u.id,
                razorpay_order_id="lec_pro_1",
                amount_paise=29900,
                status="paid",
                starts_at=now - timedelta(days=1),
                ends_at=now + timedelta(days=29),
                paid_at=now - timedelta(days=1),
            )
        )
        db_override.commit()
        db_override.close()

        mock_analysis = {
            "olqs": ["Power of Expression", "Organizing Ability"],
            "structure": {
                "intro": "Clear, direct opening.",
                "body": "Good link between habits and team trust.",
                "conclusion": "Add a crisp closing takeaway.",
            },
            "strengths": "Steady practical framing.",
            "improvements": ["Add one concrete personal example."],
            "better_opening": "Discipline is what keeps a team steady when motivation fades.",
            "model_provider": "mock",
            "model_identifier": "mock-v1",
        }
        with patch("app.api.routes.lecturette.analyze_lecturette_talk", return_value=mock_analysis):
            s_pro_ai, b_pro_ai = asyncio.run(
                _asgi_request("POST", f"/api/v1/lecturette/attempts/{attempt_id}/analyze", token=token)
            )
        self.assertEqual(s_pro_ai, 200)
        self.assertEqual(json.loads(b_pro_ai)["ai_analysis"]["olqs"], ["Power of Expression", "Organizing Ability"])

        # Pro PDF includes AI analysis
        s_pro_pdf, pro_pdf = asyncio.run(
            _asgi_request("GET", f"/api/v1/lecturette/attempts/{attempt_id}/pdf", token=token)
        )
        self.assertEqual(s_pro_pdf, 200)
        pro_text = "\n".join(p.get_text("text") for p in pymupdf.open(stream=pro_pdf, filetype="pdf"))
        self.assertIn("GTO Speech & AI Analysis (Pro)", pro_text)
        self.assertIn("Stronger Opening Hook", pro_text)

        # Delete attempt
        s_del, _ = asyncio.run(
            _asgi_request("DELETE", f"/api/v1/lecturette/attempts/{attempt_id}", token=token)
        )
        self.assertEqual(s_del, 204)
        _, b_list_after = asyncio.run(_asgi_request("GET", "/api/v1/lecturette/attempts", token=token))
        self.assertEqual(len(json.loads(b_list_after)["attempts"]), 0)


if __name__ == "__main__":
    unittest.main()
