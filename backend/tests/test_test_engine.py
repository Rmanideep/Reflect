import unittest

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models import User
from app.evaluation_engine.orchestrator import EvaluationOrchestrator
from app.evaluation_engine.schemas import (
    MultiAgentEvaluationRequest,
    ResponseInput,
    TestSessionSubmission,
    TestTypeCode,
)
from app.test_engine import service
from app.test_engine.schemas import (
    ResponseSubmitRequest,
    SessionCreateRequest,
    StimulusCreate,
    StimulusUpdate,
)


class TestEngineTest(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)

    def test_stimulus_annotation_tags_and_crud(self) -> None:
        with Session(self.engine) as db:
            tat = service.create_stimulus(
                db,
                StimulusCreate(
                    test_type="TAT",
                    media_url="/media/tat/sample_01.jpg",
                    prompt_text="Two students discussing a map.",
                    set_label="set-01",
                    default_duration_seconds=240,
                    annotation_tags={"tone": "moderate", "clarity": "clear"},
                    notes="Suitable for neutral/moderate scenario.",
                ),
            )
            wat = service.create_stimulus(
                db,
                StimulusCreate(
                    test_type="WAT",
                    prompt_text="COURAGE",
                    set_label="set-01",
                    default_duration_seconds=15,
                    annotation_tags={"valence": "positive"},
                ),
            )

            self.assertEqual(tat.annotation_tags, {"tone": "moderate", "clarity": "clear"})
            self.assertEqual(wat.annotation_tags, {"valence": "positive"})

            updated = service.update_stimulus(
                db,
                tat.id,
                StimulusUpdate(annotation_tags={"tone": "negative", "clarity": "hazy"}),
            )
            self.assertEqual(updated.annotation_tags, {"tone": "negative", "clarity": "hazy"})

            tat_list = service.list_stimuli(db, test_type="TAT")
            self.assertEqual(len(tat_list), 1)
            wat_list = service.list_stimuli(db, test_type="WAT")
            self.assertEqual(len(wat_list), 1)

    def test_session_lifecycle_and_export_to_evaluation_engine(self) -> None:
        with Session(self.engine) as db:
            user = User(email="aspirant@example.com", consent_accepted=True)
            db.add(user)
            db.commit()

            service.create_stimulus(
                db,
                StimulusCreate(
                    test_type="SRT",
                    prompt_text="Synthetic: Train is delayed by two hours before your interview.",
                    default_duration_seconds=30,
                ),
            )

            session_out = service.create_test_session(
                db,
                SessionCreateRequest(user_id=user.id, test_type="SRT", mode="practice", item_count=5),
            )
            self.assertEqual(session_out.status, "in_progress")
            self.assertEqual(len(session_out.items), 1)

            item_id = session_out.items[0].session_item_id
            resp_out = service.submit_session_response(
                db,
                session_out.session_id,
                ResponseSubmitRequest(
                    session_item_id=item_id,
                    response_text="I informed the coordinator and took the earliest alternate bus.",
                    response_duration_seconds=18,
                ),
            )
            self.assertEqual(resp_out.session_item_id, item_id)

            completed = service.complete_test_session(db, session_out.session_id)
            self.assertEqual(completed.status, "completed")
            self.assertTrue(completed.items[0].has_response)

            exported = service.export_session_for_evaluation(db, session_out.session_id)
            self.assertEqual(len(exported.responses), 1)

            # Verify decoupled handoff into EvaluationOrchestrator
            report = EvaluationOrchestrator().run(
                MultiAgentEvaluationRequest(
                    user_id=exported.user_id,
                    sessions=[
                        TestSessionSubmission(
                            session_id=exported.session_id,
                            test_type=TestTypeCode(exported.test_type),
                            responses=[
                                ResponseInput(
                                    response_id=r.response_id,
                                    stimulus_id=r.stimulus_id,
                                    stimulus_text=r.stimulus_text,
                                    response_text=r.response_text,
                                    response_duration_seconds=r.response_duration_seconds,
                                )
                                for r in exported.responses
                            ],
                        )
                    ],
                ),
                db=db,
            )
            self.assertEqual(report.test_types_covered, ["SRT"])
            self.assertTrue(report.critical_review.review_passed)

    def test_balanced_generator_quotas_for_tat_and_wat(self) -> None:
        from collections import Counter
        import uuid
        from app.database.models.test_engine import TestContent

        def _make_items(counts: dict[str, int]) -> list[TestContent]:
            items: list[TestContent] = []
            for cat, n in counts.items():
                for i in range(n):
                    items.append(
                        TestContent(
                            test_type_id=uuid.uuid4(),
                            prompt_text=f"{cat}-{i}",
                            annotation_tags={"category": cat},
                            is_active=True,
                        )
                    )
            return items

        # Even with excessive negative/hazy in pool, TAT picks 1-2 neg, 1-2 hazy, rest normal/moderate
        tat_pool = _make_items({"negative": 6, "hazy": 5, "normal": 8, "moderate": 8})
        tat_selected = service._select_balanced_stimuli(tat_pool, 12, test_type="TAT")
        self.assertEqual(len(tat_selected), 12)
        tat_counts = Counter(item.annotation_tags["category"] for item in tat_selected)
        self.assertGreaterEqual(tat_counts["negative"], 1)
        self.assertLessEqual(tat_counts["negative"], 2)
        self.assertGreaterEqual(tat_counts["hazy"], 1)
        self.assertLessEqual(tat_counts["hazy"], 2)
        self.assertEqual(tat_counts["normal"] + tat_counts["moderate"], 12 - tat_counts["negative"] - tat_counts["hazy"])

        # WAT caps negative at <= 1/3 of selected items, balances positive/neutral,
        # and includes 1 intentional duplicate word for consistency checking
        wat_pool = _make_items({"negative": 40, "positive": 30, "neutral": 30})
        wat_selected = service._select_balanced_stimuli(wat_pool, 60, test_type="WAT")
        self.assertEqual(len(wat_selected), 60)
        wat_counts = Counter(item.annotation_tags["category"] for item in wat_selected)
        self.assertLessEqual(wat_counts["negative"], 20)
        self.assertGreaterEqual(wat_counts["positive"], 19)
        self.assertGreaterEqual(wat_counts["neutral"], 19)
        self.assertEqual(len({item.prompt_text for item in wat_selected}), 59)


if __name__ == "__main__":
    unittest.main()
