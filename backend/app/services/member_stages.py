"""How far each member has got (Step 51): the steps from signing up to
being active this week, for the admin members list, a member's page and the
funnel on Overview. Only whether each step happened, never what someone
wrote."""

from datetime import datetime, timedelta, timezone

STAGES = [
    ("signed_up", "Signed up"),
    ("setup", "Finished setup"),
    ("journey", "First journey"),
    ("habit", "First habit"),
    ("checkin", "First check-in"),
    ("milestone", "First milestone"),
    ("active", "Active this week"),
]
LABELS = dict(STAGES)
WEEK = timedelta(days=7)


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _active(user: dict, now: datetime) -> bool:
    last = _aware(user.get("last_active_at"))
    return bool(last and last >= now - WEEK)


async def reached(db, user: dict, now: datetime) -> dict[str, bool]:
    """Which steps one member has reached."""
    uid = user["_id"]
    return {
        "signed_up": True,
        "setup": bool(user.get("onboarded_at")),
        "journey": bool(await db.journeys.find_one({"owner_id": uid}, {"_id": 1})),
        "habit": bool(await db.habits.find_one({"owner_id": uid}, {"_id": 1})),
        "checkin": bool(await db.habit_logs.find_one({"owner_id": uid}, {"_id": 1})),
        "milestone": bool(await db.milestones.find_one({"owner_id": uid, "completed_on": {"$ne": None}}, {"_id": 1})),
        "active": _active(user, now),
    }


def stage_of(steps: dict[str, bool]) -> dict:
    """The furthest step reached from signing up to a first milestone, and
    whether they were active this week (shown beside it: being active says
    nothing about how far someone got)."""
    path = STAGES[:-1]
    furthest = max(i for i, (key, _) in enumerate(path) if steps.get(key))
    key, label = path[furthest]
    return {"key": key, "label": label, "number": furthest + 1, "of": len(path), "active": bool(steps.get("active"))}


def steps_out(steps: dict[str, bool]) -> list[dict]:
    return [{"key": key, "label": label, "reached": bool(steps.get(key))} for key, label in STAGES]


async def funnel(db, now: datetime) -> list[dict]:
    """How many members reached each step. The database has no "distinct"
    (strict mode), so owners are gathered from a projection."""
    users = [u async for u in db.users.find({}, {"_id": 1, "onboarded_at": 1, "last_active_at": 1})]
    ids = {u["_id"] for u in users}

    async def owners(collection, query=None) -> set:
        return {d["owner_id"] async for d in collection.find(query or {}, {"owner_id": 1})} & ids

    journey, habit, checkin, milestone = (
        await owners(db.journeys),
        await owners(db.habits),
        await owners(db.habit_logs),
        await owners(db.milestones, {"completed_on": {"$ne": None}}),
    )
    counts = {
        "signed_up": len(users),
        "setup": sum(1 for u in users if u.get("onboarded_at")),
        "journey": len(journey),
        "habit": len(habit),
        "checkin": len(checkin),
        "milestone": len(milestone),
        "active": sum(1 for u in users if _active(u, now)),
    }
    total = counts["signed_up"]
    return [
        {"key": key, "label": label, "count": counts[key], "share": round(counts[key] / total * 100) if total else 0}
        for key, label in STAGES
    ]
