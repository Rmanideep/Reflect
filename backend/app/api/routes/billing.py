import base64
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import threading
import urllib.error
import urllib.request
import uuid

import logging

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, joinedload
from starlette.concurrency import run_in_threadpool

from app.core.config import get_settings
from app.core.security import get_current_user
from app.database.connection import SessionLocal, get_db
from app.database.models.billing import PaymentOrder
from app.database.models.evaluation_engine import AiTraceEvent, Evaluation, Report
from app.database.models.identity import CandidateProfile, User
from app.evaluation_engine.schemas import RunMetadata
from app.database.models.practice import EvaluationRequest, EvaluationRun, ProPass

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1/billing", tags=["Billing"])

# Serialises reservations within one process; the user row lock covers other processes.
_CREDIT_LOCK = threading.Lock()
# A pending request older than this is treated as abandoned and stops holding an allowance.
IN_FLIGHT_STALE_AFTER = timedelta(hours=2)
# Per-test Report rows written by one pre-EvaluationRun battery land within this window.
_LEGACY_RUN_GAP = timedelta(minutes=2)
# Unpaid orders are checked against Razorpay for this long after they are created.
_RECONCILE_WINDOW = timedelta(hours=24)
_RECONCILE_MAX_ORDERS = 5
# Ask Razorpay about the same unpaid order at most this often (per process).
_RECONCILE_EVERY = timedelta(seconds=30)
_LAST_RECONCILED: dict[str, datetime] = {}


@dataclass(frozen=True)
class CreditReservation:
    """Which allowance pays for one in-flight full evaluation."""

    user_id: uuid.UUID
    funded_by: str
    pro_pass_id: uuid.UUID | None = None
    request_id: uuid.UUID | None = None


def _aware(value: datetime | None) -> datetime | None:
    """SQLite drops tzinfo; treat stored naive timestamps as UTC."""
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def active_pro_pass(db: Session, user_id: uuid.UUID, now: datetime | None = None) -> ProPass | None:
    """The paid Pro pass covering `now`, if any."""
    now = now or datetime.now(timezone.utc)
    for pro_pass in db.scalars(
        select(ProPass).where(ProPass.user_id == user_id, ProPass.status == "paid")
    ).all():
        starts, ends = _aware(pro_pass.starts_at), _aware(pro_pass.ends_at)
        if starts and ends and starts <= now < ends:
            return pro_pass
    return None


def pro_expires_at(db: Session, user_id: uuid.UUID, now: datetime | None = None) -> datetime | None:
    """End of the user's Pro access including renewals queued after the current pass."""
    now = now or datetime.now(timezone.utc)
    ends = [
        _aware(p.ends_at)
        for p in db.scalars(
            select(ProPass).where(ProPass.user_id == user_id, ProPass.status == "paid")
        ).all()
        if p.ends_at is not None
    ]
    future = [e for e in ends if e and e > now]
    return max(future) if future else None


def is_pro_active(db: Session, user_id: uuid.UUID) -> bool:
    return active_pro_pass(db, user_id) is not None


def _legacy_run_count(db: Session, user_id: uuid.UUID) -> int:
    """Full evaluations finished before runs were recorded, one per burst of Report rows."""
    return len(_legacy_run_starts(db, user_id))


def _legacy_run_starts(db: Session, user_id: uuid.UUID) -> list[datetime]:
    """Start time of each full evaluation finished before runs were recorded."""
    tracked: set[str] = set()
    for report_ids in db.scalars(
        select(EvaluationRun.report_ids).where(EvaluationRun.user_id == user_id)
    ).all():
        tracked.update(str(r) for r in (report_ids or []))
    stamps = sorted(
        _aware(created_at)
        for report_id, created_at in db.execute(
            select(Report.id, Report.created_at)
            .join(Evaluation, Report.evaluation_id == Evaluation.id)
            .where(Evaluation.user_id == user_id)
        ).all()
        if str(report_id) not in tracked
    )
    starts: list[datetime] = []
    previous: datetime | None = None
    for stamp in stamps:
        if previous is None or stamp - previous > _LEGACY_RUN_GAP:
            starts.append(stamp)
        previous = stamp
    return starts


def _choose_funding(ent: "EntitlementOut") -> str | None:
    if ent.pro_full_evaluations_remaining > 0:
        return "pro"
    if ent.pro_unlimited:
        # Never spend a free or paid credit while unlimited Pro is only paused.
        return None
    if ent.free_remaining > 0:
        return "free"
    if ent.paid_credits > 0:
        return "paid"
    return None


def _in_flight_sources(db: Session, user_id: uuid.UUID) -> list[str]:
    """Allowances held by this user's evaluations that are still running."""
    fresh_after = datetime.now(timezone.utc) - IN_FLIGHT_STALE_AFTER
    return [
        source
        for source, updated_at in db.execute(
            select(EvaluationRequest.funded_by, EvaluationRequest.updated_at).where(
                EvaluationRequest.user_id == user_id,
                EvaluationRequest.status == "pending",
                EvaluationRequest.funded_by.is_not(None),
            )
        ).all()
        if (_aware(updated_at) or fresh_after) > fresh_after
    ]


def _pro_offer(ent: "EntitlementOut") -> str:
    if ent.pro_active:
        return ""
    included = ent.pro_full_evaluations_per_pass
    what = "unlimited full evaluations" if included <= 0 else f"{included} full evaluations a month"
    return f", or get Pro for {what}"


def reserve_in_flight_credit(
    db: Session, user_id: uuid.UUID, price_inr: int, request_id: uuid.UUID
) -> CreditReservation:
    """Atomically pick the allowance that pays for one full evaluation and hold it on its request."""
    with _CREDIT_LOCK:
        db.scalar(select(User.id).where(User.id == user_id).with_for_update())
        ent = compute_entitlement(db, user_id)
        funded_by = _choose_funding(ent)
        if funded_by is None:
            db.rollback()
            if ent.pro_block_reason:
                raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=ent.pro_block_reason)
            raise HTTPException(
                status_code=status.HTTP_402_PAYMENT_REQUIRED,
                detail=(
                    "You have no full evaluations left. Buy one for "
                    f"₹{price_inr}{_pro_offer(ent)}."
                ),
            )
        pro_pass = active_pro_pass(db, user_id) if funded_by == "pro" else None
        db.execute(
            update(EvaluationRequest)
            .where(EvaluationRequest.id == request_id)
            .values(funded_by=funded_by, updated_at=datetime.now(timezone.utc))
        )
        db.commit()
        return CreditReservation(
            user_id=user_id,
            funded_by=funded_by,
            pro_pass_id=pro_pass.id if pro_pass else None,
            request_id=request_id,
        )


def release_in_flight_credit(db: Session, reservation: CreditReservation) -> None:
    """Stop holding the allowance once its run is recorded (or the evaluation failed)."""
    if reservation.request_id is None:
        return
    try:
        db.rollback()
        db.execute(
            update(EvaluationRequest)
            .where(EvaluationRequest.id == reservation.request_id)
            .values(funded_by=None)
        )
        db.commit()
    except Exception:  # pragma: no cover - a stuck hold expires after IN_FLIGHT_STALE_AFTER
        logger.exception("Could not release evaluation hold %s", reservation.request_id)
        db.rollback()


def record_evaluation_run(
    db: Session,
    reservation: CreditReservation,
    report_ids: list[uuid.UUID],
    usage: RunMetadata | None = None,
) -> None:
    """Charge one full evaluation to the reserved allowance."""
    usage_detail = usage.model_dump(mode="json") if usage is not None else None
    db.add(
        EvaluationRun(
            user_id=reservation.user_id,
            funded_by=reservation.funded_by,
            pro_pass_id=reservation.pro_pass_id,
            report_ids=[str(r) for r in report_ids],
            use_ai=bool(usage.use_ai) if usage else False,
            total_input_tokens=int(usage.total_input_tokens) if usage else 0,
            total_output_tokens=int(usage.total_output_tokens) if usage else 0,
            llm_call_count=int(usage.llm_call_count) if usage else 0,
            primary_model=usage.model if usage else None,
            estimated_cost_usd_micros=int(usage.estimated_cost_usd_micros) if usage else 0,
            usage_detail=usage_detail,
        )
    )
    if reservation.request_id is not None:
        # The run now counts as spent, so drop the hold in the same commit.
        db.execute(
            update(EvaluationRequest)
            .where(EvaluationRequest.id == reservation.request_id)
            .values(funded_by=None)
        )
    db.commit()


class EntitlementOut(BaseModel):
    free_used: bool
    free_remaining: int
    paid_credits: int
    total_available: int
    can_start_evaluation: bool
    price_inr: int
    pro_extra_price_inr: int = 49
    razorpay_key_id: str | None
    razorpay_configured: bool
    pro_active: bool = False
    pro_expires_at: datetime | None = None
    pro_price_inr: int = 299
    pro_pass_days: int = 30
    pro_full_evaluations_per_pass: int = 0
    pro_full_evaluations_remaining: int = 0
    pro_unlimited: bool = False
    # Why an unlimited Pro user can't start right now (one running, or fair-use cap).
    pro_block_reason: str | None = None


class CreateOrderOut(BaseModel):
    order_id: str
    amount_paise: int
    currency: str
    price_inr: int
    pro_extra_price_inr: int = 49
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
    pro_expires_at: datetime | None = None


class AdminUserUsageOut(BaseModel):
    """Per-account inference usage aggregates for margin analysis."""

    user_id: uuid.UUID
    email: str
    evaluation_runs: int
    total_input_tokens: int
    total_output_tokens: int
    total_estimated_cost_usd: float
    avg_estimated_cost_usd: float
    max_estimated_cost_usd: float
    max_input_tokens: int
    max_output_tokens: int


class AdminEvaluationUsageRunOut(BaseModel):
    """One stored full evaluation run with token and cost telemetry."""

    run_id: uuid.UUID
    user_id: uuid.UUID
    email: str
    funded_by: str
    report_ids: list[str]
    use_ai: bool
    total_input_tokens: int
    total_output_tokens: int
    llm_call_count: int
    primary_model: str | None
    estimated_cost_usd: float
    created_at: datetime
    usage_detail: dict | None = None


class AdminGrantProRequest(BaseModel):
    email: str = Field(..., min_length=5, max_length=320)


class AdminAiTraceOut(BaseModel):
    """One compact AI/OCR trace row for admin debugging."""

    id: uuid.UUID
    user_id: uuid.UUID | None = None
    email: str = ""
    stage: str
    status: str
    provider: str | None = None
    model: str | None = None
    prompt_version: str | None = None
    input_tokens: int | None = None
    output_tokens: int | None = None
    latency_ms: int | None = None
    retry_count: int = 0
    detail: dict | None = None
    created_at: datetime


def compute_entitlement(db: Session, user_id: uuid.UUID) -> EntitlementOut:
    """Remaining full evaluations: Pro pass allowance, then the 1 free, then paid credits."""
    settings = get_settings()

    runs = db.scalars(select(EvaluationRun).where(EvaluationRun.user_id == user_id)).all()
    in_flight = _in_flight_sources(db, user_id)

    pro_pass = active_pro_pass(db, user_id)
    pro_remaining = 0
    # Each pass keeps what it was sold with: 0 included means it was bought as unlimited.
    pro_unlimited = pro_pass is not None and pro_pass.full_evaluations_included <= 0
    pro_block_reason: str | None = None
    if pro_unlimited:
        since = datetime.now(timezone.utc) - timedelta(hours=24)
        pro_running = in_flight.count("pro")
        pro_last_day = pro_running + sum(
            1 for r in runs if r.funded_by == "pro" and (_aware(r.created_at) or since) > since
        )
        daily_limit = settings.pro_daily_evaluation_limit
        if pro_running:
            pro_block_reason = (
                "Your current full evaluation is still running. Start the next one when its report is ready."
            )
        elif daily_limit > 0 and pro_last_day >= daily_limit:
            pro_block_reason = (
                f"You have run {daily_limit} full evaluations in the last 24 hours, the fair-use limit "
                "for Pro. Please try again later."
            )
        pro_remaining = 0 if pro_block_reason else 1
    elif pro_pass is not None:
        pro_used = sum(1 for r in runs if r.funded_by == "pro" and r.pro_pass_id == pro_pass.id)
        pro_used += in_flight.count("pro")
        pro_remaining = max(0, pro_pass.full_evaluations_included - pro_used)

    reset_at = settings.free_eval_reset_at
    non_pro_starts = _legacy_run_starts(db, user_id) + [
        _aware(r.created_at) for r in runs if r.funded_by != "pro"
    ]
    used_before_reset = sum(
        1 for stamp in non_pro_starts if reset_at is not None and stamp is not None and stamp < reset_at
    )
    used_since_reset = (
        len(non_pro_starts)
        - used_before_reset
        + sum(1 for source in in_flight if source != "pro")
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

    # Before the reset the first evaluation was the free one; paid credits spent then stay spent.
    free_remaining = max(0, 1 - used_since_reset)
    paid_used = max(0, used_before_reset - 1) + max(0, used_since_reset - 1)
    paid_remaining = max(0, paid_credits_total - paid_used)
    total_available = pro_remaining + free_remaining + paid_remaining
    can_start = pro_remaining > 0 if pro_unlimited else total_available > 0

    razorpay_configured = bool(settings.razorpay_key_id and settings.razorpay_key_secret)

    effective_price_inr = (
        settings.pro_extra_evaluation_price_inr
        if pro_pass is not None
        else settings.evaluation_price_inr
    )

    return EntitlementOut(
        free_used=free_remaining == 0,
        free_remaining=free_remaining,
        paid_credits=paid_remaining,
        total_available=total_available,
        can_start_evaluation=can_start,
        price_inr=effective_price_inr,
        pro_extra_price_inr=settings.pro_extra_evaluation_price_inr,
        razorpay_key_id=settings.razorpay_key_id if razorpay_configured else None,
        razorpay_configured=razorpay_configured,
        pro_active=pro_pass is not None,
        pro_expires_at=pro_expires_at(db, user_id),
        pro_price_inr=settings.pro_price_inr,
        pro_pass_days=settings.pro_pass_days,
        pro_full_evaluations_per_pass=settings.pro_full_evaluations_per_pass,
        pro_full_evaluations_remaining=pro_remaining,
        pro_unlimited=pro_unlimited,
        pro_block_reason=pro_block_reason,
    )


def _reconcile_unpaid_orders_bg(user_id: uuid.UUID) -> None:
    try:
        with SessionLocal() as bg_db:
            reconcile_unpaid_orders(bg_db, user_id)
    except Exception as exc:  # pragma: no cover - background safety net
        logger.warning("Background Razorpay reconcile failed for %s: %s", user_id, exc)


@router.get("/entitlement", response_model=EntitlementOut)
def get_billing_entitlement(
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EntitlementOut:
    """Return remaining free and paid psychological evaluation credits."""
    background_tasks.add_task(_reconcile_unpaid_orders_bg, current_user.id)
    return compute_entitlement(db, current_user.id)


def _create_razorpay_order(amount_paise: int, user_id: uuid.UUID, purpose: str) -> tuple[str, bool]:
    """Create a Razorpay order, or a dev sandbox order when keys are not configured.

    Returns (order_id, is_sandbox).
    """
    settings = get_settings()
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
                "notes": {"user_id": str(user_id), "purpose": purpose},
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
        return str(rzp_order["id"]), False
    if settings.environment == "production":
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payment gateway is not configured.",
        )
    return f"order_sandbox_{uuid.uuid4().hex[:14]}", True


def _check_payment(
    order_id: str,
    is_sandbox: bool,
    payload: "VerifyPaymentRequest",
) -> str:
    """Validate a Razorpay checkout result (or sandbox confirmation) and return the payment id."""
    settings = get_settings()
    if is_sandbox:
        if settings.environment == "production":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Sandbox orders cannot be verified in production.",
            )
        return payload.razorpay_payment_id or f"pay_sandbox_{uuid.uuid4().hex[:12]}"
    if not settings.razorpay_key_secret or not payload.razorpay_payment_id or not payload.razorpay_signature:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Missing Razorpay payment signature fields.",
        )
    msg = f"{order_id}|{payload.razorpay_payment_id}".encode("utf-8")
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
    return payload.razorpay_payment_id


def _candidate_name(db: Session, user: User) -> str:
    return (
        db.scalar(select(CandidateProfile.full_name).where(CandidateProfile.user_id == user.id))
        or user.email
    )


@router.post("/orders", response_model=CreateOrderOut, status_code=status.HTTP_201_CREATED)
def create_payment_order(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CreateOrderOut:
    """Create a Razorpay order for 1 evaluation (₹49 extra for active Pro users, standard price otherwise)."""
    settings = get_settings()
    pro_active = is_pro_active(db, current_user.id)
    unit_price_inr = (
        settings.pro_extra_evaluation_price_inr
        if pro_active
        else settings.evaluation_price_inr
    )
    amount_paise = unit_price_inr * 100
    razorpay_configured = bool(settings.razorpay_key_id and settings.razorpay_key_secret)
    purpose = "pro_extra_evaluation" if pro_active else "psych_evaluation"
    rzp_order_id, is_sandbox = _create_razorpay_order(amount_paise, current_user.id, purpose)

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

    return CreateOrderOut(
        order_id=rzp_order_id,
        amount_paise=amount_paise,
        currency="INR",
        price_inr=unit_price_inr,
        razorpay_key_id=settings.razorpay_key_id if razorpay_configured else None,
        is_sandbox=is_sandbox,
        candidate_name=_candidate_name(db, current_user),
        candidate_email=current_user.email,
    )


@router.post("/verify", response_model=EntitlementOut)
def verify_payment(
    payload: VerifyPaymentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EntitlementOut:
    """Verify Razorpay signature (or sandbox order) and grant 1 evaluation credit."""
    order = db.scalar(
        select(PaymentOrder)
        .where(
            PaymentOrder.razorpay_order_id == payload.razorpay_order_id,
            PaymentOrder.user_id == current_user.id,
        )
        .with_for_update()
    )
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Payment order not found.",
        )
    if order.status == "paid":
        return compute_entitlement(db, current_user.id)

    order.razorpay_payment_id = _check_payment(order.razorpay_order_id, order.is_sandbox, payload)
    order.status = "paid"
    order.paid_at = datetime.now(timezone.utc)
    db.commit()

    return compute_entitlement(db, current_user.id)


def _activate_pro_pass(db: Session, pro_pass: ProPass, now: datetime | None = None) -> None:
    """Mark a pass paid; it starts now, or when the user's current Pro access ends."""
    settings = get_settings()
    now = now or datetime.now(timezone.utc)
    starts = pro_expires_at(db, pro_pass.user_id, now) or now
    pro_pass.status = "paid"
    pro_pass.paid_at = now
    pro_pass.starts_at = starts
    pro_pass.ends_at = starts + timedelta(days=settings.pro_pass_days)
    pro_pass.full_evaluations_included = settings.pro_full_evaluations_per_pass


@router.post("/pro/orders", response_model=CreateOrderOut, status_code=status.HTTP_201_CREATED)
def create_pro_order(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CreateOrderOut:
    """Create a Razorpay order for one 30-day Pro pass."""
    settings = get_settings()
    amount_paise = settings.pro_price_inr * 100
    razorpay_configured = bool(settings.razorpay_key_id and settings.razorpay_key_secret)
    rzp_order_id, is_sandbox = _create_razorpay_order(amount_paise, current_user.id, "pro_pass")
    db.add(
        ProPass(
            user_id=current_user.id,
            razorpay_order_id=rzp_order_id,
            amount_paise=amount_paise,
            status="created",
            is_sandbox=is_sandbox,
        )
    )
    db.commit()
    return CreateOrderOut(
        order_id=rzp_order_id,
        amount_paise=amount_paise,
        currency="INR",
        price_inr=settings.pro_price_inr,
        razorpay_key_id=settings.razorpay_key_id if razorpay_configured else None,
        is_sandbox=is_sandbox,
        candidate_name=_candidate_name(db, current_user),
        candidate_email=current_user.email,
    )


@router.post("/pro/verify", response_model=EntitlementOut)
def verify_pro_payment(
    payload: VerifyPaymentRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EntitlementOut:
    """Verify a Pro pass payment and activate (or queue) the 30-day pass."""
    pro_pass = db.scalar(
        select(ProPass)
        .where(
            ProPass.razorpay_order_id == payload.razorpay_order_id,
            ProPass.user_id == current_user.id,
        )
        .with_for_update()
    )
    if pro_pass is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pro order not found.")
    if pro_pass.status != "paid":
        pro_pass.razorpay_payment_id = _check_payment(pro_pass.razorpay_order_id, pro_pass.is_sandbox, payload)
        _activate_pro_pass(db, pro_pass)
        db.commit()
    return compute_entitlement(db, current_user.id)


def mark_order_paid(db: Session, razorpay_order_id: str, payment_id: str) -> bool:
    """Grant what a captured Razorpay order bought, once. Returns True if it was newly granted."""
    order = db.scalar(
        select(PaymentOrder)
        .where(PaymentOrder.razorpay_order_id == razorpay_order_id, PaymentOrder.is_sandbox.is_(False))
        .with_for_update()
    )
    if order is not None:
        if order.status == "paid":
            db.rollback()
            return False
        order.razorpay_payment_id = payment_id
        order.status = "paid"
        order.paid_at = datetime.now(timezone.utc)
        db.commit()
        return True
    pro_pass = db.scalar(
        select(ProPass)
        .where(ProPass.razorpay_order_id == razorpay_order_id, ProPass.is_sandbox.is_(False))
        .with_for_update()
    )
    if pro_pass is None or pro_pass.status == "paid":
        db.rollback()
        return False
    pro_pass.razorpay_payment_id = payment_id
    _activate_pro_pass(db, pro_pass)
    db.commit()
    return True


def _fetch_captured_payment_id(razorpay_order_id: str) -> str | None:
    """Ask Razorpay whether an order has a captured payment."""
    settings = get_settings()
    auth_raw = f"{settings.razorpay_key_id}:{settings.razorpay_key_secret}".encode("utf-8")
    req = urllib.request.Request(
        f"https://api.razorpay.com/v1/orders/{razorpay_order_id}/payments",
        headers={"Authorization": f"Basic {base64.b64encode(auth_raw).decode('ascii')}"},
    )
    with urllib.request.urlopen(req, timeout=10) as resp:
        items = json.loads(resp.read().decode("utf-8")).get("items") or []
    for payment in items:
        if payment.get("status") == "captured" and payment.get("id"):
            return str(payment["id"])
    return None


def reconcile_unpaid_orders(db: Session, user_id: uuid.UUID) -> int:
    """Grant recent orders that Razorpay captured but our verify call never saw (tab closed, network drop)."""
    settings = get_settings()
    if not (settings.razorpay_key_id and settings.razorpay_key_secret):
        return 0
    now = datetime.now(timezone.utc)
    since = now - _RECONCILE_WINDOW
    order_ids: list[str] = []
    for model in (PaymentOrder, ProPass):
        order_ids += db.scalars(
            select(model.razorpay_order_id)
            .where(
                model.user_id == user_id,
                model.status == "created",
                model.is_sandbox.is_(False),
                model.created_at >= since,
            )
            .order_by(model.created_at.desc())
            .limit(_RECONCILE_MAX_ORDERS)
        ).all()
    if len(_LAST_RECONCILED) > 5000:
        _LAST_RECONCILED.clear()
    granted = 0
    for order_id in order_ids:
        last = _LAST_RECONCILED.get(order_id)
        if last is not None and now - last < _RECONCILE_EVERY:
            continue
        _LAST_RECONCILED[order_id] = now
        try:
            payment_id = _fetch_captured_payment_id(order_id)
        except Exception as exc:  # never block the balance on Razorpay being slow
            logger.warning("Razorpay reconcile failed for %s: %s", order_id, exc)
            continue
        if payment_id and mark_order_paid(db, order_id, payment_id):
            logger.info("Reconciled Razorpay order %s (payment %s)", order_id, payment_id)
            granted += 1
    return granted


@router.post("/razorpay/webhook")
async def razorpay_webhook(
    request: Request,
    x_razorpay_signature: str | None = Header(default=None, alias="X-Razorpay-Signature"),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Razorpay calls this when a payment is captured, so credits land even if the browser never verified."""
    secret = get_settings().razorpay_webhook_secret
    if not secret:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Webhook not configured.")
    body = await request.body()
    if len(body) > 256 * 1024:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Webhook payload too large.")
    expected = hmac.new(secret.encode("utf-8"), body, hashlib.sha256).hexdigest()
    if not x_razorpay_signature or not hmac.compare_digest(expected, x_razorpay_signature):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid webhook signature.")
    try:
        event = json.loads(body.decode("utf-8"))
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid webhook body.") from exc
    if event.get("event") not in {"payment.captured", "order.paid"}:
        return {"status": "ignored"}
    payment = ((event.get("payload") or {}).get("payment") or {}).get("entity") or {}
    order_id, payment_id = payment.get("order_id"), payment.get("id")
    if not order_id or not payment_id:
        return {"status": "ignored"}
    granted = await run_in_threadpool(mark_order_paid, db, str(order_id), str(payment_id))
    return {"status": "granted" if granted else "ok"}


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

    users = db.scalars(
        select(User).options(joinedload(User.profile)).order_by(User.created_at.desc())
    ).all()
    if not users:
        return []

    now = datetime.now(timezone.utc)
    fresh_after = now - IN_FLIGHT_STALE_AFTER
    reset_at = settings.free_eval_reset_at
    daily_limit = settings.pro_daily_evaluation_limit

    paid_by_user: dict[uuid.UUID, int] = dict(
        db.execute(
            select(PaymentOrder.user_id, func.coalesce(func.sum(PaymentOrder.credits_granted), 0))
            .where(PaymentOrder.status == "paid")
            .group_by(PaymentOrder.user_id)
        ).all()
    )

    runs_by_user: dict[uuid.UUID, list[tuple[str, uuid.UUID | None, datetime | None]]] = {}
    tracked_by_user: dict[uuid.UUID, set[str]] = {}
    for uid, funded_by, pro_pass_id, created_at, report_ids in db.execute(
        select(
            EvaluationRun.user_id,
            EvaluationRun.funded_by,
            EvaluationRun.pro_pass_id,
            EvaluationRun.created_at,
            EvaluationRun.report_ids,
        )
    ).all():
        runs_by_user.setdefault(uid, []).append((funded_by, pro_pass_id, _aware(created_at)))
        if report_ids:
            tracked_by_user.setdefault(uid, set()).update(str(r) for r in report_ids)

    legacy_stamps_by_user: dict[uuid.UUID, list[datetime]] = {}
    for uid, rid, created_at in db.execute(
        select(Evaluation.user_id, Report.id, Report.created_at)
        .join(Report, Report.evaluation_id == Evaluation.id)
    ).all():
        if str(rid) not in tracked_by_user.get(uid, set()):
            stamp = _aware(created_at)
            if stamp is not None:
                legacy_stamps_by_user.setdefault(uid, []).append(stamp)

    in_flight_by_user: dict[uuid.UUID, list[str]] = {}
    for uid, funded_by, updated_at in db.execute(
        select(EvaluationRequest.user_id, EvaluationRequest.funded_by, EvaluationRequest.updated_at).where(
            EvaluationRequest.status == "pending",
            EvaluationRequest.funded_by.is_not(None),
        )
    ).all():
        if (_aware(updated_at) or fresh_after) > fresh_after:
            in_flight_by_user.setdefault(uid, []).append(funded_by)

    active_pass_by_user: dict[uuid.UUID, ProPass] = {}
    pro_expiry_by_user: dict[uuid.UUID, datetime] = {}
    for p in db.scalars(select(ProPass).where(ProPass.status == "paid")).all():
        starts, ends = _aware(p.starts_at), _aware(p.ends_at)
        if ends and ends > now:
            prev_exp = pro_expiry_by_user.get(p.user_id)
            if prev_exp is None or ends > prev_exp:
                pro_expiry_by_user[p.user_id] = ends
        if starts and ends and starts <= now < ends and p.user_id not in active_pass_by_user:
            active_pass_by_user[p.user_id] = p

    since_24h = now - timedelta(hours=24)
    results: list[AdminUserSummaryOut] = []
    for u in users:
        uid = u.id
        user_runs = runs_by_user.get(uid, [])
        user_in_flight = in_flight_by_user.get(uid, [])
        legacy_stamps_sorted = sorted(legacy_stamps_by_user.get(uid, []))
        legacy_starts: list[datetime] = []
        prev_stamp: datetime | None = None
        for stamp in legacy_stamps_sorted:
            if prev_stamp is None or stamp - prev_stamp > _LEGACY_RUN_GAP:
                legacy_starts.append(stamp)
            prev_stamp = stamp

        pro_pass = active_pass_by_user.get(uid)
        pro_remaining = 0
        if pro_pass is not None and pro_pass.full_evaluations_included <= 0:
            pro_running = user_in_flight.count("pro")
            pro_last_day = pro_running + sum(
                1 for f, _pid, dt in user_runs if f == "pro" and (dt or since_24h) > since_24h
            )
            blocked = bool(pro_running) or (daily_limit > 0 and pro_last_day >= daily_limit)
            pro_remaining = 0 if blocked else 1
        elif pro_pass is not None:
            pro_used = sum(1 for f, pid, _dt in user_runs if f == "pro" and pid == pro_pass.id)
            pro_used += user_in_flight.count("pro")
            pro_remaining = max(0, pro_pass.full_evaluations_included - pro_used)

        non_pro_starts = legacy_starts + [dt for f, _pid, dt in user_runs if f != "pro"]
        used_before_reset = sum(
            1 for s in non_pro_starts if reset_at is not None and s is not None and s < reset_at
        )
        used_since_reset = (
            len(non_pro_starts)
            - used_before_reset
            + sum(1 for src in user_in_flight if src != "pro")
        )
        free_remaining = max(0, 1 - used_since_reset)
        paid_used = max(0, used_before_reset - 1) + max(0, used_since_reset - 1)
        paid_credits = max(0, int(paid_by_user.get(uid, 0)) - paid_used)
        used_evals = len(legacy_starts) + len(user_runs)

        results.append(
            AdminUserSummaryOut(
                user_id=uid,
                email=u.email,
                full_name=u.profile.full_name if u.profile else "",
                created_at=u.created_at,
                used_evals=used_evals,
                free_remaining=free_remaining,
                paid_credits=paid_credits,
                total_available=pro_remaining + free_remaining + paid_credits,
                pro_expires_at=pro_expiry_by_user.get(uid),
            )
        )
    return results


def _require_admin_secret(x_admin_secret: str | None) -> None:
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


@router.get("/admin/evaluation-usage", response_model=list[AdminUserUsageOut])
def admin_evaluation_usage_by_user(
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
    db: Session = Depends(get_db),
) -> list[AdminUserUsageOut]:
    """Aggregate token/cost telemetry per account (requires X-Admin-Secret)."""
    _require_admin_secret(x_admin_secret)

    rows = db.execute(
        select(
            EvaluationRun.user_id,
            func.count(EvaluationRun.id),
            func.coalesce(func.sum(EvaluationRun.total_input_tokens), 0),
            func.coalesce(func.sum(EvaluationRun.total_output_tokens), 0),
            func.coalesce(func.sum(EvaluationRun.estimated_cost_usd_micros), 0),
            func.coalesce(func.avg(EvaluationRun.estimated_cost_usd_micros), 0),
            func.coalesce(func.max(EvaluationRun.estimated_cost_usd_micros), 0),
            func.coalesce(func.max(EvaluationRun.total_input_tokens), 0),
            func.coalesce(func.max(EvaluationRun.total_output_tokens), 0),
        ).group_by(EvaluationRun.user_id)
    ).all()

    user_ids = [row[0] for row in rows]
    users_by_id: dict[uuid.UUID, User] = {}
    if user_ids:
        for user in db.scalars(select(User).where(User.id.in_(user_ids))).all():
            users_by_id[user.id] = user

    results: list[AdminUserUsageOut] = []
    for (
        user_id,
        run_count,
        sum_in,
        sum_out,
        sum_cost_micros,
        avg_cost_micros,
        max_cost_micros,
        max_in,
        max_out,
    ) in rows:
        user = users_by_id.get(user_id)
        if user is None:
            continue
        total_usd = int(sum_cost_micros) / 1_000_000
        avg_usd = float(avg_cost_micros) / 1_000_000
        max_usd = int(max_cost_micros) / 1_000_000
        results.append(
            AdminUserUsageOut(
                user_id=user_id,
                email=user.email,
                evaluation_runs=int(run_count),
                total_input_tokens=int(sum_in),
                total_output_tokens=int(sum_out),
                total_estimated_cost_usd=round(total_usd, 6),
                avg_estimated_cost_usd=round(avg_usd, 6),
                max_estimated_cost_usd=round(max_usd, 6),
                max_input_tokens=int(max_in),
                max_output_tokens=int(max_out),
            )
        )
    results.sort(key=lambda item: item.total_estimated_cost_usd, reverse=True)
    return results


@router.get("/admin/evaluation-usage/runs", response_model=list[AdminEvaluationUsageRunOut])
def admin_evaluation_usage_runs(
    email: str | None = None,
    limit: int = 100,
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
    db: Session = Depends(get_db),
) -> list[AdminEvaluationUsageRunOut]:
    """List individual evaluation runs with usage (newest first). Optional email filter."""
    _require_admin_secret(x_admin_secret)
    safe_limit = max(1, min(limit, 500))
    stmt = select(EvaluationRun).order_by(EvaluationRun.created_at.desc()).limit(safe_limit)
    if email:
        normalized = email.strip().lower()
        target = db.scalar(select(User).where(User.email == normalized))
        if target is None:
            return []
        stmt = stmt.where(EvaluationRun.user_id == target.id)

    runs = db.scalars(stmt).all()
    user_ids = {run.user_id for run in runs}
    users_by_id = {
        u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids))).all()
    }
    return [
        AdminEvaluationUsageRunOut(
            run_id=run.id,
            user_id=run.user_id,
            email=users_by_id[run.user_id].email if run.user_id in users_by_id else "",
            funded_by=run.funded_by,
            report_ids=list(run.report_ids or []),
            use_ai=run.use_ai,
            total_input_tokens=run.total_input_tokens,
            total_output_tokens=run.total_output_tokens,
            llm_call_count=run.llm_call_count,
            primary_model=run.primary_model,
            estimated_cost_usd=run.estimated_cost_usd_micros / 1_000_000,
            created_at=run.created_at,
            usage_detail=run.usage_detail,
        )
        for run in runs
    ]


@router.get("/admin/ai-traces", response_model=list[AdminAiTraceOut])
def admin_ai_traces(
    email: str | None = None,
    stage: str | None = None,
    limit: int = 100,
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
    db: Session = Depends(get_db),
) -> list[AdminAiTraceOut]:
    """List recent AI/OCR traces. Candidate answer text is never stored here."""
    _require_admin_secret(x_admin_secret)
    safe_limit = max(1, min(limit, 500))
    stmt = select(AiTraceEvent).order_by(AiTraceEvent.created_at.desc()).limit(safe_limit)
    if email:
        normalized = email.strip().lower()
        target = db.scalar(select(User).where(User.email == normalized))
        if target is None:
            return []
        stmt = stmt.where(AiTraceEvent.user_id == target.id)
    if stage:
        stmt = stmt.where(AiTraceEvent.stage == stage.strip().lower())
    rows = db.scalars(stmt).all()
    user_ids = {row.user_id for row in rows if row.user_id is not None}
    users_by_id = {
        u.id: u for u in db.scalars(select(User).where(User.id.in_(user_ids))).all()
    } if user_ids else {}
    return [
        AdminAiTraceOut(
            id=row.id,
            user_id=row.user_id,
            email=users_by_id[row.user_id].email if row.user_id in users_by_id else "",
            stage=row.stage,
            status=row.status,
            provider=row.provider,
            model=row.model,
            prompt_version=row.prompt_version,
            input_tokens=row.input_tokens,
            output_tokens=row.output_tokens,
            latency_ms=row.latency_ms,
            retry_count=row.retry_count,
            detail=row.detail,
            created_at=row.created_at,
        )
        for row in rows
    ]


@router.post("/admin/grant-pro", response_model=AdminGrantCreditsOut)
def admin_grant_pro(
    payload: AdminGrantProRequest,
    x_admin_secret: str | None = Header(default=None, alias="X-Admin-Secret"),
    db: Session = Depends(get_db),
) -> AdminGrantCreditsOut:
    """Give a candidate one 30-day Pro pass (requires X-Admin-Secret header)."""
    settings = get_settings()
    if not settings.admin_secret:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin grants are not configured (set ADMIN_SECRET).",
        )
    if not x_admin_secret or not hmac.compare_digest(x_admin_secret, settings.admin_secret):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invalid admin secret.")

    normalized_email = payload.email.strip().lower()
    target_user = db.scalar(select(User).where(User.email == normalized_email))
    if target_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No user found with email {normalized_email}. Ask them to sign up first.",
        )
    pro_pass = ProPass(
        user_id=target_user.id,
        razorpay_order_id=f"admin_pro_{uuid.uuid4().hex[:14]}",
        razorpay_payment_id=f"admin_{uuid.uuid4().hex[:12]}",
        amount_paise=0,
        is_sandbox=False,
    )
    db.add(pro_pass)
    _activate_pro_pass(db, pro_pass)
    db.commit()
    return AdminGrantCreditsOut(
        email=target_user.email,
        granted=0,
        entitlement=compute_entitlement(db, target_user.id),
    )
