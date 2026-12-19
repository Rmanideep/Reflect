import base64
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import secrets
import threading
import urllib.error
import urllib.request
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.identity import find_user_by_email, hash_one_time_code, normalize_indian_mobile
from app.core.security import get_current_user
from app.database.connection import SessionLocal, get_db
from app.database.models.billing import PaymentOrder
from app.database.models.evaluation_engine import Evaluation, Report
from app.database.models.identity import CandidateProfile, FreeReportPhone, PhoneOtpChallenge, User
from app.notifications.sms import send_phone_otp

router = APIRouter(prefix="/api/v1/billing", tags=["Billing"])

_CREDIT_LOCK = threading.Lock()
_IN_FLIGHT_EVALS: dict[uuid.UUID, int] = {}


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _used_report_count(db: Session, user_id: uuid.UUID) -> int:
    return int(
        db.scalar(
            select(func.count(Report.id))
            .join(Evaluation, Report.evaluation_id == Evaluation.id)
            .where(Evaluation.user_id == user_id)
        )
        or 0
    )


def claim_free_report_phone(db: Session, user_id: uuid.UUID) -> None:
    """Bind the free evaluation to this account's verified mobile number."""
    user = db.get(User, user_id)
    if user is None or not user.phone_e164 or user.phone_verified_at is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verify your Indian mobile number before starting the free evaluation.",
        )
    existing = db.scalar(select(FreeReportPhone).where(FreeReportPhone.phone_e164 == user.phone_e164))
    if existing is not None and existing.user_id not in (None, user_id):
        raise HTTPException(
            status_code=status.HTTP_402_PAYMENT_REQUIRED,
            detail="This mobile number has already used the free evaluation.",
        )
    if existing is None:
        db.add(
            FreeReportPhone(
                phone_e164=user.phone_e164,
                user_id=user_id,
                claimed_at=datetime.now(timezone.utc),
            )
        )
        db.commit()


def release_unused_free_phone_claim(db: Session, user_id: uuid.UUID) -> None:
    """Free the phone claim if the evaluation failed before a report was saved."""
    if _used_report_count(db, user_id) > 0:
        return
    claim = db.scalar(select(FreeReportPhone).where(FreeReportPhone.user_id == user_id))
    if claim is None:
        return
    db.delete(claim)
    db.commit()


def reserve_in_flight_credit(db: Session, user_id: uuid.UUID, price_inr: int) -> None:
    """Atomically verify remaining credit (accounting for in-flight async jobs) and reserve 1 slot."""
    with _CREDIT_LOCK:
        ent = compute_entitlement(db, user_id)
        if ent.phone_verification_required:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Verify your Indian mobile number before starting the free evaluation.",
            )
        if not ent.can_start_evaluation:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=ent.free_blocked_reason
                or f"Your 1 free psychological evaluation has been used. Unlock another evaluation for ₹{price_inr}.",
            )
        if ent.free_remaining > 0:
            claim_free_report_phone(db, user_id)
        _IN_FLIGHT_EVALS[user_id] = _IN_FLIGHT_EVALS.get(user_id, 0) + 1


def release_in_flight_credit(user_id: uuid.UUID, db: Session | None = None) -> None:
    """Release an in-flight evaluation slot after the Report row is committed (or failed)."""
    with _CREDIT_LOCK:
        cur = _IN_FLIGHT_EVALS.get(user_id, 0)
        if cur <= 1:
            _IN_FLIGHT_EVALS.pop(user_id, None)
        else:
            _IN_FLIGHT_EVALS[user_id] = cur - 1
    if db is not None:
        release_unused_free_phone_claim(db, user_id)
    else:
        with SessionLocal() as session:
            release_unused_free_phone_claim(session, user_id)


class EntitlementOut(BaseModel):
    free_used: bool
    free_remaining: int
    paid_credits: int
    total_available: int
    can_start_evaluation: bool
    price_inr: int
    razorpay_key_id: str | None
    razorpay_configured: bool
    phone_verified: bool = False
    phone_verification_required: bool = False
    free_blocked_reason: str | None = None


class PhoneSendRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=20)


class PhoneVerifyRequest(BaseModel):
    phone: str = Field(..., min_length=10, max_length=20)
    code: str = Field(..., min_length=6, max_length=6)


class PhoneSendOut(BaseModel):
    message: str
    sms_sent: bool
    phone_e164: str
    expires_in_seconds: int = 600
    resend_after_seconds: int = 60
    dev_otp: str | None = None


class CreateOrderOut(BaseModel):
    order_id: str
    amount_paise: int
    currency: str
    price_inr: int
    razorpay_key_id: str | None
    is_sandbox: bool
    candidate_name: str
    candidate_email: str


class VerifyPaymentRequest(BaseModel):
    razorpay_order_id: str
    razorpay_payment_id: str | None = None
    razorpay_signature: str | None = None


class AdminGrantCreditsRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)
    credits: int = Field(default=1, ge=1, le=100)


class AdminGrantCreditsOut(BaseModel):
    email: str
    granted: int
    entitlement: EntitlementOut


class AdminUserSummaryOut(BaseModel):
    user_id: uuid.UUID
    email: str
    full_name: str
    created_at: datetime
    used_evals: int
    free_remaining: int
    paid_credits: int
    total_available: int


def compute_entitlement(db: Session, user_id: uuid.UUID) -> EntitlementOut:
    """Compute remaining free (1) + paid psychological evaluation credits for a user."""
    settings = get_settings()

    used_evals = _used_report_count(db, user_id)
    paid_credits_total = int(
        db.scalar(
            select(func.coalesce(func.sum(PaymentOrder.credits_granted), 0)).where(
                PaymentOrder.user_id == user_id,
                PaymentOrder.status == "paid",
            )
        )
        or 0
    )

    in_flight = _IN_FLIGHT_EVALS.get(user_id, 0)
    effective_used = used_evals + in_flight
    free_remaining = max(0, 1 - effective_used)
    paid_used = max(0, effective_used - 1)
    paid_remaining = max(0, paid_credits_total - paid_used)

    user = db.get(User, user_id)
    phone_verified = bool(user and user.phone_e164 and user.phone_verified_at)
    free_blocked_reason = None
    if free_remaining > 0 and user and user.phone_e164:
        claim = db.scalar(select(FreeReportPhone).where(FreeReportPhone.phone_e164 == user.phone_e164))
        if claim is not None and claim.user_id not in (None, user_id):
            free_remaining = 0
            free_blocked_reason = "This mobile number has already used the free evaluation."
        elif claim is not None and claim.user_id is None and _used_report_count(db, user_id) == 0:
            free_remaining = 0
            free_blocked_reason = "This mobile number has already used the free evaluation."

    phone_verification_required = free_remaining > 0 and not phone_verified
    total_available = free_remaining + paid_remaining
    can_start = paid_remaining > 0 or (free_remaining > 0 and phone_verified)

    razorpay_configured = bool(settings.razorpay_key_id and settings.razorpay_key_secret)

    return EntitlementOut(
        free_used=free_remaining == 0,
        free_remaining=free_remaining,
        paid_credits=paid_remaining,
        total_available=total_available,
        can_start_evaluation=can_start,
        price_inr=settings.evaluation_price_inr,
        razorpay_key_id=settings.razorpay_key_id if razorpay_configured else None,
        razorpay_configured=razorpay_configured,
        phone_verified=phone_verified,
        phone_verification_required=phone_verification_required,
        free_blocked_reason=free_blocked_reason,
    )


@router.get("/entitlement", response_model=EntitlementOut)
def get_billing_entitlement(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EntitlementOut:
    """Return remaining free and paid psychological evaluation credits."""
    return compute_entitlement(db, current_user.id)


@router.post("/phone/send", response_model=PhoneSendOut)
def send_free_report_otp(
    payload: PhoneSendRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PhoneSendOut:
    """Send one SMS OTP when the candidate is claiming the free evaluation."""
    entitlement = compute_entitlement(db, current_user.id)
    if entitlement.free_remaining <= 0 and not entitlement.phone_verification_required:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Phone verification is only needed to claim the free evaluation.",
        )
    try:
        phone = normalize_indian_mobile(payload.phone)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    taken = db.scalar(select(User).where(User.phone_e164 == phone, User.id != current_user.id))
    if taken is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This mobile number is already linked to another Reflect account.",
        )

    now = datetime.now(timezone.utc)
    challenge = db.scalar(select(PhoneOtpChallenge).where(PhoneOtpChallenge.phone_e164 == phone))
    if challenge is not None:
        last_sent = _as_utc(challenge.last_sent_at) or now
        expires_at = _as_utc(challenge.expires_at) or now
        window_started = _as_utc(challenge.window_started_at) or now
        if challenge.user_id == current_user.id and expires_at > now:
            return PhoneSendOut(
                message="The code already sent is still valid for 10 minutes.",
                sms_sent=True,
                phone_e164=phone,
            )
        if (now - last_sent).total_seconds() < 60:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Wait 60 seconds before requesting another code.",
            )
        if now - window_started >= timedelta(hours=1):
            challenge.send_count = 0
            challenge.window_started_at = now
        if challenge.send_count >= 3:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="This number can receive only 3 codes per hour.",
            )

    code = str(secrets.randbelow(900000) + 100000)
    sms_sent = send_phone_otp(phone, code)
    settings = get_settings()
    if not sms_sent and settings.environment == "production":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="SMS verification is not available right now. Try again later.",
        )

    if challenge is None:
        challenge = PhoneOtpChallenge(
            phone_e164=phone,
            user_id=current_user.id,
            code_hash=hash_one_time_code(code),
            expires_at=now + timedelta(minutes=10),
            last_sent_at=now,
            window_started_at=now,
            send_count=1,
            attempts=0,
        )
        db.add(challenge)
    else:
        challenge.user_id = current_user.id
        challenge.code_hash = hash_one_time_code(code)
        challenge.expires_at = now + timedelta(minutes=10)
        challenge.last_sent_at = now
        challenge.send_count = int(challenge.send_count or 0) + 1
        challenge.attempts = 0
    db.commit()

    response = PhoneSendOut(
        message="A 6-digit code was sent to your mobile number.",
        sms_sent=sms_sent,
        phone_e164=phone,
    )
    if not sms_sent and settings.environment == "development":
        response.dev_otp = code
        response.message = "Enter the development OTP to verify this mobile number."
        response.sms_sent = True
    return response


@router.post("/phone/verify", response_model=EntitlementOut)
def verify_free_report_otp(
    payload: PhoneVerifyRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EntitlementOut:
    """Verify the SMS code and remember the mobile number on this account."""
    try:
        phone = normalize_indian_mobile(payload.phone)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    challenge = db.scalar(
        select(PhoneOtpChallenge).where(
            PhoneOtpChallenge.phone_e164 == phone,
            PhoneOtpChallenge.user_id == current_user.id,
        )
    )
    now = datetime.now(timezone.utc)
    expires_at = _as_utc(challenge.expires_at) if challenge else None
    if challenge is None or expires_at is None or now > expires_at:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired OTP.",
        )
    challenge.attempts = int(challenge.attempts or 0) + 1
    if challenge.attempts > 5 or hash_one_time_code(payload.code) != challenge.code_hash:
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or expired OTP.",
        )

    taken = db.scalar(select(User).where(User.phone_e164 == phone, User.id != current_user.id))
    if taken is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This mobile number is already linked to another Reflect account.",
        )

    current_user.phone_e164 = phone
    current_user.phone_verified_at = now
    db.delete(challenge)
    db.commit()
    return compute_entitlement(db, current_user.id)


@router.post("/orders", response_model=CreateOrderOut, status_code=status.HTTP_201_CREATED)
def create_payment_order(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CreateOrderOut:
    """Create a Razorpay order (or dev sandbox order if keys are not configured) for 1 evaluation."""
    settings = get_settings()
    amount_paise = settings.evaluation_price_inr * 100
    if amount_paise < 100:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Minimum order amount is 100 paise.",
        )
    razorpay_configured = bool(settings.razorpay_key_id and settings.razorpay_key_secret)

    if razorpay_configured:
        auth_raw = f"{settings.razorpay_key_id}:{settings.razorpay_key_secret}".encode("utf-8")
        auth_b64 = base64.b64encode(auth_raw).decode("ascii")
        payload = json.dumps(
            {
                "amount": amount_paise,
                "currency": "INR",
                "receipt": f"reflect_{uuid.uuid4().hex[:12]}",
                "notes": {"user_id": str(current_user.id), "purpose": "psych_evaluation"},
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            "https://api.razorpay.com/v1/orders",
            data=payload,
            headers={
                "Authorization": f"Basic {auth_b64}",
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                rzp_order = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Razorpay order creation failed: {detail or exc.reason}",
            ) from exc
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail=f"Unable to reach Razorpay: {exc}",
            ) from exc
        rzp_order_id = str(rzp_order["id"])
        is_sandbox = False
    else:
        if settings.environment == "production":
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Payment gateway is not configured.",
            )
        rzp_order_id = f"order_sandbox_{uuid.uuid4().hex[:14]}"
        is_sandbox = True

    order = PaymentOrder(
        user_id=current_user.id,
        razorpay_order_id=rzp_order_id,
        amount_paise=amount_paise,
        currency="INR",
        credits_granted=1,
        status="created",
        is_sandbox=is_sandbox,
    )
    db.add(order)
    db.commit()

    candidate_name = (
        db.scalar(select(CandidateProfile.full_name).where(CandidateProfile.user_id == current_user.id))
        or current_user.email
    )

    return CreateOrderOut(
        order_id=rzp_order_id,
        amount_paise=amount_paise,
        currency="INR",
        price_inr=settings.evaluation_price_inr,
        razorpay_key_id=settings.razorpay_key_id if razorpay_configured else None,
        is_sandbox=is_sandbox,
        candidate_name=candidate_name,
        candidate_email=current_user.email,
    )


@router.post("/verify", response_model=EntitlementOut)
def verify_payment(
    payload: VerifyPaymentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EntitlementOut:
    """Verify Razorpay signature (or sandbox order) and grant 1 evaluation credit."""
    settings = get_settings()
    order = db.scalar(
        select(PaymentOrder).where(
            PaymentOrder.razorpay_order_id == payload.razorpay_order_id,
            PaymentOrder.user_id == current_user.id,
        )
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment order not found.",
        )
    if order.status == "paid":
        return compute_entitlement(db, current_user.id)

    if order.is_sandbox:
        if settings.environment == "production":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Sandbox orders cannot be verified in production.",
            )
        order.razorpay_payment_id = payload.razorpay_payment_id or f"pay_sandbox_{uuid.uuid4().hex[:12]}"
    else:
        if not settings.razorpay_key_secret or not payload.razorpay_payment_id or not payload.razorpay_signature:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Missing Razorpay payment signature fields.",
            )
        msg = f"{order.razorpay_order_id}|{payload.razorpay_payment_id}".encode("utf-8")
        expected = hmac.new(
            settings.razorpay_key_secret.encode("utf-8"),
            msg,
            hashlib.sha256,
        ).hexdigest()
        if not hmac.compare_digest(expected, payload.razorpay_signature):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid Razorpay payment signature.",
            )
        order.razorpay_payment_id = payload.razorpay_payment_id

    order.status = "paid"
    order.paid_at = datetime.now(timezone.utc)
    db.commit()

    return compute_entitlement(db, current_user.id)


@router.post("/admin/grant-credits", response_model=AdminGrantCreditsOut)
def admin_grant_credits(
    payload: AdminGrantCreditsRequest,
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
    db: Session = Depends(get_db),
) -> AdminGrantCreditsOut:
    """Grant evaluation credits to a candidate account (requires X-Admin-Secret header)."""
    settings = get_settings()
    if not settings.admin_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin credit grants are not configured (set ADMIN_SECRET).",
        )
    if not x_admin_secret or not hmac.compare_digest(x_admin_secret, settings.admin_secret):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid admin secret.",
        )

    target_user = find_user_by_email(db, payload.email)
    if target_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No user found with email {payload.email.strip().lower()}. Ask them to sign up first.",
        )

    grant_order = PaymentOrder(
        user_id=target_user.id,
        razorpay_order_id=f"admin_grant_{uuid.uuid4().hex[:14]}",
        razorpay_payment_id=f"admin_{uuid.uuid4().hex[:12]}",
        amount_paise=0,
        currency="INR",
        credits_granted=payload.credits,
        status="paid",
        is_sandbox=False,
        paid_at=datetime.now(timezone.utc),
    )
    db.add(grant_order)
    db.commit()

    return AdminGrantCreditsOut(
        email=target_user.email,
        granted=payload.credits,
        entitlement=compute_entitlement(db, target_user.id),
    )


@router.get("/admin/users", response_model=list[AdminUserSummaryOut])
def admin_list_users(
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
    db: Session = Depends(get_db),
) -> list[AdminUserSummaryOut]:
    """List all registered users with their evaluation usage and credit balances."""
    settings = get_settings()
    if not settings.admin_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin endpoints are not configured (set ADMIN_SECRET).",
        )
    if not x_admin_secret or not hmac.compare_digest(x_admin_secret, settings.admin_secret):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid admin secret.",
        )

    users = db.scalars(select(User).order_by(User.created_at.desc())).all()
    results: list[AdminUserSummaryOut] = []
    for u in users:
        ent = compute_entitlement(db, u.id)
        used_evals = int(
            db.scalar(
                select(func.count(Report.id))
                .join(Evaluation, Report.evaluation_id == Evaluation.id)
                .where(Evaluation.user_id == u.id)
            )
            or 0
        )
        results.append(
            AdminUserSummaryOut(
                user_id=u.id,
                email=u.email,
                full_name=u.profile.full_name if u.profile else "",
                created_at=u.created_at,
                used_evals=used_evals,
                free_remaining=ent.free_remaining,
                paid_credits=ent.paid_credits,
                total_available=ent.total_available,
            )
        )
    return results
