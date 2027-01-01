from fastapi import HTTPException, status

from app.database.models.identity import User


def require_verified_email(user: User) -> None:
    """Block free AI and evaluations until the account email is confirmed."""
    if not user.email_verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verify your email before using this feature.",
        )
