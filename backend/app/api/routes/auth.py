import hashlib
import hmac
import json
import re
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.routes.billing import is_pro_active
from app.core.config import get_settings
from app.core.rate_limit import enforce_rate_limit
from app.core.security import (
    create_access_token,
    get_current_user,
    hash_password,
    password_needs_rehash,
    verify_password,
)
from app.database.connection import SessionLocal, get_db
from app.database.models.identity import CandidateProfile, FeedbackMessage, User
from app.notifications.email import (
    send_email_verification_email,
    send_feedback_email,
    send_password_reset_email,
)

router = APIRouter(prefix="/api/v1/auth", tags=["Authentication & Account"])

# {normalized_email: (6_digit_code, expires_at_unix)}
_RESET_CODES: dict[str, tuple[str, float]] = {}
_VERIFY_CODES: dict[str, tuple[str, float]] = {}


class SignupRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)
    password: str = Field(..., min_length=8, max_length=128)
    full_name: str = Field(..., min_length=1, max_length=160)
    gender: str | None = Field(default=None, max_length=32)
    attempt_status: str | None = Field(default=None, max_length=32)
    target_entry: str | None = Field(default=None, max_length=120)
    consent_accepted: bool


class LoginRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)
    password: str = Field(..., min_length=1, max_length=128)


class GoogleAuthRequest(BaseModel):
    credential: str = Field(..., min_length=10)


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(..., min_length=1, max_length=160)
    gender: str | None = Field(default=None, max_length=32)
    attempt_status: str | None = Field(default=None, max_length=32)
    target_entry: str | None = Field(default=None, max_length=120)


class UserOut(BaseModel):
    user_id: uuid.UUID
    email: str
    full_name: str
    gender: str | None = None
    attempt_status: str | None = None
    target_entry: str | None = None
    consent_accepted: bool
    email_verified: bool = True
    # True only while a paid 30-day Pro pass covers today.
    pro_active: bool = False


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
    verification_email_sent: bool | None = None
    dev_code: str | None = None


def _user_out(user: User, profile: CandidateProfile | None, db: Session) -> UserOut:
    return UserOut(
        user_id=user.id,
        email=user.email,
        full_name=profile.full_name if profile else "",
        gender=profile.gender if profile else None,
        attempt_status=profile.attempt_status if profile else None,
        target_entry=profile.target_entry if profile else None,
        consent_accepted=user.consent_accepted,
        email_verified=bool(user.email_verified),
        pro_active=is_pro_active(db, user.id),
    )


def _issue_email_verification(email: str) -> tuple[bool, str | None]:
    code = str(secrets.randbelow(900000) + 100000)
    expires_at = time.time() + 900
    _VERIFY_CODES[email] = (code, expires_at)
    sent = send_email_verification_email(email, code)
    settings = get_settings()
    dev_code = code if (not sent and settings.environment == "development") else None
    return sent, dev_code


def _validate_strong_password(password: str) -> None:
    """Enforce a strong password policy for new and reset passwords."""
    missing: list[str] = []
    if len(password) < 8:
        missing.append("at least 8 characters")
    if not re.search(r"[A-Z]", password):
        missing.append("an uppercase letter")
    if not re.search(r"[a-z]", password):
        missing.append("a lowercase letter")
    if not re.search(r"\d", password):
        missing.append("a number")
    if not re.search(r"[^A-Za-z0-9\s]", password):
        missing.append("a special character")
    if missing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Password must include {', '.join(missing)}.",
        )


@router.post("/signup", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, request: Request, db: Session = Depends(get_db)) -> AuthResponse:
    """Register a candidate account after explicit consent."""
    enforce_rate_limit(request, "signup", max_requests=10, window_seconds=600)
    if not payload.consent_accepted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Consent must be accepted before creating an account.",
        )
    _validate_strong_password(payload.password)

    normalized_email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=normalized_email,
        hashed_password=hash_password(payload.password),
        is_active=True,
        consent_accepted=True,
        email_verified=False,
    )
    db.add(user)
    db.flush()

    profile = CandidateProfile(
        user_id=user.id,
        full_name=payload.full_name.strip(),
        gender=payload.gender,
        attempt_status=payload.attempt_status,
        target_entry=payload.target_entry,
    )
    db.add(profile)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email)
    sent, dev_code = _issue_email_verification(user.email)
    return AuthResponse(
        access_token=token,
        user=_user_out(user, profile, db),
        verification_email_sent=sent,
        dev_code=dev_code,
    )


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, request: Request, db: Session = Depends(get_db)) -> AuthResponse:
    """Authenticate an existing candidate and issue a bearer token."""
    enforce_rate_limit(request, "login", max_requests=20, window_seconds=300)
    normalized_email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(payload.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if password_needs_rehash(user.hashed_password):
        user.hashed_password = hash_password(payload.password)
        db.commit()
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is inactive.",
        )

    profile = user.profile
    token = create_access_token(user.id, user.email)
    return AuthResponse(
        access_token=token,
        user=_user_out(user, profile, db),
    )


@router.get("/me", response_model=UserOut)
def get_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    """Return the authenticated candidate's profile summary."""
    return _user_out(current_user, current_user.profile, db)


@router.patch("/me", response_model=UserOut)
def update_me(
    payload: ProfileUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    """Update the authenticated candidate's profile details."""
    profile = current_user.profile
    if profile is None:
        profile = CandidateProfile(
            user_id=current_user.id,
            full_name=payload.full_name.strip(),
            gender=payload.gender,
            attempt_status=payload.attempt_status,
            target_entry=payload.target_entry,
        )
        db.add(profile)
    else:
        profile.full_name = payload.full_name.strip()
        profile.gender = payload.gender
        profile.attempt_status = payload.attempt_status
        profile.target_entry = payload.target_entry

    db.commit()
    db.refresh(profile)
    return _user_out(current_user, profile, db)


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Permanently delete the authenticated candidate's account and all associated data."""
    db.delete(current_user)
    db.commit()


@router.post("/google", response_model=AuthResponse)
def google_auth(payload: GoogleAuthRequest, request: Request, db: Session = Depends(get_db)) -> AuthResponse:
    """Sign in or sign up using a verified Google ID token."""
    enforce_rate_limit(request, "google", max_requests=20, window_seconds=300)
    settings = get_settings()
    if not settings.google_client_id:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Google Sign-In is not configured. Set GOOGLE_CLIENT_ID in backend/.env.",
        )

    token_url = (
        "https://oauth2.googleapis.com/tokeninfo?id_token="
        + urllib.parse.quote(payload.credential, safe="")
    )
    try:
        with urllib.request.urlopen(token_url, timeout=10) as resp:
            token_info = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, json.JSONDecodeError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Unable to verify Google credential.",
        ) from exc

    if token_info.get("aud") != settings.google_client_id:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token audience mismatch.",
        )
    if str(token_info.get("email_verified", "")).lower() != "true":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google email is not verified.",
        )

    email = str(token_info.get("email", "")).strip().lower()
    if not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token did not include an email address.",
        )

    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        full_name = str(token_info.get("name") or email.split("@")[0]).strip()
        user = User(
            email=email,
            hashed_password=None,
            is_active=True,
            consent_accepted=True,
            email_verified=True,
        )
        db.add(user)
        db.flush()
        profile = CandidateProfile(user_id=user.id, full_name=full_name)
        db.add(profile)
        db.commit()
        db.refresh(user)
    else:
        if not user.is_active:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is inactive.",
            )
        profile = user.profile
        if not user.email_verified:
            user.email_verified = True
            db.commit()
            db.refresh(user)

    token = create_access_token(user.id, user.email)
    return AuthResponse(
        access_token=token,
        user=_user_out(user, profile, db),
    )


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)


class ResetPasswordRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)
    code: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=8, max_length=128)
    reset_token: str | None = Field(default=None, max_length=512)


def _pw_fingerprint(hashed_password: str | None) -> str:
    return hashlib.sha256((hashed_password or "oauth-only").encode("utf-8")).hexdigest()[:16]


def _make_reset_token(email: str, code: str, expires_at: int, hashed_password: str | None) -> str:
    """Stateless HMAC token so reset codes survive server restarts or multiple workers."""
    secret = get_settings().secret_key.encode("utf-8")
    code_hash = hashlib.sha256(f"{email}:{code}".encode("utf-8")).hexdigest()[:24]
    pw_fp = _pw_fingerprint(hashed_password)
    body = f"{expires_at}.{code_hash}.{pw_fp}"
    sig = hmac.new(secret, f"{email}:{body}".encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{body}.{sig}"


def _verify_reset_token(
    token: str,
    email: str,
    code: str,
    hashed_password: str | None,
) -> bool:
    parts = token.split(".")
    if len(parts) != 4:
        return False
    exp_raw, code_hash, pw_fp, sig = parts
    try:
        expires_at = int(exp_raw)
    except ValueError:
        return False
    if time.time() > expires_at:
        return False
    if not hmac.compare_digest(pw_fp, _pw_fingerprint(hashed_password)):
        return False
    expected_code_hash = hashlib.sha256(f"{email}:{code}".encode("utf-8")).hexdigest()[:24]
    if not hmac.compare_digest(code_hash, expected_code_hash):
        return False
    secret = get_settings().secret_key.encode("utf-8")
    body = f"{exp_raw}.{code_hash}.{pw_fp}"
    expected_sig = hmac.new(secret, f"{email}:{body}".encode("utf-8"), hashlib.sha256).hexdigest()
    return hmac.compare_digest(sig, expected_sig)


@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    enforce_rate_limit(request, "forgot-password", max_requests=5, window_seconds=900)
    """Generate a 15-minute 6-digit reset code and email it via Resend or SMTP."""
    normalized_email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    generic = {
        "message": "If that email has an account, a reset code was sent.",
        "email_sent": True,
    }
    if user is None or not user.is_active:
        # Keep the payload shape identical so callers cannot probe which emails exist.
        fake_code = "000000"
        fake_exp = int(time.time() + 900)
        return {
            **generic,
            "reset_token": _make_reset_token(normalized_email, fake_code, fake_exp, None),
        }

    code = str(secrets.randbelow(900000) + 100000)
    expires_at = int(time.time() + 900)
    _RESET_CODES[normalized_email] = (code, float(expires_at))
    reset_token = _make_reset_token(normalized_email, code, expires_at, user.hashed_password)
    sent = send_password_reset_email(normalized_email, code)
    settings = get_settings()
    resp: dict[str, object] = {
        **generic,
        "reset_token": reset_token,
    }
    if not sent and settings.environment == "development":
        resp["dev_code"] = code
        resp["email_sent"] = False
    return resp


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    enforce_rate_limit(request, "reset-password", max_requests=10, window_seconds=900)
    """Verify the 6-digit reset code and update the user's password."""
    normalized_email = payload.email.strip().lower()
    clean_code = payload.code.strip()

    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset code.",
        )

    valid = False
    if payload.reset_token:
        valid = _verify_reset_token(
            payload.reset_token,
            normalized_email,
            clean_code,
            user.hashed_password,
        )

    if not valid:
        entry = _RESET_CODES.get(normalized_email)
        if entry is not None:
            saved_code, expires_at = entry
            valid = time.time() <= expires_at and hmac.compare_digest(clean_code, saved_code)

    if not valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset code.",
        )

    _validate_strong_password(payload.new_password)
    user.hashed_password = hash_password(payload.new_password)
    db.commit()
    _RESET_CODES.pop(normalized_email, None)
    return {"message": "Password updated successfully. You can now sign in."}


class VerifyEmailRequest(BaseModel):
    code: str = Field(..., min_length=6, max_length=6)


@router.post("/verify-email", response_model=UserOut)
def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> UserOut:
    enforce_rate_limit(request, "verify-email", max_requests=10, window_seconds=900)
    if current_user.email_verified:
        return _user_out(current_user, current_user.profile, db)

    clean_code = payload.code.strip()
    entry = _VERIFY_CODES.get(current_user.email)
    valid = False
    if entry is not None:
        saved_code, expires_at = entry
        valid = time.time() <= expires_at and hmac.compare_digest(clean_code, saved_code)
    if not valid:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )

    current_user.email_verified = True
    db.commit()
    db.refresh(current_user)
    _VERIFY_CODES.pop(current_user.email, None)
    return _user_out(current_user, current_user.profile, db)


@router.post("/resend-verification")
def resend_verification(
    request: Request,
    current_user: User = Depends(get_current_user),
) -> dict[str, object]:
    enforce_rate_limit(
        request,
        "resend-verification",
        max_requests=5,
        window_seconds=900,
        user_id=str(current_user.id),
    )
    if current_user.email_verified:
        return {"message": "This email is already verified.", "email_sent": True}

    sent, dev_code = _issue_email_verification(current_user.email)
    resp: dict[str, object] = {
        "message": (
            "A verification code was sent to your email."
            if sent
            else "We could not email the verification code. Try again in a minute."
        ),
        "email_sent": sent,
    }
    if dev_code:
        resp["dev_code"] = dev_code
    return resp



class FeedbackRequest(BaseModel):
    category: str = Field(default="Suggestion", min_length=2, max_length=40)
    message: str = Field(..., min_length=5, max_length=2000)


@router.post("/feedback")
def submit_feedback(
    payload: FeedbackRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    x_mail_via: str | None = Header(default=None, alias="X-Mail-Via"),
) -> dict[str, object]:
    """Save logged-in candidate feedback, then email it without holding the response."""
    sender_name = (
        current_user.profile.full_name.strip()
        if current_user.profile and current_user.profile.full_name
        else current_user.email
    )
    category = payload.category.strip()
    message = payload.message.strip()
    sender_email = current_user.email
    row = FeedbackMessage(
        user_id=current_user.id,
        sender_name=sender_name,
        sender_email=current_user.email,
        category=category,
        message=message,
        email_sent=False,
    )
    db.add(row)
    db.commit()
    db.refresh(row)

    # The website host sends mail itself when it can. Otherwise try SMTP here
    # after the response, so the button does not wait on a blocked mail port.
    if x_mail_via != "app":
        feedback_id = row.id

        def _deliver() -> None:
            sent = send_feedback_email(
                sender_name=sender_name,
                sender_email=sender_email,
                category=category,
                message=message,
            )
            if not sent:
                return
            with SessionLocal() as session:
                saved = session.get(FeedbackMessage, feedback_id)
                if saved is None:
                    return
                saved.email_sent = True
                session.commit()

        threading.Thread(target=_deliver, daemon=True).start()

    return {
        "id": str(row.id),
        "email_sent": False,
        "message": "Thanks, we saved your feedback.",
        "sender_name": sender_name,
        "sender_email": sender_email,
    }


@router.post("/feedback/{feedback_id}/sent")
def mark_feedback_sent(
    feedback_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    """Record that the website host delivered this feedback email."""
    row = db.get(FeedbackMessage, feedback_id)
    if row is None or row.user_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Feedback not found.")
    row.email_sent = True
    db.commit()
    return {"email_sent": True}


@router.get("/admin/feedback")
def list_feedback(
    db: Session = Depends(get_db),
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
) -> list[dict[str, object]]:
    """List saved feedback for the site owner."""
    settings = get_settings()
    if not settings.admin_secret:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Admin feedback is disabled.",
        )
    if not x_admin_secret or not hmac.compare_digest(x_admin_secret, settings.admin_secret):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid admin secret.",
        )
    rows = db.scalars(
        select(FeedbackMessage).order_by(FeedbackMessage.created_at.desc()).limit(100)
    ).all()
    return [
        {
            "id": str(row.id),
            "sender_name": row.sender_name,
            "sender_email": row.sender_email,
            "category": row.category,
            "message": row.message,
            "email_sent": row.email_sent,
            "created_at": row.created_at.isoformat(),
        }
        for row in rows
    ]
