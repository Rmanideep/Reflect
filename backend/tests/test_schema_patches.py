import unittest
import uuid

from sqlalchemy import create_engine, inspect, select, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.database.base import Base
import app.database.models  # noqa: F401
from app.database.models.practice import EvaluationRun
from app.database.schema_patches import add_missing_columns


class SchemaPatchTests(unittest.TestCase):
    def test_adds_usage_columns_to_an_old_evaluation_runs_table(self) -> None:
        engine = create_engine(
            "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
        )
        Base.metadata.create_all(engine)
        with engine.begin() as conn:
            conn.execute(text("DROP TABLE evaluation_runs"))
            conn.execute(
                text(
                    "CREATE TABLE evaluation_runs ("
                    "id CHAR(32) PRIMARY KEY, user_id CHAR(32) NOT NULL, "
                    "funded_by VARCHAR(16) NOT NULL, pro_pass_id CHAR(32), "
                    "report_ids JSON NOT NULL, created_at DATETIME, updated_at DATETIME)"
                )
            )
            conn.execute(
                text(
                    "INSERT INTO evaluation_runs (id, user_id, funded_by, report_ids) "
                    "VALUES (:id, :uid, 'free', '[]')"
                ),
                {"id": uuid.uuid4().hex, "uid": uuid.uuid4().hex},
            )

        added = add_missing_columns(engine)

        self.assertIn("evaluation_runs.estimated_cost_usd_micros", added)
        columns = {c["name"] for c in inspect(engine).get_columns("evaluation_runs")}
        self.assertIn("usage_detail", columns)
        with Session(engine) as db:
            row = db.scalar(select(EvaluationRun))
            assert row is not None
            self.assertEqual(row.total_input_tokens, 0)
            self.assertFalse(row.use_ai)
        self.assertEqual(add_missing_columns(engine), [])


if __name__ == "__main__":
    unittest.main()
