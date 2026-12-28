"""Numbers for the admin tools (AdminOverview, AdminUsers, AdminMember).

Built only from activity metadata: dates, counts and ids. Never from what
anyone wrote. "Active" means a meaningful action that day (a habit ticked, a
task done, a journal line, a post or reply, a challenge check-in), not just
opening the app.
"""

import asyncio
from datetime import date, datetime, timedelta, timezone

from app.services import engagement
from app.services.days import iso

STATES = ["new", "onboarding_incomplete", "active", "consistent", "needs_engagement", "inactive", "returning"]
STATE_LABELS = {
    "new": "Newly registered",
    "onboarding_incomplete": "Onboarding incomplete",
    "active": "Active",
    "consistent": "Consistently active",
    "needs_engagement": "Needs engagement",
    "inactive": "Inactive",
    "returning": "Returning",
}
STALE = timedelta(hours=6)


def utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def refresh_states(db, limit: int = 300, now: datetime | None = None) -> int:
    """Works out the engagement state of members whose stored state is older
    than six hours. Called by the 15-minute job and before admin lists."""
    now = now or datetime.now(timezone.utc)
    query = {"$or": [{"engagement_state_at": None}, {"engagement_state_at": {"$lt": now - STALE}}]}
    done = 0
    from app.services import rules as platform  # Avoids an import loop.

    rules = (await platform.load(db))["rules"]
    async for user in db.users.find(query).limit(limit):
        state = await engagement.state(db, user, now, rules)
        await db.users.update_one({"_id": user["_id"]}, {"$set": {"engagement_state": state, "engagement_state_at": now}})
        done += 1
    return done


async def state_counts(db) -> dict[str, int]:
    counts = await asyncio.gather(*(db.users.count_documents({"engagement_state": s}) for s in STATES))
    return dict(zip(STATES, counts))


def _day(value: datetime) -> str:
    return iso(utc(value).date())


async def active_days(db, start: date, end: date, user_ids: list | None = None) -> dict[str, set]:
    """{"YYYY-MM-DD": {user ids active that day}} between start and end."""
    span = {"$gte": iso(start), "$lte": iso(end)}
    since = datetime.combine(start, datetime.min.time(), tzinfo=timezone.utc)
    until = datetime.combine(end + timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc)
    moments = {"$gte": since, "$lt": until}
    days: dict[str, set] = {}

    def add(day: str, uid) -> None:
        days.setdefault(day, set()).add(uid)

    def only(query: dict, field: str) -> dict:
        return {**query, field: {"$in": user_ids}} if user_ids is not None else query

    async def collect(coll, query: dict, user_field: str, day_of) -> list:
        return [(day_of(row), row[user_field]) async for row in coll.find(only(query, user_field), {**{k: 1 for k in query}, user_field: 1})]

    found = await asyncio.gather(
        collect(db.habit_logs, {"date": span}, "owner_id", lambda r: r["date"]),
        collect(db.tasks, {"done_on": span}, "owner_id", lambda r: r["done_on"]),
        collect(db.journal_entries, {"date": span}, "owner_id", lambda r: r["date"]),
        collect(db.posts, {"created_at": moments}, "author_id", lambda r: _day(r["created_at"])),
        collect(db.comments, {"created_at": moments}, "author_id", lambda r: _day(r["created_at"])),
        collect(db.challenge_checkins, {"date": span}, "user_id", lambda r: r.get("date")),
    )
    for rows in found:
        for day, uid in rows:
            if day:
                add(day, uid)
    return days


def distinct(days: dict[str, set], start: date, end: date) -> set:
    out: set = set()
    day = start
    while day <= end:
        out |= days.get(iso(day), set())
        day += timedelta(days=1)
    return out


def change(now: float, before: float) -> float | None:
    """Percentage change, or None when there's nothing to compare with."""
    if not before:
        return None
    return round((now - before) / before * 100, 1)


def mask_email(email: str | None) -> str:
    """ibrahim.m@...mail.com: enough to recognise, not enough to copy."""
    if not email or "@" not in email:
        return ""
    name, domain = email.split("@", 1)
    return f"{name[:9]}@...{domain[-8:] if len(domain) > 8 else domain}"


async def live_challenges(db, today: date, user_id=None) -> tuple[set, int]:
    """(challenges someone is still doing, people still doing one). Each
    person's challenge runs from their own start date for its length."""
    lengths = {c["_id"]: c.get("days", 0) async for c in db.challenges.find({}, {"days": 1})}
    query = {"user_id": user_id} if user_id is not None else {}
    live, people = set(), 0
    async for p in db.challenge_participants.find(query, {"challenge_id": 1, "start_date": 1}):
        start = p.get("start_date")
        if not start or p["challenge_id"] not in lengths:
            continue
        if date.fromisoformat(start) <= today < date.fromisoformat(start) + timedelta(days=lengths[p["challenge_id"]]):
            live.add(p["challenge_id"])
            people += 1
    return live, people
