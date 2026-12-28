"""Platform-wide account suspension (AdminEscalations.html).

Only a super admin can suspend an account, always with a reason. A
suspended member can still sign in, but sees only a notice explaining why
and until when; every other request is refused (deps.get_current_user).
Their posts stay as they are. Lifting the suspension, or reaching its end
date, restores everything at once.
"""

from datetime import datetime, timezone


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def suspended(user: dict) -> bool:
    if not user.get("suspended_at"):
        return False
    until = user.get("suspended_until")
    return until is None or _aware(until) > datetime.now(timezone.utc)


def suspension_out(user: dict) -> dict | None:
    """What the member is told about their own suspension."""
    if not suspended(user):
        return None
    until = user.get("suspended_until")
    return {"reason": user.get("suspended_reason"), "until": _aware(until) if until else None}
