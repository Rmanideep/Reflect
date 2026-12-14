import base64
from datetime import datetime, timezone
import hashlib
import hmac
import json
import threading
import urllib.error
import urllib.request
import uuid

from fastapi import APIRouter, Depends, Header, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import get_current_user
from app.database.connection import get_db
from app.database.models.billing import PaymentOrder
from app.database.models.evaluation_engine import Evaluation, Report
from app.database.models.identity import CandidateProfile, User

router = APIRouter(prefix="/api/v1/billing", tags=["Billing"])

_CREDIT_LOCK = threading.Lock()
_IN_FLIGHT_EVALS: dict[uuid.UUID, int] = {}


def reserve_in_flight_credit(db: Session, user_id: uuid.UUID, price_inr: int) -> None:
    """Atomically verify remaining credit (accounting for in-flight async jobs) and reserve 1 slot."""
    with _CREDIT_LOCK:
        ent = compute_entitlement(db, user_id)
        if not ent.can_start_evaluation:
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=f"Your 1 free psychological evaluation has been used. Unlock another evaluation for ₹{price_inr}.",
            )
        _IN_FLIGHT_EVALS[user_id] = _IN_FLIGHT_EVALS.get(user_id, 0) + 1


def release_in_flight_credit(user_id: uuid.UUID) -> None:
    """Release an in-flight evaluation slot after the Report row is committed (or failed)."""
    with _CREDIT_LOCK:
        cur = _IN_FLIGHT_EVALS.get(user_id, 0)
        if cur <= 1:
            _IN_FLIGHT_EVALS.pop(user_id, None)
        else:
            _IN_FLIGHT_EVALS[user_id] = cur - 1


class EntitlementOut(BaseModel):
    free_used: bool
    free_remaining: int
    paid_credits: int
    total_available: int
    can_start_evaluation: bool
    price_inr: int
    razorpay_key_id: str | None
    razorpay_configured: bool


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

    used_evals = int(
        db.scalar(
            select(func.count(Report.id))
            .join(Evaluation, Report.evaluation_id == Evaluation.id)
            .where(Evaluation.user_id == user_id)
        )
        or 0
    )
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
    total_available = free_remaining + paid_remaining

    razorpay_configured = bool(settings.razorpay_key_id and settings.razorpay_key_secret)

    return EntitlementOut(
        free_used=free_remaining == 0,
        free_remaining=free_remaining,
        paid_credits=paid_remaining,
        total_available=total_available,
        can_start_evaluation=total_available > 0,
        price_inr=settings.evaluation_price_inr,
        razorpay_key_id=settings.razorpay_key_id if razorpay_configured else None,
        razorpay_configured=razorpay_configured,
    )


@router.get("/entitlement", response_model=EntitlementOut)
def get_billing_entitlement(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EntitlementOut:
    """Return remaining free and paid psychological evaluation credits."""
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

    normalized_email = payload.email.strip().lower()
    target_user = db.scalar(select(User).where(User.email == normalized_email))
    if target_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No user found with email {normalized_email}. Ask them to sign up first.",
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
