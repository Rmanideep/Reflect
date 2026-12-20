"""Mobile number sign-in with a one-time code sent through MSG91.

Without MSG91 keys outside production, codes are generated locally and returned in
the response so the flow can be tried before DLT approval.
"""

import base64
from collections import deque
import hashlib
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

from app.api.routes.auth import AuthResponse, UserOut
from app.core.config import get_settings
from app.core.security import create_access_token
from app.database.connection import get_db
from app.database.models.identity import CandidateProfile, User, UserPhone

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1/auth/phone", tags=["Authentication & Account"])

MSG91_OTP_URL = "https://control.msg91.com/api/v5/otp"
CODE_TTL_SECONDS = 600
RESEND_GAP_SECONDS = 30
MAX_SENDS_PER_HOUR = 5
MAX_FAILED_CHECKS = 5
PHONE_TOKEN_TTL_SECONDS = 900

_lock = threading.Lock()
_send_log: dict[str, deque[float]] = {}
_failed_checks: dict[str, int] = {}
# Test mode only: {phone: (code, expires_at)}
_local_codes: dict[str, tuple[str, float]] = {}


class SendCodeRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=20)


class SendCodeResponse(BaseModel):
    phone: str
    retry_after_seconds: int = RESEND_GAP_SECONDS
    dev_code: str | None = None


class VerifyCodeRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=20)
    code: str = Field(..., min_length=4, max_length=6)


class VerifyCodeResponse(BaseModel):
    status: str
    access_token: str | None = None
    token_type: str = "bearer"
    user: UserOut | None = None
    phone_token: str | None = None


class CompleteSignupRequest(BaseModel):
    phone_token: str = Field(..., min_length=10)
    email: str = Field(..., min_length=5, max_length=320)
    full_name: str = Field(..., min_length=1, max_length=160)
    consent_accepted: bool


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


def _use_msg91() -> bool:
    settings = get_settings()
    if settings.msg91_auth_key and settings.msg91_template_id:
        return True
    if settings.environment.lower() == "production":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Phone sign-in is not available yet. Use email or Google for now.",
        )
    return False


def _msg91(method: str, path: str, params: dict[str, str]) -> dict:
    settings = get_settings()
    url = f"{MSG91_OTP_URL}{path}?{urllib.parse.urlencode(params)}"
    request = urllib.request.Request(
        url,
        method=method,
        headers={"authkey": settings.msg91_auth_key or "", "Content-Type": "application/json"},
        data=b"{}" if method == "POST" else None,
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as resp:
            return json.loads(resp.read().decode("utf-8") or "{}")
    except urllib.error.HTTPError as exc:
        try:
            return json.loads(exc.read().decode("utf-8") or "{}")
        except json.JSONDecodeError:
            return {"type": "error", "message": f"HTTP {exc.code}"}
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        logger.warning("MSG91 request failed: %s", exc)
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


def _sign_phone_token(phone: str) -> str:
    payload = {"phone": phone, "exp": int(time.time()) + PHONE_TOKEN_TTL_SECONDS}
    body = base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    return f"{body}.{_phone_token_sig(body)}"


def _phone_token_sig(body: str) -> str:
    key = (get_settings().secret_key + ":phone-verified").encode()
    return hmac.new(key, body.encode(), hashlib.sha256).hexdigest()


def _read_phone_token(token: str) -> str:
    try:
        body, sig = token.rsplit(".", 1)
        if not hmac.compare_digest(sig, _phone_token_sig(body)):
            raise ValueError("bad signature")
        payload = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if int(payload["exp"]) < int(time.time()):
            raise ValueError("expired")
        return str(payload["phone"])
    except (ValueError, KeyError, json.JSONDecodeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Your phone verification expired. Request a new code.",
        ) from exc


def _auth_response(user: User) -> AuthResponse:
    profile = user.profile
    return AuthResponse(
        access_token=create_access_token(user.id, user.email),
        user=UserOut(
            user_id=user.id,
            email=user.email,
            full_name=profile.full_name if profile else "",
            gender=profile.gender if profile else None,
            attempt_status=profile.attempt_status if profile else None,
            target_entry=profile.target_entry if profile else None,
            consent_accepted=user.consent_accepted,
        ),
    )


@router.post("/send-code", response_model=SendCodeResponse)
def send_code(payload: SendCodeRequest) -> SendCodeResponse:
    """Text a 6-digit sign-in code to an Indian mobile number."""
    phone = normalize_indian_mobile(payload.phone)
    use_msg91 = _use_msg91()
    _check_send_allowed(phone, time.time())

    if use_msg91:
        settings = get_settings()
        result = _msg91(
            "POST",
            "",
            {
                "template_id": settings.msg91_template_id or "",
                "mobile": phone,
                "otp_length": "6",
                "otp_expiry": str(CODE_TTL_SECONDS // 60),
            },
        )
        if result.get("type") != "success":
            logger.warning("MSG91 send failed for %s: %s", phone[-4:], result.get("message"))
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Could not send the code. Try again in a minute.",
            )
        return SendCodeResponse(phone=phone)

    code = f"{secrets.randbelow(1_000_000):06d}"
    with _lock:
        _local_codes[phone] = (code, time.time() + CODE_TTL_SECONDS)
    logger.info("Phone sign-in test code for ...%s: %s", phone[-4:], code)
    return SendCodeResponse(phone=phone, dev_code=code)


def _code_is_valid(phone: str, code: str) -> bool:
    if _use_msg91():
        result = _msg91("GET", "/verify", {"otp": code, "mobile": phone})
        return result.get("type") == "success"
    with _lock:
        stored = _local_codes.get(phone)
        if stored is None or stored[1] < time.time():
            return False
        if not hmac.compare_digest(stored[0], code):
            return False
        _local_codes.pop(phone, None)
        return True


@router.post("/verify", response_model=VerifyCodeResponse)
def verify_code(payload: VerifyCodeRequest, db: Session = Depends(get_db)) -> VerifyCodeResponse:
    """Sign in with the code, or return a short-lived phone token for a new account."""
    phone = normalize_indian_mobile(payload.phone)
    code = re.sub(r"\D", "", payload.code)
    with _lock:
        if _failed_checks.get(phone, 0) >= MAX_FAILED_CHECKS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many wrong codes. Request a new code.",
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

    link = db.scalar(select(UserPhone).where(UserPhone.phone == phone))
    if link is None:
        return VerifyCodeResponse(status="needs_email", phone_token=_sign_phone_token(phone))

    user = link.user
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is inactive.")
    auth = _auth_response(user)
    return VerifyCodeResponse(status="signed_in", access_token=auth.access_token, user=auth.user)


@router.post("/complete", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def complete_signup(payload: CompleteSignupRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Create an account for a verified phone number once the email is known."""
    phone = _read_phone_token(payload.phone_token)
    if not payload.consent_accepted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Consent must be accepted before creating an account.",
        )
    email = payload.email.strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enter a valid email.")

    existing_link = db.scalar(select(UserPhone).where(UserPhone.phone == phone))
    if existing_link is not None:
        return _auth_response(existing_link.user)
    if db.scalar(select(User).where(User.email == email)) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Sign in with email or Google instead.",
        )

    user = User(email=email, hashed_password=None, is_active=True, consent_accepted=True)
    db.add(user)
    db.flush()
    db.add(CandidateProfile(user_id=user.id, full_name=payload.full_name.strip()))
    db.add(UserPhone(user_id=user.id, phone=phone))
    db.commit()
    db.refresh(user)
    return _auth_response(user)
