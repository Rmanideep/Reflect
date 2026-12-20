"""Link a verified Indian mobile number to a signed-in account.

OTP is sent only when a candidate claims the free evaluation or buys evaluation
credits. Sign-in itself never sends an SMS. Codes go through 2Factor.

Without a 2Factor key outside production, codes are generated locally and returned
in the response so the flow can be tried before DLT approval.
"""

from collections import deque
import hmac
import json
import logging
import re
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import get_current_user
from app.database.connection import get_db
from app.database.models.identity import User, UserPhone

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/auth/phone", tags=["Authentication & Account"])

TWOFACTOR_BASE = "https://2factor.in/API/V1"
CODE_TTL_SECONDS = 600
RESEND_GAP_SECONDS = 30
MAX_SENDS_PER_HOUR = 5
MAX_FAILED_CHECKS = 5

_lock = threading.Lock()
_send_log: dict[str, deque[float]] = {}
_failed_checks: dict[str, int] = {}
# Test mode: {phone: (code, expires_at)}. Live mode: {phone: (session_id, expires_at)}.
_local_codes: dict[str, tuple[str, float]] = {}
_sessions: dict[str, tuple[str, float]] = {}


class SendCodeRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=20)


class SendCodeResponse(BaseModel):
    phone: str
    retry_after_seconds: int = RESEND_GAP_SECONDS
    dev_code: str | None = None


class VerifyCodeRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=20)
    code: str = Field(..., min_length=4, max_length=6)


class PhoneStatusOut(BaseModel):
    verified: bool
    phone: str | None = None


def normalize_indian_mobile(raw: str) -> str:
    """Return 91XXXXXXXXXX for a valid Indian mobile number, else raise 400."""
    digits = re.sub(r"\D", "", raw)
    if len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if len(digits) != 10 or digits[0] not in "6789":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Enter a valid 10-digit Indian mobile number.",
        )
    return "91" + digits


def user_has_verified_phone(db: Session, user_id) -> bool:
    return db.scalar(select(UserPhone.id).where(UserPhone.user_id == user_id)) is not None


def require_verified_phone(db: Session, user_id, action: str) -> None:
    if not user_has_verified_phone(db, user_id):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Verify your mobile number before {action}.",
        )


def _use_twofactor() -> bool:
    settings = get_settings()
    if settings.twofactor_api_key:
        return True
    if settings.environment.lower() == "production":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Phone verification is not available yet. Try again later.",
        )
    return False


def _twofactor(path: str) -> dict:
    settings = get_settings()
    url = f"{TWOFACTOR_BASE}/{settings.twofactor_api_key}/{path}"
    request = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(request, timeout=10) as resp:
            return json.loads(resp.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as exc:
        try:
            return json.loads(exc.read().decode("utf-8") or "{}")
        except json.JSONDecodeError:
            return {"Status": "Error", "Details": f"HTTP {exc.code}"}
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning("2Factor request failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Could not reach the SMS service. Try again in a minute.",
        ) from exc


def _check_send_allowed(phone: str, now: float) -> None:
    with _lock:
        sends = _send_log.setdefault(phone, deque())
        while sends and now - sends[0] > 3600:
            sends.popleft()
        if sends and now - sends[-1] < RESEND_GAP_SECONDS:
            wait = int(RESEND_GAP_SECONDS - (now - sends[-1])) + 1
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Wait {wait} seconds before asking for a new code.",
            )
        if len(sends) >= MAX_SENDS_PER_HOUR:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many codes requested for this number. Try again in an hour.",
            )
        sends.append(now)
        _failed_checks.pop(phone, None)


def _code_is_valid(phone: str, code: str) -> bool:
    if _use_twofactor():
        with _lock:
            stored = _sessions.get(phone)
        if stored is None or stored[1] < time.time():
            return False
        session_id = urllib.parse.quote(stored[0], safe="")
        otp = urllib.parse.quote(code, safe="")
        result = _twofactor(f"SMS/VERIFY/{session_id}/{otp}")
        matched = (
            str(result.get("Status", "")).lower() == "success"
            and "matched" in str(result.get("Details", "")).lower()
        )
        if matched:
            with _lock:
                _sessions.pop(phone, None)
        return matched
    with _lock:
        stored = _local_codes.get(phone)
        if stored is None or stored[1] < time.time():
            return False
        if len(stored[0]) != len(code) or not hmac.compare_digest(stored[0], code):
            return False
        _local_codes.pop(phone, None)
        return True


@router.get("", response_model=PhoneStatusOut)
def phone_status(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PhoneStatusOut:
    """Whether this account already has a verified mobile number."""
    link = db.scalar(select(UserPhone).where(UserPhone.user_id == current_user.id))
    if link is None:
        return PhoneStatusOut(verified=False)
    return PhoneStatusOut(verified=True, phone=link.phone)


@router.post("/send-code", response_model=SendCodeResponse)
def send_code(
    payload: SendCodeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SendCodeResponse:
    """Text a 6-digit code so this signed-in account can link a mobile number."""
    phone = normalize_indian_mobile(payload.phone)
    existing_for_user = db.scalar(select(UserPhone).where(UserPhone.user_id == current_user.id))
    if existing_for_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This account already has a verified mobile number.",
        )
    taken = db.scalar(select(UserPhone).where(UserPhone.phone == phone))
    if taken is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This mobile number is already linked to another account.",
        )

    use_live = _use_twofactor()
    _check_send_allowed(phone, time.time())

    if use_live:
        settings = get_settings()
        encoded_phone = urllib.parse.quote(phone, safe="")
        path = f"SMS/{encoded_phone}/AUTOGEN"
        if settings.twofactor_template_name:
            path += f"/{urllib.parse.quote(settings.twofactor_template_name, safe='')}"
        result = _twofactor(path)
        session_id = str(result.get("Details") or "")
        if str(result.get("Status", "")).lower() != "success" or not session_id:
            logger.warning("2Factor send failed for ...%s: %s", phone[-4:], result.get("Details"))
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not send the code. Try again in a minute.",
            )
        with _lock:
            _sessions[phone] = (session_id, time.time() + CODE_TTL_SECONDS)
        return SendCodeResponse(phone=phone)

    code = f"{secrets.randbelow(1_000_000):06d}"
    with _lock:
        _local_codes[phone] = (code, time.time() + CODE_TTL_SECONDS)
    logger.info("Phone verify test code for ...%s: %s", phone[-4:], code)
    return SendCodeResponse(phone=phone, dev_code=code)


@router.post("/verify", response_model=PhoneStatusOut)
def verify_code(
    payload: VerifyCodeRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PhoneStatusOut:
    """Attach a verified mobile number to the signed-in account."""
    phone = normalize_indian_mobile(payload.phone)
    code = re.sub(r"\D", "", payload.code)
    with _lock:
        if _failed_checks.get(phone, 0) >= MAX_FAILED_CHECKS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many wrong codes. Request a new code.",
            )

    existing_for_user = db.scalar(select(UserPhone).where(UserPhone.user_id == current_user.id))
    if existing_for_user is not None:
        if existing_for_user.phone == phone:
            return PhoneStatusOut(verified=True, phone=phone)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This account already has a verified mobile number.",
        )

    if not _code_is_valid(phone, code):
        with _lock:
            _failed_checks[phone] = _failed_checks.get(phone, 0) + 1
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="That code is wrong or has expired.",
        )
    with _lock:
        _failed_checks.pop(phone, None)

    taken = db.scalar(select(UserPhone).where(UserPhone.phone == phone))
    if taken is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This mobile number is already linked to another account.",
        )

    db.add(UserPhone(user_id=current_user.id, phone=phone))
    db.commit()
    return PhoneStatusOut(verified=True, phone=phone)
