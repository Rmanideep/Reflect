import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path


def _load_env_file(env_path: Path) -> None:
    """Load key=value pairs from a local .env file without overriding existing env vars."""
    if not env_path.is_file():
        return

    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


@dataclass(frozen=True)
class Settings:
    """Application configuration loaded from environment variables."""

    app_name: str
    app_description: str
    app_version: str
    environment: str
    log_level: str
    host: str
    port: int
    secret_key: str
    access_token_expire_minutes: int
    google_client_id: str | None
    database_url: str
    sql_echo: bool
    ai_provider: str
    gemini_api_key: str | None
    gemini_model: str
    qwen_api_key: str | None
    qwen_model: str
    qwen_base_url: str
    qwen_timeout_seconds: float
    qwen_enable_thinking: bool
    smtp_host: str | None
    smtp_port: int
    smtp_user: str | None
    smtp_password: str | None
    smtp_from: str | None
    razorpay_key_id: str | None
    razorpay_key_secret: str | None
    evaluation_price_inr: int
    pro_price_inr: int
    pro_pass_days: int
    pro_full_evaluations_per_pass: int
    admin_secret: str | None
    frontend_url: str | None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    backend_root = Path(__file__).resolve().parents[2]
    _load_env_file(backend_root / ".env")

    raw_db_url = os.getenv(
        "DATABASE_URL",
        "postgresql+psycopg://reflect:reflect@localhost:5432/reflect",
    ).strip()
    if raw_db_url.startswith("postgres://"):
        raw_db_url = "postgresql+psycopg://" + raw_db_url[len("postgres://") :]
    elif raw_db_url.startswith("postgresql://"):
        raw_db_url = "postgresql+psycopg://" + raw_db_url[len("postgresql://") :]

    return Settings(
        app_name=os.getenv("APP_NAME", "Reflect API"),
        app_description=os.getenv(
            "APP_DESCRIPTION",
            "SSB Psychology Preparation and Response Analysis Platform",
        ),
        app_version=os.getenv("APP_VERSION", "0.1.0"),
        environment=os.getenv("ENVIRONMENT", "development"),
        log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        secret_key=os.getenv("SECRET_KEY", "dev-only-insecure-secret-change-me"),
        access_token_expire_minutes=int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440")),
        google_client_id=os.getenv("GOOGLE_CLIENT_ID", "").strip() or None,
        database_url=raw_db_url,
        sql_echo=os.getenv("SQL_ECHO", "false").lower() == "true",
        ai_provider=os.getenv("AI_PROVIDER", "gemini"),
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip() or None,
        gemini_model=os.getenv("GEMINI_MODEL", "").strip(),
        qwen_api_key=(
            os.getenv("QWEN_API_KEY", "").strip()
            or os.getenv("DASHSCOPE_API_KEY", "").strip()
            or None
        ),
        qwen_model=os.getenv("QWEN_MODEL", "").strip() or "qwen4-max",
        qwen_base_url=(
            os.getenv("QWEN_BASE_URL", "").strip()
            or "https://dashscope-intl.aliyuncs.com/compatible-mode/v1"
        ),
        qwen_timeout_seconds=float(os.getenv("QWEN_TIMEOUT", "600")),
        qwen_enable_thinking=os.getenv("QWEN_ENABLE_THINKING", "true").strip().lower() != "false",
        smtp_host=os.getenv("SMTP_HOST", "").strip() or None,
        smtp_port=int(os.getenv("SMTP_PORT", "587")),
        smtp_user=os.getenv("SMTP_USER", "").strip() or None,
        smtp_password=os.getenv("SMTP_PASSWORD", "").strip() or None,
        smtp_from=os.getenv("SMTP_FROM", "").strip() or None,
        razorpay_key_id=os.getenv("RAZORPAY_KEY_ID", "").strip() or None,
        razorpay_key_secret=os.getenv("RAZORPAY_KEY_SECRET", "").strip() or None,
        evaluation_price_inr=int(os.getenv("EVALUATION_PRICE_INR", "199")),
        pro_price_inr=int(os.getenv("PRO_PRICE_INR", "299")),
        pro_pass_days=int(os.getenv("PRO_PASS_DAYS", "30")),
        pro_full_evaluations_per_pass=int(os.getenv("PRO_FULL_EVALUATIONS_PER_PASS", "3")),
        admin_secret=os.getenv("ADMIN_SECRET", "").strip() or None,
        frontend_url=os.getenv("FRONTEND_URL", "").strip().rstrip("/") or None,
    )
