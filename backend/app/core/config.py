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
    ollama_base_url: str | None
    ollama_model: str | None
    ollama_timeout_seconds: float
    gemini_api_key: str | None
    gemini_model: str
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
    whatsapp_access_token: str | None = None
    whatsapp_phone_number_id: str | None = None
    whatsapp_otp_template_name: str | None = None
    whatsapp_otp_template_lang: str | None = None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached application settings."""
    backend_root = Path(__file__).resolve().parents[2]
    _load_env_file(backend_root / ".env")

    base_url = os.getenv("OLLAMA_BASE_URL", "").strip() or None
    model = os.getenv("OLLAMA_MODEL", "").strip() or None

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
        ai_provider=os.getenv("AI_PROVIDER", "ollama"),
        ollama_base_url=base_url,
        ollama_model=model,
        ollama_timeout_seconds=float(os.getenv("OLLAMA_TIMEOUT", "600")),
        gemini_api_key=os.getenv("GEMINI_API_KEY", "").strip() or None,
        gemini_model=os.getenv("GEMINI_MODEL", "").strip(),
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
        whatsapp_access_token=os.getenv("WHATSAPP_ACCESS_TOKEN", "").strip() or None,
        whatsapp_phone_number_id=os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip() or None,
        whatsapp_otp_template_name=os.getenv("WHATSAPP_OTP_TEMPLATE_NAME", "").strip() or None,
        whatsapp_otp_template_lang=os.getenv("WHATSAPP_OTP_TEMPLATE_LANG", "").strip() or None,
    )
