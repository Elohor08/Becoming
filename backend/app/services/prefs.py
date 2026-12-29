"""Notification choices (Settings → Reminders and notifications,
screens/11-engagement-for-members/NotificationPrefs).

Per kind of message: in-app on/off, email on/off, push on/off (only reaches
devices the member turned push on for; services/push.py) and, for a few, when.
"messages" is push only: messages have their own inbox and unread count.
General: quiet hours (no email in that window; it waits, and no push), pause
everything (no reminders, emails or push until a date), one daily email summary, and
"unsubscribe from all non-essential email". Security and account emails
(verification, password reset) never go through here.
"""

from datetime import date, datetime, time, timedelta

from app.services.days import today_in, zone

NOTIFICATION_KEYS = [
    "reminders",  # Daily habits
    "deadlines",  # Upcoming goals and milestone deadlines
    "milestones",  # Journey activities: "your next stop is ready"
    "weekly_summary",  # Weekly reflection
    "monthly_review",  # Monthly growth review
    "circles",  # Growth Circle discussions
    "accountability",  # Accountability check-ins
    "challenges",  # Challenge check-in prompts
    "events",  # Circle events you registered for: the day before and an hour before
    "plan",  # Year plan: the monthly check-in and the end of a quarter
    "comments",  # Replies to you
    "encouragements",  # Encouragements from people
    "followers",  # New followers
    "becoming",  # Encouragement from Becoming (engagement.py): at most 2 a week
    "messages",  # New direct messages and message requests (push only)
]

# Only reach people by push; in-app and email stay off.
PUSH_ONLY = {"messages"}

# When it comes, for the few that offer a choice. First is the default.
WHEN = {
    "reminders": ["both", "morning", "evening"],
    "deadlines": ["3_and_1", "1"],
    "weekly_summary": ["sun_18", "sun_20", "mon_08"],
}

EMAIL_ON = {"deadlines", "weekly_summary", "monthly_review", "becoming"}
DEFAULT_NOTIFICATIONS = {
    key: {"in_app": key not in PUSH_ONLY, "email": key in EMAIL_ON, "push": True, "when": WHEN[key][0] if key in WHEN else None}
    for key in NOTIFICATION_KEYS
}
DEFAULT_GENERAL = {
    "quiet_on": True,
    "quiet_start": "22:00",
    "quiet_end": "07:00",
    "paused_until": None,  # "YYYY-MM-DD" (paused up to and including that day), "always", or None
    "bundle": False,
    "email_off": False,
}


def merge(saved: dict | None) -> tuple[dict, dict]:
    """(notifications, general) with defaults filled in."""
    saved = saved or {}
    notifications = {}
    for key in NOTIFICATION_KEYS:
        mine = {**DEFAULT_NOTIFICATIONS[key], **((saved.get("notifications") or {}).get(key) or {})}
        if key in WHEN and mine.get("when") not in WHEN[key]:
            mine["when"] = WHEN[key][0]
        if key in PUSH_ONLY:
            mine.update(in_app=False, email=False)
        notifications[key] = mine
    general = {**DEFAULT_GENERAL, **(saved.get("general") or {})}
    return notifications, general


async def load(db, user_id) -> tuple[dict, dict]:
    return merge(await db.user_settings.find_one({"user_id": user_id}))


def is_paused(general: dict, today: date) -> bool:
    until = general.get("paused_until")
    if not until:
        return False
    return until == "always" or until >= today.isoformat()


def _hm(value: str, fallback: str) -> time:
    try:
        hours, minutes = (int(part) for part in (value or fallback).split(":"))
        return time(hours, minutes)
    except (ValueError, TypeError):
        hours, minutes = (int(part) for part in fallback.split(":"))
        return time(hours, minutes)


def quiet_until(general: dict, tz_name: str | None, now: datetime) -> datetime | None:
    """If `now` is inside the member's quiet hours, when they end (UTC-aware);
    otherwise None."""
    if not general.get("quiet_on"):
        return None
    local = now.astimezone(zone(tz_name))
    start, end = _hm(general.get("quiet_start"), "22:00"), _hm(general.get("quiet_end"), "07:00")
    clock = local.time()
    inside = (start <= clock or clock < end) if start > end else (start <= clock < end)
    if not inside or start == end:
        return None
    ends = local.replace(hour=end.hour, minute=end.minute, second=0, microsecond=0)
    if ends <= local:
        ends += timedelta(days=1)
    return ends


def local_today(user: dict, now: datetime) -> date:
    return today_in(user.get("timezone"), now)
