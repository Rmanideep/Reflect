"""Add columns that create_all cannot add to tables that already exist.

The deploy runs Base.metadata.create_all only, never Alembic, so a column added
to an existing model must also be listed here or every query on that table fails.
"""

import logging

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

logger = logging.getLogger(__name__)

# (table, column, column type and default as SQL)
_COLUMN_PATCHES: tuple[tuple[str, str, str], ...] = (
    ("evaluation_runs", "use_ai", "BOOLEAN NOT NULL DEFAULT FALSE"),
    ("evaluation_runs", "total_input_tokens", "INTEGER NOT NULL DEFAULT 0"),
    ("evaluation_runs", "total_output_tokens", "INTEGER NOT NULL DEFAULT 0"),
    ("evaluation_runs", "llm_call_count", "INTEGER NOT NULL DEFAULT 0"),
    ("evaluation_runs", "primary_model", "VARCHAR(128)"),
    ("evaluation_runs", "estimated_cost_usd_micros", "INTEGER NOT NULL DEFAULT 0"),
    ("evaluation_runs", "usage_detail", "JSON"),
)


def add_missing_columns(engine: Engine) -> list[str]:
    """Add any listed column missing from its table. Returns the columns added."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    existing: dict[str, set[str]] = {}
    added: list[str] = []
    with engine.begin() as conn:
        for table, column, ddl in _COLUMN_PATCHES:
            if table not in tables:
                continue
            if table not in existing:
                existing[table] = {c["name"] for c in inspector.get_columns(table)}
            if column in existing[table]:
                continue
            conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {column} {ddl}"))
            existing[table].add(column)
            added.append(f"{table}.{column}")
    if added:
        logger.info("Added missing columns: %s", ", ".join(added))
    return added
