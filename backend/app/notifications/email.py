from email.message import EmailMessage
import logging
import smtplib

from app.core.config import get_settings

logger = logging.getLogger(__name__)


def send_report_ready_email(recipient_email: str, report_id: str) -> bool:
    """Send an email notification when an evaluation report is ready, if SMTP is configured."""
    settings = get_settings()
    if not settings.smtp_host or not settings.smtp_from:
        logger.info(
            "SMTP not configured; skipping email notification to %s for report %s.",
            recipient_email,
            report_id,
        )
        return False

    msg = EmailMessage()
    msg["Subject"] = "Your Reflect SSB Evaluation Report is Ready"
    msg["From"] = settings.smtp_from
    msg["To"] = recipient_email
    if settings.environment == "production" and not settings.frontend_url:
        logger.warning(
            "FRONTEND_URL is not set; skipping report-ready email so it cannot link to localhost.",
        )
        return False

    report_link = (
        f"{settings.frontend_url}/reports/{report_id}"
        if settings.frontend_url
        else f"http://localhost:3000/reports/{report_id}"
    )
    msg.set_content(
        "Hello,\n\n"
        "Your Reflect Psychological Evaluation Report (including your color-coded Answer Booklet "
        "and recurring OLQ breakdown) is now ready.\n\n"
        f"View your report: {report_link}\n\n"
        "— Reflect Team"
    )

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
            server.starttls()
            if settings.smtp_user and settings.smtp_password:
                server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg)
        logger.info("Sent report-ready email to %s for report %s", recipient_email, report_id)
        return True
    except Exception as exc:  # pragma: no cover - external SMTP network dependency
        logger.warning("Failed to send report-ready email to %s: %s", recipient_email, exc)
        return False


def send_password_reset_email(recipient_email: str, code: str) -> bool:
    """Send a 6-digit password reset code, if SMTP is configured."""
    settings = get_settings()
    if not settings.smtp_host or not settings.smtp_from:
        logger.info("SMTP not configured; skipping reset code email to %s.", recipient_email)
        return False

    msg = EmailMessage()
    msg["Subject"] = "Reflect Password Reset Code"
    msg["From"] = settings.smtp_from
    msg["To"] = recipient_email
    msg.set_content(
        "Hello,\n\n"
        f"Your 6-digit Reflect password reset code is: {code}\n\n"
        "This code expires in 15 minutes. If you did not request a password reset, you can ignore this email.\n\n"
        "— Reflect Team"
    )

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
            server.starttls()
            if settings.smtp_user and settings.smtp_password:
                server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg)
        logger.info("Sent password reset email to %s", recipient_email)
        return True
    except Exception as exc:  # pragma: no cover
        logger.warning("Failed to send password reset email to %s: %s", recipient_email, exc)
        return False


def send_feedback_email(
    sender_name: str,
    sender_email: str,
    category: str,
    message: str,
) -> bool:
    """Send user feedback/suggestions to the admin email configured in SMTP_FROM/SMTP_USER."""
    settings = get_settings()
    admin_email = settings.smtp_from or settings.smtp_user
    if not settings.smtp_host or not admin_email:
        logger.info(
            "Feedback from %s (%s) [%s]: %s",
            sender_name,
            sender_email,
            category,
            message,
        )
        return False

    msg = EmailMessage()
    msg["Subject"] = f"Reflect Feedback ({category}) — {sender_name}"
    msg["From"] = settings.smtp_from or admin_email
    msg["To"] = admin_email
    msg["Reply-To"] = sender_email
    msg.set_content(
        f"From: {sender_name} <{sender_email}>\n"
        f"Category: {category}\n\n"
        f"{message}\n"
    )

    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=15) as server:
            server.starttls()
            if settings.smtp_user and settings.smtp_password:
                server.login(settings.smtp_user, settings.smtp_password)
            server.send_message(msg)
        logger.info("Sent feedback email from %s to %s", sender_email, admin_email)
        return True
    except Exception as exc:  # pragma: no cover - external SMTP network dependency
        logger.warning("Failed to send feedback email from %s: %s", sender_email, exc)
        return False
