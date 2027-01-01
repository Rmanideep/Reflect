import asyncio
from collections import Counter
import dataclasses
from datetime import datetime, timedelta, timezone
import json
import unittest
from unittest import mock
import uuid

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes import billing
from app.core.config import get_settings
from app.core.rate_limit import reset_rate_limits
from app.database.base import Base
from app.database.connection import get_db
import app.database.models  # noqa: F401
from app.database.models.practice import EvaluationRequest, ProPass
from app.database.models.test_engine import TestContent
from app.main import app
from app.test_engine import service
from app.test_engine.practice_sets import build_practice_sets


async def _request(
    method: str,
    path: str,
    payload: dict | None = None,
    token: str | None = None,
) -> tuple[int, bytes, dict[str, str]]:
    path, _, query = path.partition("?")
    body = json.dumps(payload).encode("utf-8") if payload is not None else b""
    headers = [
        (b"content-type", b"application/json"),
        (b"content-length", str(len(body)).encode("ascii")),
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
        "query_string": query.encode("ascii"),
        "headers": headers,
        "server": ("127.0.0.1", 8000),
    }
    status_code = 500
    parts: list[bytes] = []
    response_headers: dict[str, str] = {}
    sent = False

    async def receive() -> dict:
        nonlocal sent
        if not sent:
            sent = True
            return {"type": "http.request", "body": body, "more_body": False}
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(message: dict) -> None:
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
            response_headers.update(
                {k.decode().lower(): v.decode() for k, v in message.get("headers", [])}
            )
        elif message["type"] == "http.response.body":
            parts.append(message.get("body", b""))

    await app(scope, receive, send)
    return status_code, b"".join(parts), response_headers


def call(method: str, path: str, payload: dict | None = None, token: str | None = None):
    return asyncio.run(_request(method, path, payload, token))


def _hold(db: Session, user_id: uuid.UUID) -> uuid.UUID:
    """A pending evaluation request for a reservation to hold its allowance on."""
    row = EvaluationRequest(user_id=user_id, fingerprint=uuid.uuid4().hex, status="pending")
    db.add(row)
    db.commit()
    return row.id


def _tat(gender: str, category: str, i: int) -> TestContent:
    return TestContent(
        id=uuid.uuid4(),
        test_type_id=uuid.uuid4(),
        media_url=f"/media/tat/{gender}-{category}-{i}.jpg",
        annotation_tags={"category": category, "gender_focus": gender},
        is_active=True,
    )


class PracticeSetBuilderTest(unittest.TestCase):
    def _pool(self) -> list[TestContent]:
        pool: list[TestContent] = []
        for gender in ("male", "female", "neutral"):
            for category, n in {"negative": 3, "hazy": 2, "normal": 12, "moderate": 15}.items():
                pool.extend(_tat(gender, category, i) for i in range(n))
        return pool

    def test_tat_sets_are_balanced_gendered_and_stable(self) -> None:
        pool = self._pool()
        male = build_practice_sets("TAT", pool, "male")
        again = build_practice_sets("TAT", list(reversed(pool)), "male")
        self.assertEqual(
            [[i.media_url for i in s.items] for s in male],
            [[i.media_url for i in s.items] for s in again],
        )
        # 54 male + neutral normal/moderate pictures make 6 sets of 9
        self.assertEqual(len(male), 6)
        core_seen: list[str] = []
        for s in male:
            counts = Counter(i.annotation_tags["category"] for i in s.items)
            self.assertEqual(len(s.items), 11)
            self.assertEqual(counts["negative"], 1)
            self.assertEqual(counts["hazy"], 1)
            self.assertEqual(counts["normal"] + counts["moderate"], 9)
            self.assertGreaterEqual(counts["normal"], 3)
            self.assertNotIn("female", {i.annotation_tags["gender_focus"] for i in s.items})
            core_seen += [
                i.media_url for i in s.items if i.annotation_tags["category"] in ("normal", "moderate")
            ]
        self.assertEqual(len(core_seen), len(set(core_seen)))

        female = build_practice_sets("TAT", pool, "female")
        for s in female:
            self.assertNotIn("male", {i.annotation_tags["gender_focus"] for i in s.items})

    def test_wat_sets_cap_negatives_and_repeat_one_word(self) -> None:
        words = [
            TestContent(
                id=uuid.uuid4(),
                test_type_id=uuid.uuid4(),
                prompt_text=f"{cat}-{i}",
                annotation_tags={"category": cat},
                is_active=True,
            )
            for cat, n in {"positive": 40, "neutral": 50, "negative": 40}.items()
            for i in range(n)
        ]
        sets = build_practice_sets("WAT", words)
        self.assertEqual(len(sets), 2)
        for s in sets:
            self.assertEqual(len(s.items), 60)
            ids = [w.id for w in s.items]
            self.assertEqual(len(set(ids)), 59)
            dup = next(i for i, c in Counter(ids).items() if c == 2)
            first, second = [idx for idx, w in enumerate(ids) if w == dup]
            self.assertGreaterEqual(second - first, 10)
            negatives = {w.id for w in s.items if w.annotation_tags["category"] == "negative"}
            self.assertLessEqual(len(negatives), 59 // 3)


class ProPracticeFlowTest(unittest.TestCase):
    def setUp(self) -> None:
        reset_rate_limits()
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
        sandbox = dataclasses.replace(
            get_settings(),
            razorpay_key_id=None,
            razorpay_key_secret=None,
            pro_full_evaluations_per_pass=0,
            pro_daily_evaluation_limit=5,
        )
        self.sandbox = sandbox
        patcher = mock.patch.object(billing, "get_settings", return_value=sandbox)
        patcher.start()
        self.addCleanup(patcher.stop)
        with self.Session() as db:
            wat = service.ensure_default_test_types(db)["WAT"]
            for cat, n in {"positive": 40, "neutral": 50, "negative": 40}.items():
                for i in range(n):
                    db.add(
                        TestContent(
                            test_type_id=wat.id,
                            prompt_text=f"{cat}word{i}",
                            annotation_tags={"category": cat},
                            is_active=True,
                        )
                    )
            db.commit()

    def tearDown(self) -> None:
        app.dependency_overrides.clear()
        self.engine.dispose()

    def _signup(self, email: str, **profile) -> tuple[str, str]:
        status, body, _ = call(
            "POST",
            "/api/v1/auth/signup",
            {"email": email, "password": "Password123!", "consent_accepted": True, **profile},
        )
        self.assertEqual(status, 201, body)
        data = json.loads(body)
        return data["access_token"], data["user"]["user_id"]

    def _buy_pro(self, token: str) -> dict:
        status, body, _ = call("POST", "/api/v1/billing/pro/orders", token=token)
        self.assertEqual(status, 201, body)
        order = json.loads(body)
        self.assertTrue(order["is_sandbox"])
        self.assertEqual(order["price_inr"], 299)
        status, body, _ = call(
            "POST", "/api/v1/billing/pro/verify", {"razorpay_order_id": order["order_id"]}, token
        )
        self.assertEqual(status, 200, body)
        return json.loads(body)

    def test_profile_details_are_mandatory_to_start(self) -> None:
        token, user_id = self._signup("partial@example.com", full_name="Partial", gender="Male")
        status, body, headers = call(
            "POST",
            "/api/v1/test-engine/sessions",
            {"user_id": user_id, "test_type": "WAT", "mode": "practice", "practice_set": 1},
        )
        self.assertEqual(status, 409)
        self.assertIn("attempt status", json.loads(body)["detail"])
        self.assertEqual(headers.get("x-missing-profile-fields"), "attempt_status,target_entry")

        status, _, _ = call("GET", "/api/v1/practice/sets?test_type=WAT", token=token)
        self.assertEqual(status, 409)

    def test_unlimited_pro_runs_one_at_a_time_and_renewal_queues(self) -> None:
        token, user_id = self._signup("pro@example.com", full_name="Pro User")
        ent = self._buy_pro(token)
        self.assertTrue(ent["pro_active"])
        self.assertTrue(ent["pro_unlimited"])
        self.assertTrue(ent["can_start_evaluation"])
        self.assertEqual(ent["free_remaining"], 1)

        with self.Session() as db:
            uid = uuid.UUID(user_id)
            for _ in range(4):
                reservation = billing.reserve_in_flight_credit(db, uid, 99, _hold(db, uid))
                self.assertEqual(reservation.funded_by, "pro")
                running = billing.compute_entitlement(db, uid)
                self.assertFalse(running.can_start_evaluation)
                self.assertIn("still running", running.pro_block_reason or "")
                with self.assertRaises(billing.HTTPException) as blocked:
                    billing.reserve_in_flight_credit(db, uid, 99, _hold(db, uid))
                self.assertEqual(blocked.exception.status_code, 429)
                billing.record_evaluation_run(db, reservation, [uuid.uuid4()])
                billing.release_in_flight_credit(db, reservation)
            ent_after = billing.compute_entitlement(db, uid)
            self.assertTrue(ent_after.can_start_evaluation)
            # Pro pays first, so the free evaluation and paid credits are kept.
            self.assertEqual(ent_after.free_remaining, 1)

        self._buy_pro(token)
        with self.Session() as db:
            passes = db.scalars(
                select(ProPass).where(ProPass.status == "paid").order_by(ProPass.created_at)
            ).all()
            self.assertEqual(len(passes), 2)
            first_end = billing._aware(passes[0].ends_at)
            self.assertEqual(billing._aware(passes[1].starts_at), first_end)
            self.assertEqual(
                billing._aware(passes[1].ends_at) - first_end, timedelta(days=30)
            )

    def test_unlimited_pro_fair_use_cap_does_not_spend_paid_credits(self) -> None:
        token, user_id = self._signup("cap@example.com", full_name="Cap User")
        self._buy_pro(token)
        capped = dataclasses.replace(self.sandbox, pro_daily_evaluation_limit=2)
        with mock.patch.object(billing, "get_settings", return_value=capped), self.Session() as db:
            uid = uuid.UUID(user_id)
            for _ in range(2):
                reservation = billing.reserve_in_flight_credit(db, uid, 99, _hold(db, uid))
                billing.record_evaluation_run(db, reservation, [uuid.uuid4()])
                billing.release_in_flight_credit(db, reservation)
            ent = billing.compute_entitlement(db, uid)
            self.assertFalse(ent.can_start_evaluation)
            self.assertIn("fair-use", ent.pro_block_reason or "")
            self.assertEqual(ent.free_remaining, 1)
            with self.assertRaises(billing.HTTPException) as blocked:
                billing.reserve_in_flight_credit(db, uid, 99, _hold(db, uid))
            self.assertEqual(blocked.exception.status_code, 429)

    def test_limited_pro_still_counts_down_when_configured(self) -> None:
        token, user_id = self._signup("limited@example.com", full_name="Limited User")
        limited = dataclasses.replace(self.sandbox, pro_full_evaluations_per_pass=3)
        with mock.patch.object(billing, "get_settings", return_value=limited):
            self._buy_pro(token)
            with self.Session() as db:
                uid = uuid.UUID(user_id)
                ent = billing.compute_entitlement(db, uid)
                self.assertFalse(ent.pro_unlimited)
                self.assertEqual(ent.pro_full_evaluations_remaining, 3)
                reservation = billing.reserve_in_flight_credit(db, uid, 99, _hold(db, uid))
                billing.record_evaluation_run(db, reservation, [uuid.uuid4()])
                billing.release_in_flight_credit(db, reservation)
                self.assertEqual(billing.compute_entitlement(db, uid).pro_full_evaluations_remaining, 2)

    def test_unlimited_pass_bought_earlier_stays_unlimited_after_switching_to_three(self) -> None:
        token, user_id = self._signup("early@example.com", full_name="Early Buyer")
        self._buy_pro(token)
        limited = dataclasses.replace(self.sandbox, pro_full_evaluations_per_pass=3)
        with mock.patch.object(billing, "get_settings", return_value=limited):
            with self.Session() as db:
                ent = billing.compute_entitlement(db, uuid.UUID(user_id))
                self.assertTrue(ent.pro_unlimited)
            renewal = self._buy_pro(token)
            self.assertTrue(renewal["pro_unlimited"])
            with self.Session() as db:
                passes = db.scalars(
                    select(ProPass).where(ProPass.status == "paid").order_by(ProPass.created_at)
                ).all()
                self.assertEqual([p.full_evaluations_included for p in passes], [0, 3])

    def test_practice_set_analysis_dashboard_and_pdf(self) -> None:
        profile = {
            "full_name": "Kavya Rao",
            "gender": "Female",
            "attempt_status": "Repeater",
            "target_entry": "Graduate Entry (CDS, AFCAT, SSC Tech)",
        }
        token, user_id = self._signup("kavya@example.com", **profile)

        status, body, _ = call("GET", "/api/v1/practice/sets?test_type=WAT", token=token)
        self.assertEqual(status, 200, body)
        sets = json.loads(body)
        self.assertFalse(sets["pro_active"])
        self.assertEqual([s["number"] for s in sets["sets"]], [1, 2])
        self.assertEqual(sets["sets"][0]["size"], 60)

        status, body, _ = call(
            "POST",
            "/api/v1/test-engine/sessions",
            {"user_id": user_id, "test_type": "WAT", "mode": "practice", "practice_set": 1},
        )
        self.assertEqual(status, 201, body)
        session = json.loads(body)
        self.assertEqual(len(session["items"]), 60)

        # A second candidate gets the very same Set 1
        _, other_id = self._signup("other@example.com", **{**profile, "full_name": "Other"})
        _, other_body, _ = call(
            "POST",
            "/api/v1/test-engine/sessions",
            {"user_id": other_id, "test_type": "WAT", "mode": "practice", "practice_set": 1},
        )
        self.assertEqual(
            [i["stimulus_id"] for i in session["items"]],
            [i["stimulus_id"] for i in json.loads(other_body)["items"]],
        )

        answers = {
            str(item["sequence_order"]): (
                "I will help the team finish the task on time" if item["sequence_order"] % 3 else ""
            )
            for item in session["items"]
        }
        analyze_path = f"/api/v1/practice/sessions/{session['session_id']}/analyze"
        status, _, _ = call("POST", analyze_path, {"answers": answers, "use_ai": False}, token)
        self.assertEqual(status, 402)

        self._buy_pro(token)
        status, body, _ = call("POST", analyze_path, {"answers": answers, "use_ai": False}, token)
        self.assertEqual(status, 202, body)
        analysis_id = json.loads(body)["analysis_id"]

        status, body, _ = call("GET", f"/api/v1/practice/analyses/{analysis_id}", token=token)
        self.assertEqual(status, 200, body)
        analysis = json.loads(body)
        self.assertEqual(analysis["status"], "completed", analysis.get("error_message"))
        result = analysis["result"]
        self.assertEqual(result["total"], 60)
        self.assertEqual(result["attempted"], 40)
        self.assertEqual(len(result["highlights"]), 60)
        self.assertEqual(sum(result["counts"].values()), 60)
        self.assertIn("skipped", {f["kind"] for f in result["flags"]})
        self.assertTrue(result["improvements"])
        self.assertEqual(result["set_number"], 1)
        self.assertIsNone(analysis.get("previous"))

        status, body, headers = call(
            "GET", f"/api/v1/practice/analyses/{analysis_id}/pdf", token=token
        )
        self.assertEqual(status, 200)
        self.assertTrue(body.startswith(b"%PDF"))
        self.assertIn("reflect_practice_wat_set1.pdf", headers["content-disposition"])

        status, body, _ = call("GET", "/api/v1/practice/dashboard?test_type=WAT", token=token)
        self.assertEqual(status, 200, body)
        dashboard = json.loads(body)
        self.assertEqual(dashboard["totals"]["attempted"], 40)
        self.assertEqual(len(dashboard["analyses"]), 1)

        status, body, _ = call("GET", "/api/v1/practice/sets?test_type=WAT", token=token)
        listed = json.loads(body)["sets"][0]
        self.assertEqual(listed["attempts"], 1)
        self.assertEqual(listed["latest_analysis"]["analysis_id"], analysis_id)

        status, body, _ = call("GET", "/api/v1/reports/history", token=token)
        self.assertEqual(status, 200, body)
        history = json.loads(body)
        practice_items = [item for item in history if item["category"] == "Practice"]
        self.assertEqual(len(practice_items), 1)
        self.assertEqual(practice_items[0]["href"], f"/practice/analysis/{analysis_id}")

        status, body, _ = call(
            "PUT",
            "/api/v1/interview/lessons/u1-l1/answers/u1-l1-q1",
            {
                "answer_text": "I scored 91 percent in 10th and 79 percent in 12th, then raised my graduation CGPA.",
                "checklist_state": [True, True, True],
            },
            token,
        )
        self.assertEqual(status, 200, body)
        status, body, _ = call("GET", "/api/v1/reports/history", token=token)
        interview_items = [item for item in json.loads(body) if item["category"] == "Interview"]
        self.assertEqual(len(interview_items), 1)
        self.assertEqual(interview_items[0]["href"], "/interview/u1-l1")

        # Practice analysis does not use up full evaluations
        status, body, _ = call("GET", "/api/v1/billing/entitlement", token=token)
        self.assertTrue(json.loads(body)["can_start_evaluation"])

        # Custom test: chosen size, random balanced pick, analysed without a set number
        status, body, _ = call(
            "POST",
            "/api/v1/test-engine/sessions",
            {"user_id": user_id, "test_type": "WAT", "mode": "practice", "item_count": 20},
        )
        self.assertEqual(status, 201, body)
        custom = json.loads(body)
        self.assertEqual(len(custom["items"]), 20)
        custom_answers = {str(i["sequence_order"]): "I keep working calmly" for i in custom["items"]}
        status, body, _ = call(
            "POST",
            f"/api/v1/practice/sessions/{custom['session_id']}/analyze",
            {"answers": custom_answers, "use_ai": False},
            token,
        )
        self.assertEqual(status, 202, body)
        status, body, _ = call(
            "GET", f"/api/v1/practice/analyses/{json.loads(body)['analysis_id']}", token=token
        )
        custom_result = json.loads(body)
        self.assertEqual(custom_result["status"], "completed", custom_result.get("error_message"))
        self.assertEqual(custom_result["result"]["total"], 20)
        self.assertIsNone(custom_result["result"]["set_number"])

        status, body, _ = call("GET", "/api/v1/practice/dashboard?test_type=WAT", token=token)
        self.assertEqual(len(json.loads(body)["analyses"]), 2)

    def test_daily_practice_analysis_cap_is_per_test_and_rolls_over(self) -> None:
        from app.api.routes import practice as practice_routes
        from app.database.models.practice import PracticeAnalysis
        from app.database.models.test_engine import CandidateResponse

        with self.Session() as db:
            srt = service.ensure_default_test_types(db)["SRT"]
            for i in range(30):
                db.add(
                    TestContent(
                        test_type_id=srt.id,
                        prompt_text=f"Situation number {i}. You...",
                        is_active=True,
                    )
                )
            db.commit()

        profile = {
            "full_name": "Cap Tester",
            "gender": "Male",
            "attempt_status": "Fresher",
            "target_entry": "Graduate Entry (CDS, AFCAT, SSC Tech)",
        }
        token, user_id = self._signup("dailycap@example.com", **profile)
        self._buy_pro(token)
        capped = dataclasses.replace(self.sandbox, pro_daily_practice_analyses_per_test=2)
        patcher = mock.patch.object(practice_routes, "get_settings", return_value=capped)
        patcher.start()
        self.addCleanup(patcher.stop)

        def new_session(code: str) -> dict:
            status, body, _ = call(
                "POST",
                "/api/v1/test-engine/sessions",
                {"user_id": user_id, "test_type": code, "mode": "practice", "item_count": 10},
            )
            self.assertEqual(status, 201, body)
            return json.loads(body)

        def analyze(session: dict) -> tuple[int, dict]:
            answers = {str(i["sequence_order"]): "I act calmly" for i in session["items"]}
            status, body, _ = call(
                "POST",
                f"/api/v1/practice/sessions/{session['session_id']}/analyze",
                {"answers": answers, "use_ai": False},
                token,
            )
            return status, json.loads(body)

        first = new_session("WAT")
        self.assertEqual(analyze(first)[0], 202)
        self.assertEqual(analyze(new_session("WAT"))[0], 202)

        # Opening an already analysed set again is free.
        status, again = analyze(first)
        self.assertEqual(status, 202)

        blocked_session = new_session("WAT")
        status, blocked = analyze(blocked_session)
        self.assertEqual(status, 429)
        self.assertIn("today's analysis limit for WAT", blocked["detail"])
        self.assertNotIn("2", blocked["detail"])
        with self.Session() as db:
            saved = db.scalars(
                select(CandidateResponse).where(
                    CandidateResponse.session_id == uuid.UUID(blocked_session["session_id"])
                )
            ).all()
            self.assertEqual(len(saved), 10)
            self.assertEqual(
                db.scalar(
                    select(func.count()).select_from(PracticeAnalysis).where(
                        PracticeAnalysis.test_type == "WAT"
                    )
                ),
                2,
            )

        # Another test has its own allowance.
        self.assertEqual(analyze(new_session("SRT"))[0], 202)

        # Failed runs do not use up the allowance.
        with self.Session() as db:
            row = db.scalars(
                select(PracticeAnalysis).where(PracticeAnalysis.test_type == "WAT")
            ).first()
            row.status = "failed"
            db.commit()
        self.assertEqual(analyze(blocked_session)[0], 202)
        self.assertEqual(analyze(new_session("WAT"))[0], 429)

        # After 24 hours the allowance is back.
        with self.Session() as db:
            for row in db.scalars(
                select(PracticeAnalysis).where(PracticeAnalysis.test_type == "WAT")
            ).all():
                row.created_at = datetime.now(timezone.utc) - timedelta(hours=25)
            db.commit()
        self.assertEqual(analyze(new_session("WAT"))[0], 202)

    def test_second_analysis_of_same_set_includes_previous_attempt(self) -> None:
        profile = {
            "full_name": "Arjun Sen",
            "gender": "Male",
            "attempt_status": "Fresher",
            "target_entry": "10+2 Entry (NDA, NA, TES)",
        }
        token, user_id = self._signup("arjun-compare@example.com", **profile)
        self._buy_pro(token)

        def analyse_set() -> dict:
            status, body, _ = call(
                "POST",
                "/api/v1/test-engine/sessions",
                {"user_id": user_id, "test_type": "WAT", "mode": "practice", "practice_set": 1},
            )
            self.assertEqual(status, 201, body)
            session = json.loads(body)
            answers = {
                str(item["sequence_order"]): "I keep the team moving with a clear plan"
                for item in session["items"]
            }
            status, body, _ = call(
                "POST",
                f"/api/v1/practice/sessions/{session['session_id']}/analyze",
                {"answers": answers, "use_ai": False},
                token,
            )
            self.assertEqual(status, 202, body)
            analysis_id = json.loads(body)["analysis_id"]
            status, body, _ = call("GET", f"/api/v1/practice/analyses/{analysis_id}", token=token)
            self.assertEqual(status, 200, body)
            return json.loads(body)

        first = analyse_set()
        self.assertIsNone(first.get("previous"))
        second = analyse_set()
        self.assertIsNotNone(second.get("previous"))
        self.assertEqual(second["previous"]["analysis_id"], first["analysis_id"])


if __name__ == "__main__":
    unittest.main()
