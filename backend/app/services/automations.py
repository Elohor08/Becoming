"""Automations (Step 25: AdminAutomations.html, AdminAutomationEdit.html).

Messages that go out by themselves when someone's activity changes. Nine
were built in Steps 18-20 (engagement.py, reminders.py); "Welcome" is new.
Admins can turn each on or off, change on which day(s) it goes out, rewrite
its words with fill-ins, pick its channels and say how often one member can
get it. They can also make their own from the same triggers.

Stored in the `automations` collection, one document per automation that
has been changed (built-ins) or made (own ones, builtin False). A built-in
nobody has changed uses BUILTINS as it is, so it behaves as before.

Every automated message still goes through the member's own choices
("Encouragement from Becoming", or "Monthly review"), the message limits in
rules.py and the one-a-day rule in reminders.py.

Results (last 30 days) come from reminder_log rows marked with the
automation's key: sent, opened (the notification was read), came back
(engagement.touch marks back_at) and a result that fits the automation.
"""

import re
from datetime import datetime, timedelta, timezone

from app.services import engagement
from app.services.campaigns import TARGETS, TOKEN_RE

ORDER = ["welcome", "onboarding", "no_journey", "first_step", "away7", "away14", "circle", "welcome_back", "consistent", "monthly_review"]

BUILTINS: dict[str, dict] = {
    "welcome": {
        "name": "Welcome", "trigger": "joined", "days": [0], "channels": {"in_app": True, "email": False},
        "about": "A short hello on the day someone joins. In the app only: the \u201cHow to use Becoming\u201d email goes out when they confirm their email.", "result": "onboarded",
        "default_title": "Welcome to Becoming, {first_name}",
        "default_body": "Start with who you want to become. From there, one small step a day is enough.",
    },
    "onboarding": {
        "name": "Finish setting up", "trigger": "onboarding", "days": [1], "channels": {"in_app": True, "email": True},
        "about": "For people who started setting up and stopped.", "result": "onboarded_after",
        "default_title": "Finish setting up Becoming",
        "default_body": "A few short questions and you'll have a place to start: who you want to become and what matters most right now.",
    },
    "no_journey": {
        "name": "Turn your vision into a journey", "trigger": "no_journey", "days": [3], "channels": {"in_app": True, "email": True},
        "about": "Set up, but no journey yet.", "result": "journey",
        "default_title": "Turn what you want into a journey",
        "default_body": "You've said who you want to become. A journey breaks it into stops you can actually reach.",
    },
    "first_step": {
        "name": "Gentle check-in", "trigger": "first_step", "days": [4], "channels": {"in_app": True, "email": True},
        "about": "A journey with no steps taken yet.", "result": "came_back",
        "default_title": "Your journey is ready for its first step",
        "default_body": "{journey_name} was created {days} days ago. Want a 10-minute starter step?",
    },
    "away7": {
        "name": "We miss you", "trigger": "away", "days": [7], "channels": {"in_app": True, "email": True},
        "about": "A gentle nudge one week after someone goes quiet.", "result": "came_back", "next": "away14",
        "default_title": "A gentle hello from Becoming",
        "default_body": "It's been a week. Your path is exactly where you left it, and one 10-minute step is enough today.",
    },
    "away14": {
        "name": "Your path is still here", "trigger": "away", "days": [14], "channels": {"in_app": True, "email": True},
        "about": "Two weeks away. Personal: it names their journey and next stop.", "result": "came_back", "style": "long",
        "default_title": "We kept your place, {first_name}",
        "default_body": "{journey_name} is waiting, one stop before {next_milestone}. No catching up needed: pick one small step.",
    },
    "circle": {
        "name": "Reconnect with your circle", "trigger": "circle", "days": [14], "channels": {"in_app": True, "email": True},
        "about": "Their Growth Circle kept going while they were away (3 or more new check-ins).", "result": "came_back",
        "default_title": "{circle_name} misses you",
        "default_body": "{count} new check-ins since you last joined in. Say hi when you're ready.",
    },
    "welcome_back": {
        "name": "Welcome back", "trigger": "returned", "days": [], "channels": {"in_app": True, "email": False},
        "about": "A card on their Today screen when they come back, with three easy ways back in.", "result": "shown", "fixed": True,
    },
    "consistent": {
        "name": "Well done", "trigger": "habits", "days": [21], "channels": {"in_app": True, "email": True},
        "about": "Celebrates people who keep showing up. At most once every 28 days.", "result": None,
        "default_title": "You've done your habits {days} of the last 28 days.",
        "default_body": "That's the kind of consistency that changes people. Well done.",
    },
    "monthly_review": {
        "name": "Monthly review", "trigger": "monthly", "days": [], "channels": {"in_app": True, "email": True},
        "about": "Their month in one page, on the 1st at 9 AM their time. Members choose this under Monthly review.", "result": None,
        "default_title": "Your {month} review is ready",
        "default_body": "Your {month} in one page is ready: what you finished, what you kept up and what's next.",
    },
}
# Old reminder_log keys, so built-ins never repeat what was sent before Step 25.
BASES = {"welcome": "welcome", "onboarding": "onboarding", "no_journey": "no_journey", "first_step": "first_step", "away7": "away7", "away14": "away14", "circle": "circle", "consistent": "consistent"}

# Triggers an admin can build their own automation from.
TRIGGERS = {
    "joined": {"label": "Joined Becoming", "when": "Joined Becoming", "unit": "days after joining", "max": 60},
    "onboarding": {"label": "Didn't finish setting up", "when": "Onboarding not finished after {d} days", "unit": "days after joining", "max": 60},
    "no_journey": {"label": "Set up, no journey yet", "when": "Onboarding done, no journey after {d} days", "unit": "days after setting up", "max": 60},
    "first_step": {"label": "Journey with no steps", "when": "Journey created, no steps taken in {d} days", "unit": "days after making the journey", "max": 30},
    "away": {"label": "Hasn't used Becoming", "when": "No activity for {d} days", "unit": "days without activity", "max": 59},
    "circle": {"label": "Quiet in their circle", "when": "No circle activity for {d} days", "unit": "days since they joined in", "max": 60},
}
FIXED_WHEN = {
    "returned": "Returns after {returning_away}+ days away",
    "habits": "Habits done {d} of the last 28 days",
    "monthly": "First day of each month",
}
EVERY = [None, 7, 14, 30, 90, 0]  # None: each time it applies. 0: only once ever.
RESULT_LABELS = {"onboarded": "finished onboarding", "onboarded_after": "finished afterwards", "journey": "started a journey", "came_back": "came back"}
TOKENS_ALL = ["first_name", "journey_name", "next_milestone", "circle_name", "days", "count", "month"]


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _days_text(days: list[int], trigger: str) -> str:
    if trigger == "returned":
        return "On return"
    if trigger == "monthly":
        return "1st, 9:00 their time"
    if trigger == "habits":
        return "Once every 28 days"
    parts = ["Right away" if d == 0 else f"day {d}" for d in sorted(days)]
    text = ", then ".join(parts) if parts and parts[0] == "Right away" else " and ".join(parts)
    return text[0].upper() + text[1:] if text else "—"


def when_text(a: dict, rules: dict) -> str:
    trigger = a["trigger"]
    if trigger in FIXED_WHEN:
        return FIXED_WHEN[trigger].format(d=min(a["days"]) if a["days"] else "", returning_away=rules["returning_away"])
    template = TRIGGERS[trigger]["when"]
    text = template.format(d=min(a["days"])) if a["days"] else template
    return re.sub(r"\b1 days\b", "1 day", text)


def merge(stored: dict | None, key: str | None = None) -> dict:
    """One automation as it runs: the built-in's settings with any changes."""
    stored = stored or {}
    key = key or stored["_id"]
    base = BUILTINS.get(key)
    a = {
        "key": key,
        "builtin": base is not None,
        "name": (base or {}).get("name"),
        "trigger": (base or {}).get("trigger"),
        "days": list((base or {}).get("days", [])),
        "channels": dict((base or {}).get("channels", {"in_app": True, "email": False})),
        "title": None,
        "body": None,
        "button": None,
        "target": None,
        "every_days": None,
        "on": True,
        "about": (base or {}).get("about"),
        "result": (base or {}).get("result", "came_back"),
        "fixed": bool((base or {}).get("fixed")),
        "next": (base or {}).get("next"),
        "style": (base or {}).get("style"),
        "default_title": (base or {}).get("default_title"),
        "default_body": (base or {}).get("default_body"),
        "base": BASES.get(key) or f"auto:{key}",
    }
    for field in ("name", "trigger", "days", "channels", "title", "body", "button", "target", "every_days", "on", "about"):
        if stored.get(field) is not None or field in ("title", "body", "every_days") and field in stored:
            a[field] = stored[field]
    for field in ("on_since", "paused_at", "paused_by_name", "created_at", "created_by_name", "updated_at", "from_campaign"):
        a[field] = stored.get(field)
    return a


async def load_all(db) -> list[dict]:
    """Every automation, built-ins first in their order, then the admins' own."""
    stored = {doc["_id"]: doc async for doc in db.automations.find({})}
    out = [merge(stored.get(key), key) for key in ORDER]
    own = [merge(doc) for key, doc in stored.items() if key not in BUILTINS and not doc.get("deleted")]
    own.sort(key=lambda a: a.get("created_at") or datetime.min)
    return out + own


async def get(db, key: str) -> dict | None:
    doc = await db.automations.find_one({"_id": key})
    if key in BUILTINS:
        return merge(doc, key)
    return merge(doc) if doc and not doc.get("deleted") else None


async def is_on(db, key: str) -> bool:
    doc = await db.automations.find_one({"_id": key})
    return (doc or {}).get("on", True) is not False


async def running(db) -> list[dict]:
    """What the reminder job checks, most useful first. The away messages:
    "We miss you" stops where "Your path is still here" starts."""
    every = await load_all(db)
    by_key = {a["key"]: a for a in every}
    away14 = by_key["away14"]
    if away14["on"] and away14["days"]:
        by_key["away7"]["upper"] = min(away14["days"])
    # Same order as before Step 25: setting up, then the long absence first.
    order = ["welcome", "onboarding", "away14", "away7", "first_step", "no_journey", "circle", "consistent"]
    out = [by_key[k] for k in order if by_key[k]["on"]]
    out += [a for a in every if not a["builtin"] and a["on"] and a["trigger"] in TRIGGERS]
    return out


# ---------- sending (called from engagement.due_message) ----------


async def already(m, a: dict) -> bool:
    """True if "Each member gets this" says not yet."""
    every = a.get("every_days")
    if every is None:
        return False
    query: dict = {"user_id": m.user["_id"], "automation": a["key"]}
    if every:
        query["created_at"] = {"$gte": m.now - timedelta(days=every)}
    return bool(await m.db.reminder_log.find_one(query))


async def context(db, user: dict, message: dict | None = None) -> dict:
    """Fill-ins for an automated message. It goes to the member about their
    own things, so their journey's real name is used."""
    message = message or {}
    journey, upcoming = await engagement.main_journey(db, user["_id"])
    circle = message.get("circle") or await engagement.main_circle(db, user["_id"])
    return {
        "first_name": (user.get("name") or "there").split(" ")[0],
        "journey_name": f"\u201c{journey['title']}\u201d" if journey else "Your journey",
        "next_milestone": f"\u201c{upcoming['title']}\u201d" if upcoming else "your next step",
        "circle_name": circle["name"] if circle else "Your Growth Circle",
        "days": str(message.get("days", "")),
        "count": str(message.get("count", "")),
        "month": message.get("month", ""),
    }


def fill(text: str, ctx: dict) -> str:
    return TOKEN_RE.sub(lambda m: str(ctx.get(m.group(1), m.group(0))), text or "").strip()


async def worded(m, a: dict, message: dict) -> dict:
    """The admin's own words, if they wrote any; otherwise the built-in's."""
    if a.get("title") or a.get("body"):
        ctx = await context(m.db, m.user, message)
        message = {**message}
        if a.get("title"):
            message["title"] = fill(a["title"], ctx)
        if a.get("body"):
            message["body"] = fill(a["body"], ctx)
    if a.get("target"):
        message["link"] = TARGETS.get(a["target"], TARGETS["today"])[0]
    if a.get("button"):
        message["button"] = a["button"]
    message["channels"] = a["channels"]
    return message


def unknown_tokens(text: str) -> list[str]:
    return sorted(set(TOKEN_RE.findall(text or "")) - set(TOKENS_ALL))


# ---------- results ----------


async def results(db, a: dict, now: datetime | None = None, days: int = 30) -> dict:
    """Sent, opened and came back in the last `days`, and the automation's
    own result. Counts only, from dates."""
    now = now or _now()
    since = now - timedelta(days=days)
    if a["trigger"] == "returned":
        shown = await db.users.count_documents({"welcome_back.at": {"$gte": since}})
        return {"sent": shown, "opened": None, "came_back": None, "result": "Shown on their Today screen" if shown else "—"}
    rows = [r async for r in db.reminder_log.find({"automation": a["key"], "created_at": {"$gte": since}})]
    sent = len(rows)
    opened = await db.notifications.count_documents({"extra.automation": a["key"], "created_at": {"$gte": since}, "read": True})
    back3 = sum(1 for r in rows if r.get("back_at") and _aware(r["back_at"]) - _aware(r["created_at"]) <= timedelta(days=3))
    back7 = sum(1 for r in rows if r.get("back_at") and _aware(r["back_at"]) - _aware(r["created_at"]) <= timedelta(days=7))
    kind = a.get("result")
    result = "—"
    if sent and kind in RESULT_LABELS:
        ids = [r["user_id"] for r in rows]
        if kind in ("onboarded", "onboarded_after"):
            users = {u["_id"]: u async for u in db.users.find({"_id": {"$in": ids}}, {"onboarded_at": 1})}
            hits = sum(
                1 for r in rows
                if (users.get(r["user_id"]) or {}).get("onboarded_at")
                and (kind == "onboarded" or _aware(users[r["user_id"]]["onboarded_at"]) >= _aware(r["created_at"]))
            )
        elif kind == "journey":
            made: dict = {}
            async for j in db.journeys.find({"owner_id": {"$in": ids}}, {"owner_id": 1, "created_at": 1}):
                at = _aware(j.get("created_at"))
                if at and (j["owner_id"] not in made or at > made[j["owner_id"]]):
                    made[j["owner_id"]] = at
            hits = sum(1 for r in rows if made.get(r["user_id"]) and made[r["user_id"]] >= _aware(r["created_at"]))
        else:
            hits = back7
        result = f"{round(hits / sent * 100)}% {RESULT_LABELS[kind]}"
    return {"sent": sent, "opened": opened, "came_back": back3, "result": result}


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def slug_ok(name: str) -> bool:
    return bool(re.search(r"\w", name or ""))
