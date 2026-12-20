"""Add columns that the models define but an existing database is missing.

Production starts with `create_all`, which creates new tables but never alters
existing ones, so a column added to a model would otherwise be missing in a
database created before it. Only additive changes are made here.
"""

import logging

from sqlalchemy import Column, inspect, text
from sqlalchemy.engine import Engine

from app.database.base import Base

logger = logging.getLogger(__name__)


def _default_sql(column: Column, dialect_name: str) -> str | None:
    if column.server_default is not None and hasattr(column.server_default, "arg"):
        arg = column.server_default.arg
        return str(getattr(arg, "text", arg))
    default = column.default
    if default is None or not getattr(default, "is_scalar", False):
        return None
    value = default.arg
    if isinstance(value, bool):
        if dialect_name == "postgresql":
            return "true" if value else "false"
        return "1" if value else "0"
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, str):
        return "'" + value.replace("'", "''") + "'"
    return None


def add_missing_columns(engine: Engine) -> list[str]:
    """Return "table.column" for every column added."""
    inspector = inspect(engine)
    existing_tables = set(inspector.get_table_names())
    preparer = engine.dialect.identifier_preparer
    added: list[str] = []
    with engine.begin() as connection:
        for table in Base.metadata.sorted_tables:
            if table.name not in existing_tables:
                continue
            present = {col["name"] for col in inspector.get_columns(table.name)}
            for column in table.columns:
                if column.name in present:
                    continue
                ddl = (
                    f"ALTER TABLE {preparer.quote(table.name)} ADD COLUMN "
                    f"{preparer.quote(column.name)} {column.type.compile(dialect=engine.dialect)}"
                )
                default_sql = _default_sql(column, engine.dialect.name)
                if default_sql is not None:
                    ddl += f" DEFAULT {default_sql}"
                    if not column.nullable:
                        ddl += " NOT NULL"
                connection.execute(text(ddl))
                added.append(f"{table.name}.{column.name}")
    if added:
        logger.warning("Added missing database columns: %s", ", ".join(added))
    return added
