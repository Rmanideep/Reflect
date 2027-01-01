import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models import (
    CandidateResponse,
    Evaluation,
    EvidenceItem,
    PIQProfile,
    Report,
    TestContent,
    TestSession,
    TestSessionItem,
    TestType,
    User,
)


class DatabaseSchemaTest(unittest.TestCase):
    def test_expected_tables_registered(self) -> None:
        expected = {
            "users",
            "candidate_profiles",
            "piq_profiles",
            "test_types",
            "test_content",
            "test_sessions",
            "test_session_items",
            "candidate_responses",
            "evaluations",
            "evidence_items",
            "payment_orders",
            "reports",
            "feedback_messages",
            "pro_passes",
            "evaluation_requests",
            "evaluation_runs",
            "practice_session_sets",
            "practice_analyses",
            "evaluation_battery_progress",
            "interview_answers",
            "interview_lesson_progress",
            "interview_personalized_lessons",
            "lecturette_attempts",
            "lecturette_transcript_cache",
            "oir_attempts",
            "saved_attempts",
            "evaluator_checkpoints",
            "ai_trace_events",
        }
        self.assertEqual(set(Base.metadata.tables.keys()), expected)

    def test_schema_crud_and_relationships_in_memory(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)

        with Session(engine) as session:
            user = User(email="aspirant@example.com", consent_accepted=True)
            piq = PIQProfile(user=user, education_summary="B.Tech CSE")
            tat = TestType(code="TAT", name="Thematic Apperception Test")
            stimulus = TestContent(
                test_type_id=tat.id,
                media_url="tat/set1/img01.jpg",
                set_label="set-01",
            )
            session.add_all([user, piq, tat])
            session.flush()

            stimulus.test_type_id = tat.id
            session.add(stimulus)
            session.flush()

            test_session = TestSession(user_id=user.id, test_type_id=tat.id, mode="practice")
            session.add(test_session)
            session.flush()

            item = TestSessionItem(
                session_id=test_session.id,
                content_id=stimulus.id,
                sequence_order=1,
            )
            session.add(item)
            session.flush()

            response = CandidateResponse(
                session_id=test_session.id,
                session_item_id=item.id,
                user_id=user.id,
                response_text="He noticed his teammate struggling and stepped in to help.",
            )
            session.add(response)
            session.flush()

            evaluation = Evaluation(
                session_id=test_session.id,
                user_id=user.id,
                status="completed",
                model_provider="gemini",
                prompt_version="tat_analysis_v1",
                schema_version="1.0",
            )
            session.add(evaluation)
            session.flush()

            evidence = EvidenceItem(
                evaluation_id=evaluation.id,
                response_id=response.id,
                quoted_text="stepped in to help",
                observation="Candidate describes offering assistance.",
                interpretation="May indicate cooperation.",
                confidence_label="moderate",
                alternative_interpretation="Single hypothetical story.",
            )
            report = Report(
                evaluation_id=evaluation.id,
                user_id=user.id,
                summary="Single-story observation.",
                limitations="Insufficient sample for pattern claims.",
                reflection_prompts=["What motivated the protagonist's action?"],
            )
            session.add_all([evidence, report])
            session.commit()

            self.assertTrue(piq.is_self_reported)
            self.assertFalse(piq.is_verified)
            self.assertEqual(len(evaluation.evidence_items), 1)
            self.assertEqual(evaluation.report.summary, "Single-story observation.")


if __name__ == "__main__":
    unittest.main()
