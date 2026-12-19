import hmac
import json
import secrets
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from datetime import datetime, timedelta, timezone

from app.core.config import get_settings
from app.core.identity import find_user_by_email, hash_one_time_code, normalize_email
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
    phone_verified: bool = False


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class SignupPendingOut(BaseModel):
    verification_required: bool = True
    email: str
    message: str
    email_sent: bool
    dev_code: str | None = None


class VerifyEmailRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)
    code: str = Field(..., min_length=6, max_length=6)


class ResendVerificationRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)


def _user_out(user: User, profile: CandidateProfile | None) -> UserOut:
    return UserOut(
        user_id=user.id,
        email=user.email,
        full_name=profile.full_name if profile else "",
        gender=profile.gender if profile else None,
        attempt_status=profile.attempt_status if profile else None,
        target_entry=profile.target_entry if profile else None,
        consent_accepted=user.consent_accepted,
        email_verified=bool(user.email_verified),
        phone_verified=bool(user.phone_verified_at and user.phone_e164),
    )


def _auth_response(user: User, profile: CandidateProfile | None) -> AuthResponse:
    return AuthResponse(
        access_token=create_access_token(user.id, user.email),
        user=_user_out(user, profile),
    )


def _issue_email_verification(user: User) -> tuple[str, bool]:
    code = str(secrets.randbelow(900000) + 100000)
    user.email_verify_code_hash = hash_one_time_code(code)
    user.email_verify_expires_at = datetime.now(timezone.utc) + timedelta(minutes=15)
    sent = send_email_verification_email(user.email, code)
    return code, sent


def _verification_pending(user: User, code: str, sent: bool) -> SignupPendingOut:
    settings = get_settings()
    local, _, domain = user.email.partition("@")
    masked = local if len(local) <= 4 else f"****{local[-4:]}"
    ending = f"{masked or '****'}@{domain or 'gmail.com'}"
    payload = SignupPendingOut(
        email=user.email,
        message=(
            f"A verification code was sent to your email ending with {ending}."
            if sent
            else "We could not email the verification code. Try again in a minute."
        ),
        email_sent=sent,
    )
    if not sent and settings.environment == "development":
        payload.dev_code = code
        payload.message = "Enter the development verification code to finish creating your account."
        payload.email_sent = True
    return payload


@router.post("/signup", response_model=SignupPendingOut, status_code=status.HTTP_201_CREATED)
def signup(payload: SignupRequest, db: Session = Depends(get_db)) -> SignupPendingOut:
    """Register a candidate account after explicit consent, then require email verification."""
    if not payload.consent_accepted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Consent must be accepted before creating an account.",
        )

    canonical_email = normalize_email(payload.email)
    existing = find_user_by_email(db, payload.email)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=canonical_email,
        email_canonical=canonical_email,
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
    code, sent = _issue_email_verification(user)
    db.commit()
    db.refresh(user)
    return _verification_pending(user, code, sent)


@router.post("/verify-email", response_model=AuthResponse)
def verify_email(payload: VerifyEmailRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Confirm the signup code and issue a session."""
    user = find_user_by_email(db, payload.email)
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )
    if user.email_verified:
        return _auth_response(user, user.profile)

    expires_at = user.email_verify_expires_at
    if expires_at is not None and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if (
        not user.email_verify_code_hash
        or expires_at is None
        or datetime.now(timezone.utc) > expires_at
        or hash_one_time_code(payload.code) != user.email_verify_code_hash
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired verification code.",
        )

    user.email_verified = True
    user.email_verify_code_hash = None
    user.email_verify_expires_at = None
    db.commit()
    db.refresh(user)
    return _auth_response(user, user.profile)


@router.post("/resend-verification", response_model=SignupPendingOut)
def resend_verification(
    payload: ResendVerificationRequest,
    db: Session = Depends(get_db),
) -> SignupPendingOut:
    """Send a fresh signup verification code."""
    user = find_user_by_email(db, payload.email)
    if user is None or not user.is_active or user.email_verified:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This account does not need email verification.",
        )
    code, sent = _issue_email_verification(user)
    db.commit()
    db.refresh(user)
    return _verification_pending(user, code, sent)


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Authenticate an existing candidate and issue a bearer token."""
    user = find_user_by_email(db, payload.email)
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
    if not user.email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verify your email before signing in.",
        )

    return _auth_response(user, user.profile)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)


class ResetPasswordRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)
    code: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=8, max_length=128)


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)) -> UserOut:
    """Return the authenticated candidate's profile summary."""
    return _user_out(current_user, current_user.profile)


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
    return _user_out(current_user, profile)


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    """Permanently delete the authenticated candidate's account and all associated data."""
    db.delete(current_user)
    db.commit()


@router.post("/google", response_model=AuthResponse)
def google_auth(payload: GoogleAuthRequest, db: Session = Depends(get_db)) -> AuthResponse:
    """Sign in or sign up using a verified Google ID token."""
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

    email = normalize_email(str(token_info.get("email", "")))
    if not email:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Google token did not include an email address.",
        )

    user = find_user_by_email(db, email)
    if user is None:
        full_name = str(token_info.get("name") or email.split("@")[0]).strip()
        user = User(
            email=email,
            email_canonical=email,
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
        if not user.email_verified:
            user.email_verified = True
            user.email_verify_code_hash = None
            user.email_verify_expires_at = None
            db.commit()
        profile = user.profile

    return _auth_response(user, profile)


class ForgotPasswordRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)


class ResetPasswordRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)
    code: str = Field(..., min_length=6, max_length=6)
    new_password: str = Field(..., min_length=8, max_length=128)


@router.post("/forgot-password")
def forgot_password(
    payload: ForgotPasswordRequest,
    db: Session = Depends(get_db),
) -> dict[str, object]:
    """Generate a 15-minute 6-digit reset code and email it if SMTP is configured."""
    user = find_user_by_email(db, payload.email)
    if user is None or not user.is_active:
        return {
            "message": "No account uses that email.",
            "email_sent": False,
        }

    normalized_email = user.email
    code = str(secrets.randbelow(900000) + 100000)
    _RESET_CODES[normalized_email] = (code, time.time() + 900.0)
    sent = send_password_reset_email(normalized_email, code)
    settings = get_settings()
    local, _, domain = normalized_email.partition("@")
    masked = local if len(local) <= 4 else f"****{local[-4:]}"
    ending = f"{masked or '****'}@{domain or 'gmail.com'}"
    resp: dict[str, object] = {
        "message": (
            f"A reset code was sent to your Gmail account ending with {ending}."
            if sent
            else "We could not email the reset code. Try again in a minute."
        ),
        "email_sent": sent,
    }
    if not sent and settings.environment == "development":
        resp["dev_code"] = code
    return resp


@router.post("/reset-password")
def reset_password(
    payload: ResetPasswordRequest,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Verify the 6-digit reset code and update the user's password."""
    user = find_user_by_email(db, payload.email)
    normalized_email = user.email if user is not None else normalize_email(payload.email)
    entry = _RESET_CODES.get(normalized_email)
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset code.",
        )
    saved_code, expires_at = entry
    if time.time() > expires_at or payload.code.strip() != saved_code:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired reset code.",
        )

    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Account not found.",
        )

    user.hashed_password = hash_password(payload.new_password)
    db.commit()
    _RESET_CODES.pop(normalized_email, None)
    return {"message": "Password updated successfully. You can now sign in."}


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
