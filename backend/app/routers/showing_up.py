"""Showing up (Consistency.html) and the new-badge moment (BadgeEarned.html)."""

from datetime import timedelta

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from app.deps import CurrentUser
from app.services import badges as b
from app.services.days import Today, iso

router = APIRouter(prefix="/api/showing-up", tags=["Showing up"])

DEFAULT_PREFS = {"today_count": True, "celebrate": True, "profile_badges": False}


def prefs_of(user: dict) -> dict:
    return {**DEFAULT_PREFS, **(user.get("showing_up") or {})}


class PrefsInput(BaseModel):
    today_count: bool | None = None
    celebrate: bool | None = None
    profile_badges: bool | None = None


class PinInput(BaseModel):
    on_profile: bool


def _compare(count: int, last: dict | None, month: str) -> str:
    if not last or not last["days"]:
        return "Every day you show up adds to this."
    if count > last["days"]:
        return f"That's already more than {last['name']}."
    more = last["days"] - count + 1
    return f"{more} more and {month} beats {last['name']}."


@router.get("")
async def showing_up(request: Request, user: CurrentUser, today: Today):
    db = request.app.state.db
    await b.update(db, user, today)
    first = today.replace(day=1)
    start = (first - timedelta(days=100)).replace(day=1)
    days = await b.showed_up(db, user["_id"], start, today)
    joined = user.get("created_at")
    joined_day = b.aware(joined).date() if joined else first
    total = b.days_in_month(today)
    calendar = []
    for n in range(total):
        day = first + timedelta(days=n)
        key = iso(day)
        if day == today:
            state = "today_done" if key in days else "today"
        elif day > today:
            state = "future"
        elif key in days:
            state = "done"
        elif day < joined_day:
            state = "before"
        else:
            state = "missed"
        calendar.append({"date": key, "day": day.day, "state": state})
    months = b.by_month(days, today)
    count = months[-1]["days"]
    earned = {d["key"]: d async for d in db.badges.find({"owner_id": user["_id"]})}
    return {
        "month": b.MONTHS[today.month - 1],
        "count": count,
        "of_days": today.day,
        "line": f"You've shown up on {count} of the {today.day} days this month. {_compare(count, months[-2], b.MONTHS[today.month - 1])}",
        "first_weekday": first.weekday(),
        "calendar": calendar,
        "months": months,
        "badges": [b.badge_out(key, earned.get(key)) for key in b.ORDER],
        "earned_count": len(earned),
        "prefs": prefs_of(user),
    }


@router.put("/prefs")
async def set_prefs(data: PrefsInput, request: Request, user: CurrentUser):
    prefs = {**prefs_of(user), **data.model_dump(exclude_none=True)}
    await request.app.state.db.users.update_one({"_id": user["_id"]}, {"$set": {"showing_up": prefs}})
    return prefs


@router.put("/badges/{key}")
async def pin_badge(key: str, data: PinInput, request: Request, user: CurrentUser):
    """Choose which earned badges show on your profile."""
    db = request.app.state.db
    doc = await db.badges.find_one({"owner_id": user["_id"], "key": key})
    if not doc:
        raise HTTPException(status_code=404, detail="You haven't earned that badge yet.")
    await db.badges.update_one({"_id": doc["_id"]}, {"$set": {"on_profile": data.on_profile}})
    doc["on_profile"] = data.on_profile
    return b.badge_out(key, doc)


@router.get("/new")
async def new_badge(request: Request, user: CurrentUser, today: Today):
    """The next badge to celebrate, once. Waits while Welcome back is showing."""
    db = request.app.state.db
    await b.update(db, user, today)
    fresh = await db.users.find_one({"_id": user["_id"]}) or user
    if fresh.get("welcome_back"):
        return {"badge": None}
    unseen = [d async for d in db.badges.find({"owner_id": user["_id"], "seen": False}).sort("created_at", 1)]
    if not unseen:
        return {"badge": None}
    if not prefs_of(fresh)["celebrate"]:
        await db.badges.update_many({"owner_id": user["_id"], "seen": False}, {"$set": {"seen": True}})
        return {"badge": None}
    return {"badge": b.celebration(unseen[0])}


@router.post("/badges/{key}/seen")
async def seen(key: str, request: Request, user: CurrentUser):
    await request.app.state.db.badges.update_one({"owner_id": user["_id"], "key": key}, {"$set": {"seen": True}})
    return {"ok": True}


async def profile_badges(db, user: dict) -> list[dict]:
    """The badges a member chose to show on their profile."""
    if not prefs_of(user)["profile_badges"]:
        return []
    shown = {d["key"]: d async for d in db.badges.find({"owner_id": user["_id"], "on_profile": True})}
    return [{"key": key, "name": b.BADGES[key][0]} for key in b.ORDER if key in shown]
