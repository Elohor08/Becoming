"""Becoming Timeline (PRD 12): everything you've achieved, newest first.

Built from the records themselves, so reopening a goal or un-ticking a
milestone takes it off the timeline straight away:
- milestones reached (unless left off the timeline when completing them)
- goals completed
- journeys started and completed
- habit streaks reaching 7, 14, 21, 30, 50, 100, 200 and 365 days (or weeks)
- journal entries marked "Highlight on my timeline": title only, only you

The timeline is the member's own. Private notes and journal text are never
included; a highlight shows its title and date.
"""

from datetime import date, timedelta
from typing import Literal

from fastapi import APIRouter, Query, Request

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.routers.habits import flexible, period_of, scheduled_on, weekly_target
from app.routers.uploads import evidence_out
from app.services.days import Today, iso, today_in
from app.services.owned import object_id

router = APIRouter(prefix="/api/timeline", tags=["Timeline"])

STREAK_MARKS = [7, 14, 21, 30, 50, 100, 200, 365]
TYPES = ["milestone", "goal_completed", "habit_streak", "journey_started", "journey_completed", "journal_highlight", "plan_checkin"]
MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
RANGES = {"30d": 30, "90d": 90, "year": 365}


def streak_marks(habit: dict, ticks: set, today: date) -> list[tuple[str, int, str]]:
    """(date reached, length, unit) for each streak mark a habit has hit.
    Days a habit isn't scheduled don't break a run, as on the habit page."""
    start = date.fromisoformat(habit.get("start_date") or iso(today))
    marks = []
    run = 0
    if flexible(habit):
        unit = "months" if habit.get("frequency") == "monthly" else "weeks"
        first, last = period_of(habit, start)
        while first <= today:
            inside = [key for key in ticks if iso(first) <= key <= iso(last)]
            if len(inside) >= weekly_target(habit):
                run += 1
                if run in STREAK_MARKS:
                    marks.append((max(inside), run, unit))
            elif last < today:
                run = 0
            first, last = period_of(habit, last + timedelta(days=1))
        return marks
    day = start
    while day <= today:
        if scheduled_on(habit, day):
            if iso(day) in ticks:
                run += 1
                if run in STREAK_MARKS:
                    marks.append((iso(day), run, "months" if habit.get("frequency") == "monthly" else "days"))
            elif day < today:
                run = 0
        day += timedelta(days=1)
    return marks


async def build_items(db, user: dict, today: date) -> tuple[list[dict], dict]:
    owner = user["_id"]
    journeys = {j["_id"]: j async for j in db.journeys.find({"owner_id": owner})}

    def journey_bits(journey_id) -> dict:
        journey = journeys.get(journey_id)
        if not journey:
            return {"journey_id": None, "journey_title": None, "category": None}
        return {"journey_id": str(journey_id), "journey_title": journey["title"], "category": journey["category"]}

    items: list[dict] = []
    for journey in journeys.values():
        started = journey.get("start_date") or iso(today_in(user.get("timezone"), journey["created_at"]))
        if journey.get("status", "active") != "not_started":
            items.append(
                {
                    "id": f"journey-start-{journey['_id']}",
                    "type": "journey_started",
                    "date": started,
                    "title": f"Started {journey['title']}",
                    "private": journey.get("visibility", "private") != "public",
                    **journey_bits(journey["_id"]),
                }
            )
        if journey.get("completed_on"):
            items.append(
                {
                    "id": f"journey-done-{journey['_id']}",
                    "type": "journey_completed",
                    "date": journey["completed_on"],
                    "title": f"Completed: {journey['title']}",
                    "private": journey.get("visibility", "private") != "public",
                    **journey_bits(journey["_id"]),
                }
            )

    goal_milestones: dict = {}
    milestones = [m async for m in db.milestones.find({"owner_id": owner})]
    for m in milestones:
        goal_milestones.setdefault(m["goal_id"], []).append(m)
        if m.get("completed_on") and m.get("on_timeline", True) is not False:
            journey = journeys.get(m["journey_id"], {})
            items.append(
                {
                    "id": f"milestone-{m['_id']}",
                    "type": "milestone",
                    "date": m["completed_on"],
                    "title": m["title"],
                    "goal_id": str(m["goal_id"]),
                    "evidence": evidence_out(m),
                    "private": journey.get("visibility", "private") != "public",
                    **journey_bits(m["journey_id"]),
                }
            )

    async for goal in db.goals.find({"owner_id": owner, "completed_on": {"$ne": None}}):
        stops = goal_milestones.get(goal["_id"], [])
        done = sum(1 for m in stops if m.get("completed_on"))
        journey = journeys.get(goal["journey_id"], {})
        items.append(
            {
                "id": f"goal-{goal['_id']}",
                "type": "goal_completed",
                "date": goal["completed_on"],
                "title": goal["title"],
                "detail": f"Goal completed with {done} of {len(stops)} milestones." if stops else None,
                "goal_id": str(goal["_id"]),
                "private": journey.get("visibility", "private") != "public",
                **journey_bits(goal["journey_id"]),
            }
        )

    habits = [h async for h in db.habits.find({"owner_id": owner})]
    if habits:
        ticks: dict = {}
        async for log in db.habit_logs.find({"owner_id": owner}):
            ticks.setdefault(log["habit_id"], set()).add(log["date"])
        for habit in habits:
            for when, length, unit in streak_marks(habit, ticks.get(habit["_id"], set()), today):
                bits = journey_bits(habit.get("journey_id"))
                items.append(
                    {
                        "id": f"streak-{habit['_id']}-{length}-{when}",
                        "type": "habit_streak",
                        "date": when,
                        "title": f"{habit['title']}: {length} {unit} in a row",
                        "habit_id": str(habit["_id"]),
                        "private": True,
                        **bits,
                        "category": bits["category"] or habit.get("category"),
                    }
                )

    async for entry in db.journal_entries.find({"owner_id": owner, "highlight": True}):
        items.append(
            {
                "id": f"journal-{entry['_id']}",
                "type": "journal_highlight",
                "date": entry["date"],
                "title": entry.get("title") or "A journal entry",
                "entry_id": str(entry["_id"]),
                "private": True,
                **journey_bits(entry.get("journey_id")),
            }
        )

    # Year plan check-ins: a private entry with the month only, never the answers.
    async for c in db.plan_checkins.find({"owner_id": owner}):
        items.append(
            {
                "id": f"checkin-{c['_id']}",
                "type": "plan_checkin",
                "date": c.get("date") or c["month"] + "-28",
                "title": f"{MONTH_NAMES[int(c['month'][5:]) - 1]} check-in",
                "month": c["month"],
                "private": True,
                "journey_id": None,
                "journey_title": None,
                "category": None,
            }
        )

    items.sort(key=lambda item: (item["date"], item["id"]), reverse=True)
    started_on = min(
        [iso(today_in(user.get("timezone"), user["created_at"]))] + [item["date"] for item in items]
    )
    counts = {
        "days": (today - date.fromisoformat(started_on)).days + 1,
        "milestones": sum(1 for item in items if item["type"] == "milestone"),
        "journeys_completed": sum(1 for item in items if item["type"] == "journey_completed"),
        "evidence": sum(len(item.get("evidence", [])) for item in items),
    }
    return items, {"started_on": started_on, "counts": counts}


@router.get("")
async def get_timeline(
    user: CurrentUser,
    today: Today,
    request: Request,
    category: str | None = None,
    journey_id: str | None = None,
    types: str | None = Query(default=None, description="Comma-separated activity types"),
    range: Literal["all", "30d", "90d", "year"] = "all",
):
    db = request.app.state.db
    items, summary = await build_items(db, user, today)
    if category and category in CATEGORIES:
        items = [item for item in items if item.get("category") == category]
    if journey_id:
        object_id(journey_id, "journey")
        items = [item for item in items if item.get("journey_id") == journey_id]
    wanted = [t for t in (types or "").split(",") if t in TYPES]
    if wanted:
        items = [item for item in items if item["type"] in wanted]
    if range in RANGES:
        since = iso(today - timedelta(days=RANGES[range] - 1))
        items = [item for item in items if item["date"] >= since]
    journeys = [{"id": str(j["_id"]), "title": j["title"]} async for j in db.journeys.find({"owner_id": user["_id"]}).sort("created_at", 1)]
    return {**summary, "items": items, "journeys": journeys}
