"""Add model columns that create_all cannot add to tables that already exist.

The deploy runs Base.metadata.create_all only, never Alembic, so without this a
column added to an existing model is missing in production and every query on
that table fails.
"""

import logging

from sqlalchemy import Column, inspect, text
from sqlalchemy.engine import Engine

from app.database.base import Base

logger = logging.getLogger(__name__)


def _default_sql(column: Column) -> str | None:
    """SQL literal for the column's scalar Python default, if it has one."""
    default = column.default
    if default is None or not getattr(default, "is_scalar", False):
        return None
    value = default.arg
    if isinstance(value, bool):
        return "TRUE" if value else "FALSE"
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    return None


def _column_ddl(column: Column, engine: Engine) -> str:
    ddl = f"{column.name} {column.type.compile(dialect=engine.dialect)}"
    default = _default_sql(column)
    if default is not None:
        ddl += f" DEFAULT {default}"
        if not column.nullable:
            ddl += " NOT NULL"
    return ddl


def add_missing_columns(engine: Engine) -> list[str]:
    """Add every model column missing from its existing table. Returns the columns added."""
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    added: list[str] = []
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if table.name not in existing_tables:
                continue
            present = {c["name"] for c in inspector.get_columns(table.name)}
            for column in table.columns:
                if column.name in present:
                    continue
                conn.execute(text(f"ALTER TABLE {table.name} ADD COLUMN {_column_ddl(column, engine)}"))
                added.append(f"{table.name}.{column.name}")
                if table.name == "users" and column.name == "email_verified":
                    # Keep current accounts able to use OCR and evaluations after deploy.
                    conn.execute(text("UPDATE users SET email_verified = TRUE"))
        for index_sql in (
            "CREATE INDEX IF NOT EXISTS ix_evaluations_user_created ON evaluations (user_id, created_at DESC)",
            "CREATE INDEX IF NOT EXISTS ix_reports_user_created ON reports (user_id, created_at DESC)",
        ):
            table_name = index_sql.split(" ON ", 1)[1].split(" ", 1)[0]
            if table_name in existing_tables:
                conn.execute(text(index_sql))
    if added:
        logger.info("Added missing columns: %s", ", ".join(added))
    return added
