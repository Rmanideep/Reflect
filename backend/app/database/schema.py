"""Add identity columns that create_all cannot attach to an existing users table."""

from __future__ import annotations

import logging

from sqlalchemy import inspect, text
from sqlalchemy.engine import Engine

from app.core.identity import normalize_email

logger = logging.getLogger(__name__)


def ensure_abuse_schema(engine: Engine) -> None:
    """Create free-report tables and add verification columns on startup."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    if "users" not in tables:
        return

    dialect = engine.dialect.name
    true_literal = "TRUE" if dialect == "postgresql" else "1"
    columns = {column["name"] for column in inspector.get_columns("users")}
    statements: list[str] = []
    if "email_canonical" not in columns:
        statements.append("ALTER TABLE users ADD COLUMN email_canonical VARCHAR(320)")
    if "email_verified" not in columns:
        statements.append(
            f"ALTER TABLE users ADD COLUMN email_verified BOOLEAN NOT NULL DEFAULT {true_literal}"
        )
    if "email_verify_code_hash" not in columns:
        statements.append("ALTER TABLE users ADD COLUMN email_verify_code_hash VARCHAR(64)")
    if "email_verify_expires_at" not in columns:
        statements.append("ALTER TABLE users ADD COLUMN email_verify_expires_at TIMESTAMP")
    if "phone_e164" not in columns:
        statements.append("ALTER TABLE users ADD COLUMN phone_e164 VARCHAR(16)")
    if "phone_verified_at" not in columns:
        statements.append("ALTER TABLE users ADD COLUMN phone_verified_at TIMESTAMP")

    with engine.begin() as connection:
        for statement in statements:
            connection.execute(text(statement))

        rows = connection.execute(text("SELECT id, email, email_canonical FROM users")).mappings()
        for row in rows:
            if row["email_canonical"]:
                continue
            connection.execute(
                text("UPDATE users SET email_canonical = :canonical WHERE id = :id"),
                {"canonical": normalize_email(row["email"] or ""), "id": row["id"]},
            )

        if dialect == "postgresql":
            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email_canonical "
                    "ON users (email_canonical)"
                )
            )
            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_phone_e164 "
                    "ON users (phone_e164)"
                )
            )
        else:
            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email_canonical "
                    "ON users (email_canonical)"
                )
            )
            connection.execute(
                text(
                    "CREATE UNIQUE INDEX IF NOT EXISTS ix_users_phone_e164 "
                    "ON users (phone_e164)"
                )
            )

    logger.info("Identity verification schema is ready.")
