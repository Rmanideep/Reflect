import unittest
import uuid
from types import SimpleNamespace
from unittest import mock

from fastapi import BackgroundTasks
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

import app.database.models  # noqa: F401
from app.api.routes import evaluations as routes
from app.database.base import Base
from app.database.models import (
    CandidateResponse,
    EvaluationRequest,
    EvidenceItem,
    PracticeAnalysis,
    ReportDetail,
    TestContent,
    TestSession,
    TestSessionItem,
    TestType,
    User,
)
from app.main import fail_interrupted_jobs


def _seed(db: Session) -> tuple[User, TestSession]:
    user = User(email="dup@example.com", consent_accepted=True)
    tat = TestType(code="TAT", name="Thematic Apperception Test")
    db.add_all([user, tat])
    db.flush()
    stimulus = TestContent(test_type_id=tat.id, prompt_text="Synthetic prompt")
    db.add(stimulus)
    db.flush()
    session = TestSession(user_id=user.id, test_type_id=tat.id, mode="practice")
    db.add(session)
    db.flush()
    item = TestSessionItem(session_id=session.id, content_id=stimulus.id, sequence_order=1)
    db.add(item)
    db.flush()
    db.add(
        CandidateResponse(
            session_id=session.id,
            session_item_id=item.id,
            user_id=user.id,
            response_text="Arjun coordinated with the team and finished the survey before dusk.",
        )
    )
    db.commit()
    return user, session


class FingerprintTest(unittest.TestCase):
    def test_order_does_not_matter_but_answers_do(self) -> None:
        a, b = uuid.uuid4(), uuid.uuid4()
        same = routes._request_fingerprint([a, b], {}, {}, True)
        self.assertEqual(same, routes._request_fingerprint([b, a, a], {}, {}, True))
        self.assertNotEqual(same, routes._request_fingerprint([a, b], {}, {"WAT": {1: "New answer"}}, True))
        self.assertNotEqual(same, routes._request_fingerprint([a, b], {}, {}, False))


class ClaimTest(unittest.TestCase):
    def setUp(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        self.db = Session(engine)
        self.user, self.session = _seed(self.db)

    def tearDown(self) -> None:
        self.db.close()

    def test_pending_then_completed_then_reused(self) -> None:
        request_id, reply = routes._claim_request(self.db, self.user.id, "fp")
        self.assertIsNotNone(request_id)
        self.assertIsNone(reply)

        _, reply = routes._claim_request(self.db, self.user.id, "fp")
        self.assertEqual(reply["status"], "submitted")

        report_id = uuid.uuid4()
        routes._finish_request(self.db, request_id, report_id=report_id)
        again_id, reply = routes._claim_request(self.db, self.user.id, "fp")
        self.assertIsNone(again_id)
        self.assertEqual((reply["status"], reply["report_id"]), ("completed", str(report_id)))

    def test_failed_request_can_be_retried(self) -> None:
        request_id, _ = routes._claim_request(self.db, self.user.id, "fp")
        routes._finish_request(self.db, request_id, error=RuntimeError("provider down"))
        retry_id, reply = routes._claim_request(self.db, self.user.id, "fp")
        self.assertEqual(retry_id, request_id)
        self.assertIsNone(reply)

    def test_repeat_clicks_run_and_charge_once(self) -> None:
        report = SimpleNamespace(report_id=uuid.uuid4())
        payload = routes.BatteryEvaluationRequest(session_ids=[self.session.id])
        with (
            mock.patch.object(routes, "_run_with_optional_fallback", return_value=report) as run,
            mock.patch.object(routes, "_require_evaluation_credit", return_value=object()) as credit,
            mock.patch.object(routes, "release_in_flight_credit"),
        ):
            first = routes.evaluate_test_battery(payload, BackgroundTasks(), self.user, self.db)
            second = routes.evaluate_test_battery(payload, BackgroundTasks(), self.user, self.db)
            third = routes.evaluate_test_battery(payload, BackgroundTasks(), self.user, self.db)

        self.assertIs(first, report)
        self.assertEqual(second, third)
        self.assertEqual((second["status"], second["report_id"]), ("completed", str(report.report_id)))
        self.assertEqual(run.call_count, 1)
        self.assertEqual(credit.call_count, 1)

    def test_click_while_async_run_is_queued_does_not_queue_again(self) -> None:
        payload = routes.BatteryEvaluationRequest(session_ids=[self.session.id], async_mode=True)
        tasks = BackgroundTasks()
        with (
            mock.patch.object(routes, "_require_evaluation_credit", return_value=object()) as credit,
            mock.patch.object(routes, "release_in_flight_credit"),
        ):
            first = routes.evaluate_test_battery(payload, tasks, self.user, self.db)
            second = routes.evaluate_test_battery(payload, tasks, self.user, self.db)

        self.assertEqual(first["status"], "submitted")
        self.assertEqual(second["status"], "submitted")
        self.assertEqual(len(tasks.tasks), 1)
        self.assertEqual(credit.call_count, 1)

    def test_no_credit_marks_request_failed_so_it_can_be_retried_later(self) -> None:
        payload = routes.BatteryEvaluationRequest(session_ids=[self.session.id])
        with mock.patch.object(routes, "_require_evaluation_credit", side_effect=RuntimeError("no credit")):
            with self.assertRaises(RuntimeError):
                routes.evaluate_test_battery(payload, BackgroundTasks(), self.user, self.db)
        row = self.db.query(EvaluationRequest).one()
        self.assertEqual(row.status, "failed")

    def test_paid_run_is_not_charged_for_a_rule_based_fallback(self) -> None:
        payload = routes.BatteryEvaluationRequest(session_ids=[self.session.id])
        failing = mock.Mock()
        failing.run.side_effect = routes.LLMProviderError("openrouter 503")
        with (
            mock.patch.object(routes, "EvaluationOrchestrator", return_value=failing),
            mock.patch.object(routes, "_require_evaluation_credit", return_value=object()),
            mock.patch.object(routes, "release_in_flight_credit"),
            mock.patch.object(routes, "record_evaluation_run") as charge,
        ):
            with self.assertRaises(routes.HTTPException) as ctx:
                routes.evaluate_test_battery(payload, BackgroundTasks(), self.user, self.db)
        self.assertEqual(ctx.exception.status_code, 503)
        self.assertIn("no credit was used", ctx.exception.detail)
        self.assertEqual(failing.run.call_count, 1)
        charge.assert_not_called()
        self.assertEqual(self.db.query(EvaluationRequest).one().status, "failed")

    def test_answer_sheet_ocr_text_does_not_break_saving_the_report(self) -> None:
        payload = routes.BatteryEvaluationRequest(
            session_ids=[self.session.id],
            ocr_supplements={"TAT": "Ravi repaired the bridge with the villagers before the rain."},
            use_ai=False,
        )
        with (
            mock.patch.object(routes, "_require_evaluation_credit", return_value=object()),
            mock.patch.object(routes, "release_in_flight_credit"),
            mock.patch.object(routes, "record_evaluation_run"),
        ):
            report = routes.evaluate_test_battery(payload, BackgroundTasks(), self.user, self.db)
        stored = {row.response_id for row in self.db.query(EvidenceItem).all()}
        saved = {row.id for row in self.db.query(CandidateResponse).all()}
        self.assertTrue(stored <= saved)
        detail = self.db.get(ReportDetail, report.report_id)
        self.assertIsNotNone(detail)
        self.assertTrue(detail.data["booklet_highlights"])

    def test_startup_fails_jobs_left_pending_by_a_restart(self) -> None:
        routes._claim_request(self.db, self.user.id, "fp")
        self.db.add(
            PracticeAnalysis(user_id=self.user.id, session_id=self.session.id, test_type="TAT", status="pending")
        )
        self.db.commit()
        self.assertEqual(fail_interrupted_jobs(self.db), 2)
        self.assertEqual(self.db.query(EvaluationRequest).one().status, "failed")
        self.assertEqual(self.db.query(PracticeAnalysis).one().status, "failed")


if __name__ == "__main__":
    unittest.main()
