import hashlib
import os
from dataclasses import dataclass, replace
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

# Every account gets one free full evaluation again from this moment.
DEFAULT_FREE_EVAL_RESET_AT = "2026-12-21T01:21:00+05:30"
_INSECURE_SECRET_KEYS = {
    "",
    "dev-only-insecure-secret-change-me",
    "replace-with-a-long-random-secret",
}
# SHA-256 of the admin secret that was previously committed in .env.example.
_COMPROMISED_ADMIN_SECRET_SHA256 = (
    "b4418a08a9298d9b45a055096d47570c5d6a31f55ef3acb562c0fe4ac4a77ddd"
)


def _parse_reset_at(raw: str) -> datetime | None:
    cleaned = raw.strip()
    if not cleaned:
        return None
    parsed = datetime.fromisoformat(cleaned)
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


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
class ModelConfig:
    """One AI model endpoint (evaluation or OCR), read entirely from environment variables."""

    provider: str
    model: str
    api_key: str | None
    base_url: str | None
    fallback_models: tuple[str, ...]
    timeout_seconds: float
    temperature: float | None
    enable_thinking: bool | None
    input_price_per_million: float | None
    output_price_per_million: float | None


# Older per-provider variable names, still read so existing deployments keep working.
_LEGACY_ENV: dict[str, dict[str, tuple[str, ...]]] = {
    "gemini": {"model": ("GEMINI_MODEL",), "api_key": ("GEMINI_API_KEY",)},
    "qwen": {
        "model": ("QWEN_MODEL",),
        "api_key": ("QWEN_API_KEY", "DASHSCOPE_API_KEY"),
        "base_url": ("QWEN_BASE_URL",),
        "timeout": ("QWEN_TIMEOUT",),
        "enable_thinking": ("QWEN_ENABLE_THINKING",),
    },
    "openai": {"api_key": ("OPENAI_API_KEY",)},
    "openrouter": {"api_key": ("OPENROUTER_API_KEY",)},
    "deepseek": {"api_key": ("DEEPSEEK_API_KEY",)},
}

_DEFAULT_MODELS: dict[str, str] = {"qwen": "qwen4-max"}


def _env(name: str) -> str:
    return os.getenv(name, "").strip()


def _first_env(*names: str) -> str:
    for name in names:
        value = _env(name)
        if value:
            return value
    return ""


def _optional_float(raw: str) -> float | None:
    return float(raw) if raw else None


def _optional_bool(raw: str) -> bool | None:
    if not raw:
        return None
    return raw.lower() in {"1", "true", "yes", "on"}


def _model_list(raw: str) -> tuple[str, ...]:
    if raw.lower() == "none":
        return ()
    return tuple(name.strip() for name in raw.split(",") if name.strip())


def _load_model_config(prefix: str, inherit: ModelConfig | None = None) -> ModelConfig:
    """Read {prefix}PROVIDER, {prefix}MODEL, ... falling back to `inherit` when it is the same provider."""
    provider = _env(f"{prefix}PROVIDER").lower() or (inherit.provider if inherit else "gemini")
    base = inherit if inherit is not None and inherit.provider == provider else None
    legacy = _LEGACY_ENV.get(provider, {})

    def pick(field: str, inherited: str = "") -> str:
        return _first_env(f"{prefix}{field.upper()}", *legacy.get(field, ())) or inherited

    raw_fallbacks = os.getenv(f"{prefix}FALLBACK_MODELS")
    if raw_fallbacks is not None:
        fallback_models = _model_list(raw_fallbacks.strip())
    elif base is not None:
        fallback_models = base.fallback_models
    elif provider == "gemini":
        from app.ai.providers.gemini_models import FREE_TIER_MODEL_PRIORITY

        fallback_models = FREE_TIER_MODEL_PRIORITY
    else:
        fallback_models = ()

    default_timeout = "120" if provider == "gemini" else "600"
    model = pick("model", base.model if base else _DEFAULT_MODELS.get(provider, ""))
    # Prices describe one model, so they are only inherited when the model is unchanged.
    same_model = base is not None and base.model == model

    def inherited_float(field: str, value: float | None) -> float | None:
        raw = _env(f"{prefix}{field}")
        return _optional_float(raw) if raw else value

    thinking_raw = pick("enable_thinking")
    return ModelConfig(
        provider=provider,
        model=model,
        api_key=pick("api_key", (base.api_key or "") if base else "") or None,
        base_url=pick("base_url", (base.base_url or "") if base else "") or None,
        fallback_models=fallback_models,
        timeout_seconds=float(
            pick("timeout", str(base.timeout_seconds) if base else default_timeout)
        ),
        temperature=inherited_float("TEMPERATURE", base.temperature if base else None),
        enable_thinking=(
            _optional_bool(thinking_raw) if thinking_raw else (base.enable_thinking if base else None)
        ),
        input_price_per_million=inherited_float(
            "PRICE_INPUT_PER_MILLION", base.input_price_per_million if same_model else None
        ),
        output_price_per_million=inherited_float(
            "PRICE_OUTPUT_PER_MILLION", base.output_price_per_million if same_model else None
        ),
    )


# Pipeline stages that can each use their own model through AI_<STAGE>_* variables.
ROUTED_STAGES: tuple[str, ...] = ("tat", "wat", "srt", "sdt", "synthesis")


# Practice, interview and lecturette AI stay on Qwen 35B unless AI_PRACTICE_* says otherwise.
_DEFAULT_PRACTICE_MODELS: dict[str, str] = {
    "qwen": "qwen4-35b-a3b",
    "openrouter": "qwen/qwen4-35b-a3b",
}
# Handwriting OCR uses Qwen Flash unless OCR_* says otherwise.
_DEFAULT_OCR_MODELS: dict[str, str] = {
    "qwen": "qwen3.8-flash",
    "openrouter": "qwen/qwen3.8-flash",
}


def _env_block_is_set(prefix: str) -> bool:
    return any(key.startswith(prefix) and value.strip() for key, value in os.environ.items())


def _optional_model_config(prefix: str, ai_model: ModelConfig) -> ModelConfig | None:
    """A model block that exists only when at least one of its variables is set."""
    return _load_model_config(prefix, inherit=ai_model) if _env_block_is_set(prefix) else None


def _qwen_route(ai_model: ModelConfig) -> tuple[str, str, str | None] | None:
    """Pick a Qwen-capable provider and key, even when the main evaluation model is Gemini."""
    qwen_key = _first_env("QWEN_API_KEY", "DASHSCOPE_API_KEY")
    if ai_model.provider == "qwen" and (ai_model.api_key or qwen_key):
        return "qwen", (ai_model.api_key or qwen_key), ai_model.base_url
    if qwen_key:
        return "qwen", qwen_key, _first_env("QWEN_BASE_URL") or None

    openrouter_key = _first_env("OPENROUTER_API_KEY")
    if ai_model.provider == "openrouter" and (ai_model.api_key or openrouter_key):
        return "openrouter", (ai_model.api_key or openrouter_key), ai_model.base_url
    if openrouter_key:
        return "openrouter", openrouter_key, None
    return None


def _routed_qwen_config(
    ai_model: ModelConfig,
    models: dict[str, str],
    *,
    enable_thinking: bool | None = False,
) -> ModelConfig | None:
    route = _qwen_route(ai_model)
    if route is None:
        model = models.get(ai_model.provider)
        if model is None or model == ai_model.model:
            return None
        return replace(
            ai_model,
            model=model,
            fallback_models=(),
            enable_thinking=enable_thinking if enable_thinking is not None else ai_model.enable_thinking,
            input_price_per_million=None,
            output_price_per_million=None,
        )

    provider, api_key, base_url = route
    model = models[provider]
    if provider == ai_model.provider and model == ai_model.model:
        return None
    timeout = ai_model.timeout_seconds if ai_model.provider == provider else 600.0
    return ModelConfig(
        provider=provider,
        model=model,
        api_key=api_key,
        base_url=base_url,
        fallback_models=(),
        timeout_seconds=timeout,
        temperature=ai_model.temperature if ai_model.provider == provider else None,
        enable_thinking=enable_thinking,
        input_price_per_million=None,
        output_price_per_million=None,
    )


def _practice_model_config(ai_model: ModelConfig) -> ModelConfig | None:
    if _env_block_is_set("AI_PRACTICE_"):
        return _load_model_config("AI_PRACTICE_", inherit=ai_model)
    return _routed_qwen_config(ai_model, _DEFAULT_PRACTICE_MODELS, enable_thinking=False)


_OCR_MODEL_ENV_KEYS = (
    "OCR_PROVIDER",
    "OCR_MODEL",
    "OCR_API_KEY",
    "OCR_BASE_URL",
    "OCR_TIMEOUT",
    "OCR_TEMPERATURE",
    "OCR_FALLBACK_MODELS",
    "OCR_ENABLE_THINKING",
    "OCR_PRICE_INPUT_PER_MILLION",
    "OCR_PRICE_OUTPUT_PER_MILLION",
)


def _ocr_model_block_is_set() -> bool:
    return any(_env(key) for key in _OCR_MODEL_ENV_KEYS)


def _ocr_model_config(ai_model: ModelConfig) -> ModelConfig:
    if _ocr_model_block_is_set():
        return _load_model_config("OCR_", inherit=ai_model)
    routed = _routed_qwen_config(ai_model, _DEFAULT_OCR_MODELS, enable_thinking=False)
    return routed or _load_model_config("OCR_", inherit=ai_model)


def _load_routing(
    ai_model: ModelConfig,
) -> tuple[dict[str, ModelConfig], ModelConfig | None, ModelConfig | None]:
    """Per-stage models (unset fields inherit AI_*), then the optional escalation and practice models."""
    stages = {
        stage: _load_model_config(f"AI_{stage.upper()}_", inherit=ai_model) for stage in ROUTED_STAGES
    }
    escalation = _optional_model_config("AI_ESCALATION_", ai_model)
    practice = _practice_model_config(ai_model)
    return stages, escalation, practice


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
    ai: ModelConfig
    ocr: ModelConfig
    stage_models: dict[str, ModelConfig]
    escalation: ModelConfig | None
    practice: ModelConfig | None
    smtp_host: str | None
    smtp_port: int
    smtp_user: str | None
    smtp_password: str | None
    smtp_from: str | None
    mail_bridge_token: str | None
    resend_api_key: str | None
    resend_from: str | None
    razorpay_key_id: str | None
    razorpay_key_secret: str | None
    razorpay_webhook_secret: str | None
    evaluation_price_inr: int
    pro_extra_evaluation_price_inr: int
    pro_price_inr: int
    pro_pass_days: int
    pro_full_evaluations_per_pass: int
    pro_daily_evaluation_limit: int
    pro_daily_practice_analyses_per_test: int
    free_eval_reset_at: datetime | None
    admin_secret: str | None
    frontend_url: str | None
    eval_max_concurrent: int
    ocr_max_concurrent: int
    db_pool_size: int
    db_max_overflow: int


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

    ai_model = _load_model_config("AI_")
    ocr_model = _ocr_model_config(ai_model)
    stage_models, escalation_model, practice_model = _load_routing(ai_model)
    environment = os.getenv("ENVIRONMENT", "development")
    secret_key = os.getenv("SECRET_KEY", "dev-only-insecure-secret-change-me")
    _assert_production_secrets(environment, secret_key)

    return Settings(
        app_name=os.getenv("APP_NAME", "Reflect API"),
        app_description=os.getenv(
            "APP_DESCRIPTION",
            "SSB Psychology Preparation and Response Analysis Platform",
        ),
        app_version=os.getenv("APP_VERSION", "0.1.0"),
        environment=environment,
        log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
        host=os.getenv("HOST", "127.0.0.1"),
        port=int(os.getenv("PORT", "8000")),
        secret_key=secret_key,
        access_token_expire_minutes=int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "1440")),
        google_client_id=os.getenv("GOOGLE_CLIENT_ID", "").strip() or None,
        database_url=raw_db_url,
        sql_echo=os.getenv("SQL_ECHO", "false").lower() == "true",
        ai=ai_model,
        ocr=ocr_model,
        stage_models=stage_models,
        escalation=escalation_model,
        practice=practice_model,
        smtp_host=os.getenv("SMTP_HOST", "").strip() or None,
        smtp_port=int(os.getenv("SMTP_PORT", "587")),
        smtp_user=os.getenv("SMTP_USER", "").strip() or None,
        smtp_password=os.getenv("SMTP_PASSWORD", "").strip() or None,
        smtp_from=os.getenv("SMTP_FROM", "").strip() or None,
        mail_bridge_token=os.getenv("MAIL_BRIDGE_TOKEN", "").strip() or None,
        resend_api_key=os.getenv("RESEND_API_KEY", "").strip() or None,
        resend_from=os.getenv("RESEND_FROM", "").strip() or None,
        razorpay_key_id=os.getenv("RAZORPAY_KEY_ID", "").strip() or None,
        razorpay_key_secret=os.getenv("RAZORPAY_KEY_SECRET", "").strip() or None,
        razorpay_webhook_secret=os.getenv("RAZORPAY_WEBHOOK_SECRET", "").strip() or None,
        evaluation_price_inr=int(os.getenv("EVALUATION_PRICE_INR", "149")),
        pro_extra_evaluation_price_inr=int(os.getenv("PRO_EXTRA_EVALUATION_PRICE_INR", "49")),
        pro_price_inr=int(os.getenv("PRO_PRICE_INR", "299")),
        pro_pass_days=int(os.getenv("PRO_PASS_DAYS", "30")),
        # Full evaluations included in each 30-day pass bought from now on (0 = unlimited).
        pro_full_evaluations_per_pass=int(os.getenv("PRO_FULL_EVALUATIONS_PER_PASS", "3")),
        # Fair-use cap on unlimited Pro full evaluations per rolling 24 hours (0 = no cap).
        pro_daily_evaluation_limit=int(os.getenv("PRO_DAILY_EVALUATION_LIMIT", "2")),
        # Hidden fair-use cap on Pro practice analyses per test per rolling 24 hours (0 = no cap).
        pro_daily_practice_analyses_per_test=int(
            os.getenv("PRO_DAILY_PRACTICE_ANALYSES_PER_TEST", "6")
        ),
        free_eval_reset_at=_parse_reset_at(
            os.getenv("FREE_EVAL_RESET_AT", DEFAULT_FREE_EVAL_RESET_AT)
        ),
        admin_secret=_safe_admin_secret(os.getenv("ADMIN_SECRET", "").strip() or None),
        frontend_url=os.getenv("FRONTEND_URL", "").strip().rstrip("/") or None,
        eval_max_concurrent=max(1, min(int(os.getenv("EVAL_MAX_CONCURRENT", "4")), 16)),
        ocr_max_concurrent=max(1, min(int(os.getenv("OCR_MAX_CONCURRENT", "3")), 16)),
        db_pool_size=max(5, int(os.getenv("DB_POOL_SIZE", "10"))),
        db_max_overflow=max(0, int(os.getenv("DB_MAX_OVERFLOW", "20"))),
    )


def _safe_admin_secret(raw: str | None) -> str | None:
    if not raw:
        return None
    digest = hashlib.sha256(raw.encode("utf-8")).hexdigest()
    if digest == _COMPROMISED_ADMIN_SECRET_SHA256:
        return None
    return raw


def _assert_production_secrets(environment: str, secret_key: str) -> None:
    if environment != "production":
        return
    if secret_key.strip() in _INSECURE_SECRET_KEYS or len(secret_key.strip()) < 32:
        raise RuntimeError("SECRET_KEY must be a long random value in production.")

