import unittest
import uuid

from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.api.routes import billing
from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models.identity import User
from app.database.models.practice import EvaluationRun
from app.evaluation_engine.schemas import EvaluatorUsageBreakdown, RunMetadata


class EvaluationRunUsageTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(self.engine)
        self.Session = sessionmaker(bind=self.engine, autocommit=False, autoflush=False)

    def test_record_evaluation_run_stores_usage(self) -> None:
        with self.Session() as db:
            user = User(
                id=uuid.uuid4(),
                email=f"usage-{uuid.uuid4().hex[:8]}@example.com",
                hashed_password="x",
            )
            db.add(user)
            db.commit()

            usage = RunMetadata(
                provider="gemini",
                model="gemini-3.5-flash-lite",
                total_input_tokens=29_000,
                total_output_tokens=18_000,
                llm_call_count=5,
                use_ai=True,
                per_test=[
                    EvaluatorUsageBreakdown(
                        test_type="WAT",
                        session_id=uuid.uuid4(),
                        model_provider="gemini",
                        model_identifier="gemini-3.5-flash-lite",
                        input_tokens=5_000,
                        output_tokens=7_500,
                        estimated_cost_usd=0.004,
                    )
                ],
                estimated_cost_usd=0.015,
                estimated_cost_usd_micros=15_000,
            )
            report_id = uuid.uuid4()
            reservation = billing.CreditReservation(
                user_id=user.id,
                funded_by="free",
                pro_pass_id=None,
            )
            billing.record_evaluation_run(db, reservation, [report_id], usage)

            row = db.scalar(select(EvaluationRun).where(EvaluationRun.user_id == user.id))
            assert row is not None
            self.assertEqual(row.total_input_tokens, 29_000)
            self.assertEqual(row.llm_call_count, 5)
            self.assertEqual(row.estimated_cost_usd_micros, 15_000)
            self.assertIsNotNone(row.usage_detail)
            self.assertEqual(row.usage_detail["provider"], "gemini")


if __name__ == "__main__":
    unittest.main()