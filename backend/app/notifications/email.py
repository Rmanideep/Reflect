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
    msg.set_content(
        "Hello,\n\n"
        "Your Reflect Psychological Evaluation Report (including your color-coded Answer Booklet "
        "and recurring OLQ breakdown) is now ready.\n\n"
        f"View your report: http://localhost:3000/reports/{report_id}\n\n"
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
