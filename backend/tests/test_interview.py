import asyncio
import json
from datetime import datetime, timedelta, timezone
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
from app.database.models.identity import PIQProfile, User
from app.database.models.practice import ProPass
from app.api.routes import interview as interview_routes
from app.interview.curriculum import UNITS, get_all_lessons_ordered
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


def _lesson(lesson_id: str) -> dict:
    return next(lesson for _u, lesson in get_all_lessons_ordered() if lesson["id"] == lesson_id)


class InterviewCourseTest(unittest.TestCase):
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

    def test_curriculum_integrity(self) -> None:
        self.assertEqual(len(UNITS), 6)
        lessons = get_all_lessons_ordered()
        self.assertEqual(len(lessons), 18)

        lesson_ids = [lesson["id"] for _u, lesson in lessons]
        self.assertEqual(len(lesson_ids), len(set(lesson_ids)))

        question_ids = [q["id"] for _u, lesson in lessons for q in lesson["questions"]]
        self.assertEqual(len(question_ids), 55)
        self.assertEqual(len(question_ids), len(set(question_ids)))

    def test_course_answer_save_complete_and_isolation(self) -> None:
        # Signup two users
        s1, b1 = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": "cad1@example.com",
                    "password": "Password123!",
                    "full_name": "Cadet One",
                    "consent_accepted": True,
                },
            )
        )
        self.assertEqual(s1, 201)
        token1 = json.loads(b1)["access_token"]

        _, b2 = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": "cad2@example.com",
                    "password": "Password123!",
                    "full_name": "Cadet Two",
                    "consent_accepted": True,
                },
            )
        )
        token2 = json.loads(b2)["access_token"]

        # Unauthenticated rejected
        s_unauth, _ = asyncio.run(_asgi_request("GET", "/api/v1/interview/course"))
        self.assertEqual(s_unauth, 401)

        # Fetch course
        s_course, b_course = asyncio.run(
            _asgi_request("GET", "/api/v1/interview/course", token=token1)
        )
        self.assertEqual(s_course, 200)
        course = json.loads(b_course)
        self.assertEqual(course["stats"]["xp"], 0)
        self.assertEqual(course["stats"]["total_lessons"], 18)
        self.assertEqual(course["stats"]["current_lesson_id"], "u1-l1")

        # Save answer for u1-l1-q1
        s_save, b_save = asyncio.run(
            _asgi_request(
                "PUT",
                "/api/v1/interview/lessons/u1-l1/answers/u1-l1-q1",
                {
                    "answer_text": "10th: 92%, 12th: 85% PCM, B.Tech CSE: 8.4 CGPA.",
                    "checklist_state": [True, True, True],
                },
                token=token1,
            )
        )
        self.assertEqual(s_save, 200)
        self.assertEqual(json.loads(b_save)["checklist_state"], [True, True, True])

        # Completing with unanswered questions is rejected
        s_partial, b_partial = asyncio.run(
            _asgi_request("POST", "/api/v1/interview/lessons/u1-l1/complete", token=token1)
        )
        self.assertEqual(s_partial, 400)
        self.assertIn("still empty", json.loads(b_partial)["detail"])

        for q in _lesson("u1-l1")["questions"][1:]:
            s_more, _ = asyncio.run(
                _asgi_request(
                    "PUT",
                    f"/api/v1/interview/lessons/u1-l1/answers/{q['id']}",
                    {"answer_text": f"Answer for {q['id']}", "checklist_state": []},
                    token=token1,
                )
            )
            self.assertEqual(s_more, 200)

        # Complete lesson once -> awards 25 XP & streak 1
        s_done, b_done = asyncio.run(
            _asgi_request("POST", "/api/v1/interview/lessons/u1-l1/complete", token=token1)
        )
        self.assertEqual(s_done, 200)
        done1 = json.loads(b_done)
        self.assertTrue(done1["newly_completed"])
        self.assertEqual(done1["xp_awarded"], 25)
        self.assertEqual(done1["stats"]["streak_days"], 1)
        self.assertEqual(done1["stats"]["current_lesson_id"], "u1-l2")

        # Re-completing is idempotent (0 extra XP)
        _, b_done2 = asyncio.run(
            _asgi_request("POST", "/api/v1/interview/lessons/u1-l1/complete", token=token1)
        )
        done2 = json.loads(b_done2)
        self.assertFalse(done2["newly_completed"])
        self.assertEqual(done2["xp_awarded"], 0)
        self.assertEqual(done2["stats"]["xp"], 25)

        # User 2 is isolated
        _, b_u2 = asyncio.run(
            _asgi_request("GET", "/api/v1/interview/lessons/u1-l1", token=token2)
        )
        u2_lesson = json.loads(b_u2)
        self.assertFalse(u2_lesson["completed"])
        self.assertEqual(u2_lesson["answers"], {})
        self.assertFalse(u2_lesson["pro_active"])

        # Free user cannot run AI analysis (402)
        s_free_ai, _ = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/interview/lessons/u1-l1/answers/u1-l1-q1/analyze",
                token=token1,
            )
        )
        self.assertEqual(s_free_ai, 402)

        # Free user CAN export PDF, containing only recorded response (no analysis)
        s_free_pdf, free_pdf_bytes = asyncio.run(
            _asgi_request(
                "GET",
                "/api/v1/interview/lessons/u1-l1/pdf",
                token=token1,
            )
        )
        self.assertEqual(s_free_pdf, 200)
        free_doc = pymupdf.open(stream=free_pdf_bytes, filetype="pdf")
        free_text = "\n".join(page.get_text("text") for page in free_doc)
        self.assertIn("Recorded Responses Only", free_text)
        self.assertIn("B.Tech CSE: 8.4 CGPA", free_text)
        self.assertNotIn("Better Wording:", free_text)
        self.assertNotIn("OLQs Shown:", free_text)

        # Free user cannot access or generate personalized PIQ lesson (402)
        s_free_piq_get, _ = asyncio.run(
            _asgi_request("GET", "/api/v1/interview/lessons/piq-personal", token=token1)
        )
        self.assertEqual(s_free_piq_get, 402)
        s_free_piq_gen, _ = asyncio.run(
            _asgi_request("POST", "/api/v1/interview/piq-lesson/generate", token=token1)
        )
        self.assertEqual(s_free_piq_gen, 402)

        # Grant active Pro pass and PIQ profile to User 1
        db_override = next(app.dependency_overrides[get_db]())
        u1 = db_override.query(User).filter(User.email == "cad1@example.com").one()
        now = datetime.now(timezone.utc)
        db_override.add(
            ProPass(
                user_id=u1.id,
                razorpay_order_id="test_pro_order_1",
                amount_paise=29900,
                status="paid",
                starts_at=now - timedelta(days=1),
                ends_at=now + timedelta(days=29),
                paid_at=now - timedelta(days=1),
            )
        )
        db_override.add(
            PIQProfile(
                user_id=u1.id,
                education_summary="B.Tech CSE, 8.4 CGPA",
                activities_and_sports="Inter-hostel football defender",
                responsibilities_held="Hostel Mess Secretary",
            )
        )
        db_override.commit()
        db_override.close()

        mock_piq_qs = [
            {
                "id": "piq-personal-q1",
                "prompt": "As Hostel Mess Secretary, what concrete problem did you solve?",
                "olqs": ["Organizing Ability", "Initiative"],
                "audience": "all",
                "follow_up": "How did you handle complaints?",
                "checklist": ["Exact role", "Action taken", "Outcome"],
            }
        ]
        with patch("app.api.routes.interview.generate_piq_questions", return_value=mock_piq_qs):
            s_piq_gen, b_piq_gen = asyncio.run(
                _asgi_request("POST", "/api/v1/interview/piq-lesson/generate", token=token1)
            )
        self.assertEqual(s_piq_gen, 200)
        self.assertTrue(json.loads(b_piq_gen)["generated"])

        s_piq_get, b_piq_get = asyncio.run(
            _asgi_request("GET", "/api/v1/interview/lessons/piq-personal", token=token1)
        )
        self.assertEqual(s_piq_get, 200)
        self.assertEqual(
            json.loads(b_piq_get)["lesson"]["questions"][0]["id"],
            "piq-personal-q1",
        )

        mock_analysis = {
            "olqs": ["Effective Intelligence", "Power of Expression"],
            "strengths": "Clear chronological breakdown with accurate scores.",
            "improvements": ["Add a one-line lesson from your 12th grade shift."],
            "better_wording": "I scored 92% in 10th, 85% in 12th PCM, and hold an 8.4 CGPA in B.Tech CSE.",
            "model_provider": "mock",
            "model_identifier": "mock-v1",
        }
        with patch("app.api.routes.interview.analyze_interview_answer", return_value=mock_analysis):
            s_pro_ai, b_pro_ai = asyncio.run(
                _asgi_request(
                    "POST",
                    "/api/v1/interview/lessons/u1-l1/answers/u1-l1-q1/analyze",
                    token=token1,
                )
            )
        self.assertEqual(s_pro_ai, 200)
        self.assertEqual(
            json.loads(b_pro_ai)["ai_analysis"]["olqs"],
            ["Effective Intelligence", "Power of Expression"],
        )

        # Pro PDF export DOES include OLQ tags, better wording, and improvements
        s_pro_pdf, pro_pdf_bytes = asyncio.run(
            _asgi_request(
                "GET",
                "/api/v1/interview/lessons/u1-l1/pdf",
                token=token1,
            )
        )
        self.assertEqual(s_pro_pdf, 200)
        pro_doc = pymupdf.open(stream=pro_pdf_bytes, filetype="pdf")
        pro_text = "\n".join(page.get_text("text") for page in pro_doc)
        self.assertIn("Pro Export", pro_text)
        self.assertIn("OLQs Shown: Effective Intelligence, Power of Expression", pro_text)
        self.assertIn("Better Wording:", pro_text)
        self.assertIn("Add a one-line lesson from your 12th grade shift.", pro_text)

    def _signup(self, email: str) -> str:
        status_code, body = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": email,
                    "password": "Password123!",
                    "full_name": "Cadet",
                    "consent_accepted": True,
                },
            )
        )
        self.assertEqual(status_code, 201)
        return json.loads(body)["access_token"]

    def _answer_all(self, token: str, lesson_id: str) -> None:
        for q in _lesson(lesson_id)["questions"]:
            status_code, _ = asyncio.run(
                _asgi_request(
                    "PUT",
                    f"/api/v1/interview/lessons/{lesson_id}/answers/{q['id']}",
                    {"answer_text": f"My answer to {q['id']}", "checklist_state": []},
                    token=token,
                )
            )
            self.assertEqual(status_code, 200, lesson_id)

    def _complete(self, token: str, lesson_id: str) -> dict:
        status_code, body = asyncio.run(
            _asgi_request("POST", f"/api/v1/interview/lessons/{lesson_id}/complete", token=token)
        )
        self.assertEqual(status_code, 200, body)
        return json.loads(body)

    def test_lessons_unlock_in_order(self) -> None:
        token = self._signup("seq1@example.com")
        ordered = get_all_lessons_ordered()
        ids = [lesson["id"] for _u, lesson in ordered]

        _, body = asyncio.run(_asgi_request("GET", "/api/v1/interview/course", token=token))
        course = json.loads(body)
        flat = [lesson for unit in course["units"] for lesson in unit["lessons"]]
        self.assertEqual([lesson["id"] for lesson in flat], ids)
        self.assertFalse(flat[0]["locked"])
        self.assertTrue(all(lesson["locked"] for lesson in flat[1:]))
        self.assertFalse(course["units"][0]["locked"])
        self.assertTrue(all(unit["locked"] for unit in course["units"][1:]))

        second = ids[1]
        q_second = _lesson(second)["questions"][0]["id"]
        locked_calls = [
            ("GET", f"/api/v1/interview/lessons/{second}", None),
            (
                "PUT",
                f"/api/v1/interview/lessons/{second}/answers/{q_second}",
                {"answer_text": "sneaky", "checklist_state": []},
            ),
            ("POST", f"/api/v1/interview/lessons/{second}/complete", None),
            ("GET", f"/api/v1/interview/lessons/{second}/pdf", None),
            ("GET", f"/api/v1/interview/lessons/{ids[-1]}", None),
        ]
        for method, path, payload in locked_calls:
            status_code, resp = asyncio.run(_asgi_request(method, path, payload, token=token))
            self.assertEqual(status_code, 403, path)
            self.assertIn("to unlock this lesson", json.loads(resp)["detail"])

        # Nothing was written by the blocked save
        db = next(app.dependency_overrides[get_db]())
        from app.database.models.interview import InterviewAnswer

        self.assertEqual(db.query(InterviewAnswer).count(), 0)
        db.close()

        # Walk the whole course in order; each step unlocks exactly the next lesson
        for idx, lesson_id in enumerate(ids):
            self._answer_all(token, lesson_id)
            done = self._complete(token, lesson_id)
            self.assertTrue(done["newly_completed"])
            expected_next = ids[idx + 1] if idx + 1 < len(ids) else None
            self.assertEqual(done["stats"]["current_lesson_id"], expected_next)
            if expected_next:
                status_code, _ = asyncio.run(
                    _asgi_request("GET", f"/api/v1/interview/lessons/{expected_next}", token=token)
                )
                self.assertEqual(status_code, 200)
            if idx + 2 < len(ids):
                status_code, _ = asyncio.run(
                    _asgi_request("GET", f"/api/v1/interview/lessons/{ids[idx + 2]}", token=token)
                )
                self.assertEqual(status_code, 403)

        _, body = asyncio.run(_asgi_request("GET", "/api/v1/interview/course", token=token))
        course = json.loads(body)
        self.assertEqual(course["stats"]["completed_lessons"], len(ids))
        self.assertEqual(
            course["stats"]["xp"], sum(int(lesson["xp"]) for _u, lesson in ordered)
        )
        self.assertFalse(any(unit["locked"] for unit in course["units"]))

        # Completed lessons stay open and re-completing awards no XP, even if an answer was cleared
        first_q = _lesson(ids[0])["questions"][0]["id"]
        asyncio.run(
            _asgi_request(
                "PUT",
                f"/api/v1/interview/lessons/{ids[0]}/answers/{first_q}",
                {"answer_text": "", "checklist_state": []},
                token=token,
            )
        )
        again = self._complete(token, ids[0])
        self.assertFalse(again["newly_completed"])
        self.assertEqual(again["xp_awarded"], 0)

    def test_unit_unlocks_only_after_previous_ciq(self) -> None:
        token = self._signup("seq2@example.com")
        first_unit = UNITS[0]
        for lesson in first_unit["lessons"][:-1]:
            self._answer_all(token, lesson["id"])
            self._complete(token, lesson["id"])

        _, body = asyncio.run(_asgi_request("GET", "/api/v1/interview/course", token=token))
        course = json.loads(body)
        self.assertTrue(course["units"][1]["locked"])

        last = first_unit["lessons"][-1]["id"]
        self._answer_all(token, last)
        self._complete(token, last)

        _, body = asyncio.run(_asgi_request("GET", "/api/v1/interview/course", token=token))
        course = json.loads(body)
        self.assertFalse(course["units"][1]["locked"])
        self.assertFalse(course["units"][1]["lessons"][0]["locked"])
        self.assertTrue(course["units"][1]["lessons"][1]["locked"])
        self.assertTrue(course["units"][2]["locked"])

    def test_progress_and_locks_are_per_user(self) -> None:
        token_a = self._signup("seqa@example.com")
        token_b = self._signup("seqb@example.com")
        first = get_all_lessons_ordered()[0][1]["id"]
        second = get_all_lessons_ordered()[1][1]["id"]

        self._answer_all(token_a, first)
        self._complete(token_a, first)

        status_a, _ = asyncio.run(
            _asgi_request("GET", f"/api/v1/interview/lessons/{second}", token=token_a)
        )
        status_b, _ = asyncio.run(
            _asgi_request("GET", f"/api/v1/interview/lessons/{second}", token=token_b)
        )
        self.assertEqual(status_a, 200)
        self.assertEqual(status_b, 403)

        _, body_b = asyncio.run(
            _asgi_request("GET", f"/api/v1/interview/lessons/{first}", token=token_b)
        )
        lesson_b = json.loads(body_b)
        self.assertEqual(lesson_b["answers"], {})
        self.assertFalse(lesson_b["completed"])

        # B cannot complete A's lesson by riding on A's answers
        status_code, _ = asyncio.run(
            _asgi_request("POST", f"/api/v1/interview/lessons/{first}/complete", token=token_b)
        )
        self.assertEqual(status_code, 400)

    def test_question_from_another_lesson_is_rejected(self) -> None:
        token = self._signup("seq3@example.com")
        first = get_all_lessons_ordered()[0][1]["id"]
        other_q = get_all_lessons_ordered()[1][1]["questions"][0]["id"]
        status_code, _ = asyncio.run(
            _asgi_request(
                "PUT",
                f"/api/v1/interview/lessons/{first}/answers/{other_q}",
                {"answer_text": "cross-lesson write", "checklist_state": []},
                token=token,
            )
        )
        self.assertEqual(status_code, 404)

    def test_tts_locks_to_indian_prabhat_voice(self) -> None:
        s_signup, b_signup = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/auth/signup",
                {
                    "email": "tts-free@example.com",
                    "password": "Password123!",
                    "full_name": "Cadet Tts",
                    "consent_accepted": True,
                },
            )
        )
        self.assertEqual(s_signup, 201, b_signup.decode())
        token = json.loads(b_signup)["access_token"]
        s_free, _ = asyncio.run(
            _asgi_request(
                "POST",
                "/api/v1/interview/tts",
                {"text": "Tell me about yourself.", "voice": "en-US-GuyNeural"},
                token=token,
            )
        )
        self.assertEqual(s_free, 402)

        db_override = next(app.dependency_overrides[get_db]())
        user = db_override.query(User).filter(User.email == "tts-free@example.com").one()
        now = datetime.now(timezone.utc)
        db_override.add(
            ProPass(
                user_id=user.id,
                razorpay_order_id="tts_pro_1",
                amount_paise=29900,
                status="paid",
                starts_at=now - timedelta(days=1),
                ends_at=now + timedelta(days=29),
                paid_at=now - timedelta(days=1),
            )
        )
        db_override.commit()
        db_override.close()

        captured: dict[str, str] = {}

        class _FakeCommunicate:
            def __init__(self, text: str, voice: str, rate: str = "+0%", pitch: str = "+0Hz"):
                captured["text"] = text
                captured["voice"] = voice
                captured["rate"] = rate
                captured["pitch"] = pitch

            async def stream(self):
                yield {"type": "audio", "data": b"ID3" + b"\x00" * 128}

        with patch("edge_tts.Communicate", _FakeCommunicate):
            status_code, audio = asyncio.run(
                _asgi_request(
                    "POST",
                    "/api/v1/interview/tts",
                    {
                        "text": "Tell me about yourself.",
                        "voice": "en-US-GuyNeural",
                        "pitch": "+12Hz",
                        "rate": "-20%",
                    },
                    token=token,
                )
            )

        self.assertEqual(status_code, 200, audio[:200])
        self.assertGreater(len(audio), 64)
        self.assertEqual(captured["voice"], "en-IN-PrabhatNeural")
        self.assertEqual(captured["rate"], "+8%")
        self.assertEqual(captured["pitch"], "-8Hz")
        self.assertEqual(captured["text"], "Tell me about yourself.")

        class _FallbackCommunicate:
            def __init__(self, text: str, voice: str, rate: str = "+0%", pitch: str = "+0Hz"):
                captured["voice"] = voice
                self.voice = voice

            async def stream(self):
                if self.voice == "en-IN-PrabhatNeural":
                    raise RuntimeError("Prabhat unavailable")
                yield {"type": "audio", "data": b"ID3" + b"\x01" * 128}

        with patch("edge_tts.Communicate", _FallbackCommunicate):
            fallback_status, fallback_audio = asyncio.run(
                _asgi_request(
                    "POST",
                    "/api/v1/interview/tts",
                    {"text": "Why do you want to join the armed forces?"},
                    token=token,
                )
            )

        self.assertEqual(fallback_status, 200, fallback_audio[:200])
        self.assertGreater(len(fallback_audio), 64)
        self.assertEqual(captured["voice"], "en-IN-NeerjaNeural")
        interview_routes._TTS_ACTIVE_VOICE = interview_routes._TTS_LOCKED_DEFAULT_VOICE
        interview_routes._TTS_CACHE.clear()

    def test_whitespace_answers_do_not_count(self) -> None:
        token = self._signup("seq4@example.com")
        first = get_all_lessons_ordered()[0][1]["id"]
        for q in _lesson(first)["questions"]:
            asyncio.run(
                _asgi_request(
                    "PUT",
                    f"/api/v1/interview/lessons/{first}/answers/{q['id']}",
                    {"answer_text": "   \n  ", "checklist_state": []},
                    token=token,
                )
            )
        status_code, _ = asyncio.run(
            _asgi_request("POST", f"/api/v1/interview/lessons/{first}/complete", token=token)
        )
        self.assertEqual(status_code, 400)


if __name__ == "__main__":
    unittest.main()
