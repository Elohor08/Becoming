"""Platform-wide engagement rules and message limits (Step 25:
AdminAutomations.html, "Engagement state rules" and "Message limits").

Stored as one document in platform_settings (_id "engagement"). Anything not
saved yet uses DEFAULTS, so a new database behaves exactly as before.

Rules decide each member's engagement state (engagement.state):
- new: joined in the last `new_days` days (and set up)
- onboarding_incomplete: hasn't finished setting up after `onboarding_days`
  days (before that they still count as new)
- needs_engagement: no activity for more than `active_days` days
- inactive: no activity for `inactive_days` days or more
- consistent: habits done on at least `consistent_days` of the last 28 days
- returning: came back after `returning_away` days or more away, for
  `returning_for` days

"Activity" is the last time the member used Becoming (deps.py notes it at
most once an hour). Only that time is kept, never what they did.

Limits apply to every message from Becoming (automations and campaigns):
- `per_week`: at most this many a member in 7 days
- quiet hours: automations wait outside `quiet_start`–`quiet_end` in each
  member's own time zone (members' own quiet hours still apply to email)
- `stop_after`: after this many messages in a row with no visit, automations
  stop writing to that member until they come back
Members' own notification settings always win; that can't be turned off.
"""

from datetime import time

DEFAULT_RULES = {
    "new_days": 7,
    "onboarding_days": 3,
    "active_days": 7,
    "inactive_days": 14,
    "consistent_days": 21,
    "returning_away": 7,
    "returning_for": 7,
}
RULE_LIMITS = {
    "new_days": (1, 30),
    "onboarding_days": (0, 30),
    "active_days": (1, 30),
    "inactive_days": (2, 90),
    "consistent_days": (7, 28),
    "returning_away": (3, 60),
    "returning_for": (1, 60),
}
DEFAULT_LIMITS = {"per_week": 2, "quiet_start": "21:00", "quiet_end": "07:00", "stop_after": 3}
PER_WEEK = (1, 7)
STOP_AFTER = (2, 10)
KEY = "engagement"


async def load(db) -> dict:
    """{"rules": {...}, "limits": {...}} with defaults filled in."""
    doc = await db.platform_settings.find_one({"_id": KEY}) or {}
    return {
        "rules": {**DEFAULT_RULES, **(doc.get("rules") or {})},
        "limits": {**DEFAULT_LIMITS, **(doc.get("limits") or {})},
        "updated_at": doc.get("updated_at"),
        "updated_by_name": doc.get("updated_by_name"),
    }


async def save(db, part: str, values: dict, user: dict, now) -> None:
    await db.platform_settings.update_one(
        {"_id": KEY},
        {"$set": {part: values, "updated_at": now, "updated_by_name": user.get("name")}},
        upsert=True,
    )


def check_rules(values: dict) -> str | None:
    """A sentence saying what's wrong, or None."""
    for key, (low, high) in RULE_LIMITS.items():
        if not low <= values[key] <= high:
            return f"Pick a number from {low} to {high}."
    if values["inactive_days"] <= values["active_days"]:
        return "Inactive must start after members stop counting as active."
    return None


def clock(value: str) -> time:
    hour, minute = (int(x) for x in value.split(":"))
    return time(hour, minute)


def in_quiet(limits: dict, local_time: time) -> bool:
    start, end = clock(limits["quiet_start"]), clock(limits["quiet_end"])
    if start == end:
        return False
    if start < end:
        return start <= local_time < end
    return local_time >= start or local_time < end
