import asyncio
import json
import unittest
import uuid

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.api.routes.reports import get_report_detail
from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models import (
    CandidateResponse,
    Evaluation,
    EvidenceItem,
    Report,
    TestContent,
    TestSession as DBTestSession,
    TestSessionItem,
    TestType,
    User,
)
from app.evaluation_engine.critical_review import CriticalReviewAgent
from app.evaluation_engine.cross_test import CrossTestAnalysisResult
from app.evaluation_engine.orchestrator import EvaluationOrchestrator
from app.evaluation_engine.reports import list_user_reports
from app.evaluation_engine.schemas import (
    CommonEvidenceItem,
    ConfidenceLabel,
    MultiAgentEvaluationRequest,
    PIQContextInput,
    ResponseInput,
    TestSessionSubmission,
    TestTypeCode,
)
from app.main import app


async def _asgi_post(path: str, payload: dict) -> tuple[int, bytes]:
    body_bytes = json.dumps(payload).encode("utf-8")
    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": [
            (b"content-type", b"application/json"),
            (b"content-length", str(len(body_bytes)).encode("ascii")),
        ],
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


class MultiAgentPipelineTest(unittest.TestCase):
    def test_single_test_tat_only_identifies_insufficient_cross_test_data(self) -> None:
        request = MultiAgentEvaluationRequest(
            sessions=[
                TestSessionSubmission(
                    test_type=TestTypeCode.TAT,
                    responses=[
                        ResponseInput(
                            stimulus_id="TAT-SYN-01",
                            stimulus_text="Synthetic: Group near a broken bridge.",
                            response_text="Rohan surveyed the stream and coordinated with villagers to build a temporary crossing.",
                        )
                    ],
                )
            ]
        )

        report = EvaluationOrchestrator().run(request)
        self.assertEqual(report.test_types_covered, ["TAT"])
        self.assertTrue(report.critical_review.review_passed)
        self.assertTrue(
            any("at least two completed test types" in note for note in report.cross_test_insights.insufficient_data_notes)
        )

    def test_all_four_tests_end_to_end_with_evidence_traceability(self) -> None:
        request = MultiAgentEvaluationRequest(
            sessions=[
                TestSessionSubmission(
                    test_type=TestTypeCode.TAT,
                    responses=[
                        ResponseInput(
                            stimulus_id="TAT-SYN-01",
                            stimulus_text="Synthetic: Community cleanup.",
                            response_text="Meera organised volunteers and arranged waste bins for the neighbourhood.",
                        )
                    ],
                ),
                TestSessionSubmission(
                    test_type=TestTypeCode.WAT,
                    responses=[
                        ResponseInput(
                            stimulus_id="WAT-SYN-01",
                            stimulus_text="TEAM",
                            response_text="A coordinated team solves tough problems faster.",
                        )
                    ],
                ),
                TestSessionSubmission(
                    test_type=TestTypeCode.SRT,
                    responses=[
                        ResponseInput(
                            stimulus_id="SRT-SYN-01",
                            stimulus_text="Synthetic: Bus breaks down.",
                            response_text="I arranged an alternate vehicle and reached the venue on time.",
                        )
                    ],
                ),
                TestSessionSubmission(
                    test_type=TestTypeCode.SDT,
                    responses=[
                        ResponseInput(
                            stimulus_id="SDT-SYN-01",
                            stimulus_text="Synthetic: Self-view.",
                            response_text="I prefer planning tasks early and verifying details with my peers.",
                        )
                    ],
                ),
            ],
            piq_context=PIQContextInput(responsibilities_held="NCC Cadet"),
        )

        report = EvaluationOrchestrator().run(request)
        self.assertEqual(report.test_types_covered, ["SDT", "SRT", "TAT", "WAT"])
        self.assertTrue(report.piq_context_used)
        self.assertEqual(len(report.evidence_highlights), 4)
        self.assertTrue(report.critical_review.review_passed)
        # One answer per test is not a pattern: patterns need at least two directional items.
        patterns = report.cross_test_insights.dimension_patterns
        self.assertTrue(patterns)
        self.assertTrue(all(p.status.value == "insufficient_evidence" for p in patterns))

    def test_critical_review_flags_ungrounded_quote_and_forbidden_claims(self) -> None:
        resp = ResponseInput(response_text="He helped his friend study for the test.")
        bad_item = CommonEvidenceItem(
            test_type=TestTypeCode.TAT,
            response_id=resp.response_id,
            quoted_text="fabricated quote not in response",
            observation="OLQ score is 9/10 with guaranteed selection.",
            interpretation="Strong leader.",
            confidence_label=ConfidenceLabel.HIGH,
            is_insufficient_evidence=False,
        )
        cross_test = CrossTestAnalysisResult(
            test_types_covered=["TAT"],
            limitations="Single test.",
        )

        review = CriticalReviewAgent().review(
            evidence_items=[bad_item],
            responses_by_id={resp.response_id: resp},
            cross_test=cross_test,
        )
        self.assertFalse(review.review_passed)
        self.assertEqual(len(review.flagged_evidence), 1)
        self.assertEqual(review.approved_evidence_ids, [])

    def test_orchestrator_persists_to_database(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)

        with Session(engine) as db:
            user = User(email="synthetic@example.com", consent_accepted=True)
            tat = TestType(code="TAT", name="Thematic Apperception Test")
            db.add_all([user, tat])
            db.flush()

            stimulus = TestContent(test_type_id=tat.id, prompt_text="Synthetic prompt")
            db.add(stimulus)
            db.flush()

            db_session = DBTestSession(user_id=user.id, test_type_id=tat.id, mode="practice")
            db.add(db_session)
            db.flush()

            item = TestSessionItem(session_id=db_session.id, content_id=stimulus.id, sequence_order=1)
            db.add(item)
            db.flush()

            response = CandidateResponse(
                session_id=db_session.id,
                session_item_id=item.id,
                user_id=user.id,
                response_text="Arjun coordinated with the team and finished the survey before dusk.",
            )
            db.add(response)
            db.commit()

            request = MultiAgentEvaluationRequest(
                user_id=user.id,
                sessions=[
                    TestSessionSubmission(
                        session_id=db_session.id,
                        test_type=TestTypeCode.TAT,
                        responses=[
                            ResponseInput(
                                response_id=response.id,
                                stimulus_id=str(stimulus.id),
                                stimulus_text=stimulus.prompt_text,
                                response_text=response.response_text,
                            )
                        ],
                    )
                ],
            )
            EvaluationOrchestrator().run(request, db=db)

            self.assertEqual(db.query(Evaluation).count(), 1)
            self.assertEqual(db.query(EvidenceItem).count(), 1)
            self.assertEqual(db.query(Report).count(), 1)

    def test_multi_test_run_is_listed_once_with_all_evidence(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)

        with Session(engine) as db:
            user = User(email="battery@example.com", consent_accepted=True)
            db.add(user)
            db.flush()

            submissions = []
            texts = {
                "TAT": "Arjun coordinated with the team and finished the survey before dusk.",
                "SRT": "I informed the authorities and assisted the injured commuter.",
            }
            for code, text in texts.items():
                test_type = TestType(code=code, name=code)
                db.add(test_type)
                db.flush()
                stimulus = TestContent(test_type_id=test_type.id, prompt_text=f"{code} prompt")
                db_session = DBTestSession(user_id=user.id, test_type_id=test_type.id, mode="practice")
                db.add_all([stimulus, db_session])
                db.flush()
                item = TestSessionItem(session_id=db_session.id, content_id=stimulus.id, sequence_order=1)
                db.add(item)
                db.flush()
                response = CandidateResponse(
                    session_id=db_session.id,
                    session_item_id=item.id,
                    user_id=user.id,
                    response_text=text,
                )
                db.add(response)
                db.flush()
                submissions.append(
                    TestSessionSubmission(
                        session_id=db_session.id,
                        test_type=TestTypeCode(code),
                        responses=[
                            ResponseInput(
                                response_id=response.id,
                                stimulus_id=str(stimulus.id),
                                stimulus_text=stimulus.prompt_text,
                                response_text=text,
                            )
                        ],
                    )
                )
            db.commit()

            EvaluationOrchestrator().run(
                MultiAgentEvaluationRequest(user_id=user.id, sessions=submissions), db=db
            )

            reports = db.query(Report).all()
            self.assertEqual(len(reports), 2)
            self.assertEqual(len({r.run_id for r in reports}), 1)
            self.assertTrue(all(r.details for r in reports))

            history = list_user_reports(user.id, db)
            self.assertEqual(len(history), 1)

            detail = get_report_detail(history[0].report_id, current_user=user, db=db)
            self.assertEqual(len(detail.evidence_items), 2)

    def test_post_evaluations_run_endpoint(self) -> None:
        payload = {
            "user_id": str(uuid.uuid4()),
            "sessions": [
                {
                    "test_type": "TAT",
                    "responses": [
                        {
                            "stimulus_id": "TAT-SYN-01",
                            "stimulus_text": "Synthetic prompt",
                            "response_text": "She organised the supplies and coordinated with local volunteers.",
                        }
                    ],
                },
                {
                    "test_type": "SRT",
                    "responses": [
                        {
                            "stimulus_id": "SRT-SYN-01",
                            "stimulus_text": "Synthetic situation",
                            "response_text": "I informed the authorities and assisted the injured commuter.",
                        }
                    ],
                },
            ],
            "use_ai": False,
        }
        status, body = asyncio.run(_asgi_post("/api/v1/evaluations/run", payload))
        self.assertEqual(status, 200)
        data = json.loads(body)
        self.assertEqual(data["test_types_covered"], ["SRT", "TAT"])
        self.assertEqual(len(data["evidence_highlights"]), 2)
        self.assertTrue(data["critical_review"]["review_passed"])


if __name__ == "__main__":
    unittest.main()
