import unittest

from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

import app.database.models  # noqa: F401
from app.api.routes import battery_progress as progress_routes
from app.database.base import Base
from app.database.models import EvaluationBatteryProgress, User


class BatteryProgressTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine("sqlite:///:memory:")
        Base.metadata.create_all(self.engine)
        with Session(self.engine) as db:
            self.user = User(email="progress@example.com", consent_accepted=True)
            db.add(self.user)
            db.commit()
            self.user_id = self.user.id

    def test_upsert_get_and_abandon(self) -> None:
        with Session(self.engine) as db:
            user = db.get(User, self.user_id)
            assert user is not None
            payload = progress_routes.BatteryProgressUpsert(
                timed=True,
                entries={
                    "reflect_eval_active_route": "/tests/wat?mode=evaluation&timed=true",
                    "not_allowed": "x",
                },
            )
            out = progress_routes.upsert_battery_progress(payload, user, db)
            self.assertEqual(out.active_route, "/tests/wat?mode=evaluation&timed=true")
            self.assertNotIn("not_allowed", out.entries)

            loaded = progress_routes.get_battery_progress(user, db)
            assert loaded is not None
            self.assertEqual(loaded.entries["reflect_eval_active_route"], out.active_route)

            progress_routes.abandon_battery_progress(user, db)
            self.assertIsNone(progress_routes.get_battery_progress(user, db))
            row = db.scalar(
                select(EvaluationBatteryProgress).where(
                    EvaluationBatteryProgress.user_id == user.id
                )
            )
            assert row is not None
            self.assertEqual(row.status, "abandoned")
            self.assertEqual(row.entries, {})