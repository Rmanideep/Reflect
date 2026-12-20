import unittest

from sqlalchemy import create_engine, inspect, text

import app.database.models  # noqa: F401
from app.database.base import Base
from app.database.schema_sync import add_missing_columns


class SchemaSyncTest(unittest.TestCase):
    def test_adds_columns_missing_from_an_older_table(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        with engine.begin() as conn:
            conn.execute(text("DROP TABLE evaluation_runs"))
            conn.execute(
                text(
                    "CREATE TABLE evaluation_runs (id CHAR(32) PRIMARY KEY, user_id CHAR(32) NOT NULL, "
                    "funded_by VARCHAR(16) NOT NULL, pro_pass_id CHAR(32), report_ids JSON NOT NULL, "
                    "created_at DATETIME NOT NULL, updated_at DATETIME NOT NULL)"
                )
            )
            conn.execute(
                text(
                    "INSERT INTO evaluation_runs VALUES "
                    "('a', 'u', 'free', NULL, '[]', '2026-01-01', '2026-01-01')"
                )
            )

        added = add_missing_columns(engine)

        self.assertIn("evaluation_runs.use_ai", added)
        self.assertIn("evaluation_runs.usage_detail", added)
        columns = {c["name"] for c in inspect(engine).get_columns("evaluation_runs")}
        self.assertTrue({"use_ai", "total_input_tokens", "estimated_cost_usd_micros"} <= columns)
        with engine.connect() as conn:
            row = conn.execute(text("SELECT use_ai, total_input_tokens FROM evaluation_runs")).one()
        self.assertEqual(tuple(row), (0, 0))

    def test_up_to_date_schema_is_left_alone(self) -> None:
        engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(engine)
        self.assertEqual(add_missing_columns(engine), [])


if __name__ == "__main__":
    unittest.main()
