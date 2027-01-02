"""Today (design/screens/01-home/Main.html): everything the home page needs in
one request, worked out in the member's own time zone.

"Showed up" (BUILD-PLAN.md → Consistency): a day with at least one meaningful
action: a habit ticked, a task done or a journal line written. Counted per
calendar month; no streaks to lose.
"""

import asyncio
from datetime import date, timedelta

from fastapi import APIRouter, Request

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.routers.habits import done_dates, flexible, in_order, period_of, period_target, scheduled_on, week_start
from app.routers.journeys import journey_out
from app.services.days import Today, iso, last_days, today_in
from app.services.progress import progress_by_journey

from app.routers.partners import waiting_nudge  # noqa: E402

router = APIRouter(prefix="/api/today", tags=["Today"])

WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
]


def short_date(day: date) -> str:
    return f"{WEEKDAYS[day.weekday()][:3]} {day.day} {MONTHS[day.month - 1][:3]}"


async def showed_up_dates(db, user: dict, start: date, end: date) -> set[str]:
    span = {"$gte": iso(start), "$lte": iso(end)}
    days: set[str] = set()
    async for log in db.habit_logs.find({"owner_id": user["_id"], "date": span}):
        days.add(log["date"])
    async for task in db.tasks.find({"owner_id": user["_id"], "done_on": span}):
        days.add(task["done_on"])
    async for entry in db.journal_entries.find({"owner_id": user["_id"], "date": span}):
        days.add(entry["date"])
    return days


def missed_note(missed: list[date]) -> str:
    if not missed:
        return "Every day so far. Lovely."
    if len(missed) == 1:
        return f"Missed {WEEKDAYS[missed[0].weekday()]}. The path doesn't mind."
    return f"Missed {len(missed)} days. The path doesn't mind."


async def habit_steps(db, user: dict, today: date, journeys: dict) -> tuple[list[dict], list[dict]]:
    """Today's habits, and the ones due yesterday that weren't ticked (Step 57):
    they can still be ticked for yesterday from the Today page."""
    every = in_order([h async for h in db.habits.find({"owner_id": user["_id"], "archived": False})])
    yesterday = today - timedelta(days=1)
    habits = [h for h in every if scheduled_on(h, today)]
    # Weekly habits can be done on any day, so a day without one isn't missed.
    late = [h for h in every if not flexible(h) and scheduled_on(h, yesterday)]
    if not habits and not late:
        return [], []
    monday = week_start(today)
    logs = await done_dates(db, [h["_id"] for h in every], min(monday, yesterday, today.replace(day=1)), today)
    missed = [
        {
            "kind": "habit",
            "id": str(h["_id"]),
            "title": h["title"],
            "subtitle": journeys.get(h.get("journey_id")) or CATEGORIES.get(h.get("category") or "", "Habit"),
            "category": h.get("category"),
            "done": False,
        }
        for h in late
        if iso(yesterday) not in logs.get(h["_id"], set())
    ]
    steps = []
    for habit in habits:
        first, _ = period_of(habit, today)
        done_days = {d for d in logs.get(habit["_id"], set()) if d >= iso(first)}
        done_today = iso(today) in done_days
        context = journeys.get(habit.get("journey_id")) or CATEGORIES.get(habit.get("category") or "", "Habit")
        if flexible(habit):
            target = period_target(habit)
            # Once the week's (or month's) target is met, it stops showing (unless it was done today).
            if len(done_days) >= target and not done_today:
                continue
            context = f"{len(done_days)} of {target} this {'month' if habit.get('frequency') == 'monthly' else 'week'} · {context}"
        steps.append(
            {
                "kind": "habit",
                "id": str(habit["_id"]),
                "title": habit["title"],
                "subtitle": context,
                "category": habit.get("category"),
                "done": done_today,
            }
        )
    return steps, missed


async def task_steps(db, user: dict, today: date, journeys: dict) -> list[dict]:
    steps = []
    cursor = db.tasks.find({"owner_id": user["_id"], "due_date": {"$lte": iso(today)}}).sort("due_date", 1)
    async for task in cursor:
        done_on = task.get("done_on")
        # Show open tasks due today or earlier, and tasks finished today.
        if done_on and done_on != iso(today):
            continue
        journey_title = journeys.get(task.get("journey_id"))
        if task["due_date"] < iso(today) and not done_on:
            when = f"Was due {short_date(date.fromisoformat(task['due_date']))}"
            subtitle = f"{when} · {journey_title}" if journey_title else when
        else:
            subtitle = journey_title or "Task"
        steps.append(
            {
                "kind": "task",
                "id": str(task["_id"]),
                "title": task["title"],
                "subtitle": subtitle,
                "category": None,
                "done": done_on is not None,
            }
        )
    return steps


async def journal_step(db, user: dict, today: date) -> dict:
    entry = await db.journal_entries.find_one({"owner_id": user["_id"], "kind": "line", "date": iso(today)})
    return {
        "kind": "journal",
        "id": "today",
        "title": "Write one line about today",
        "subtitle": "2 min · Journal",
        "category": None,
        "done": entry is not None,
        "body": entry["body"] if entry else None,
    }


async def week_summary(db, user: dict, today: date) -> dict:
    days = last_days(today, 7)
    month_start = today.replace(day=1)
    showed = await showed_up_dates(db, user, min(days[0], month_start), today)
    joined = today_in(user.get("timezone"), user["created_at"]) if user.get("created_at") else days[0]

    items, missed = [], []
    for day in days:
        key = iso(day)
        if day == today:
            state = "today"
        elif key in showed:
            state = "done"
        elif day < joined:
            state = "before"  # Not a member yet, so not "missed".
        else:
            state = "missed"
            missed.append(day)
        items.append({"date": key, "weekday": WEEKDAYS[day.weekday()], "day": day.day, "state": state, "showed_up": key in showed})

    return {
        "days": items,
        "count": sum(1 for item in items if item["showed_up"]),
        "note": missed_note(missed),
        "month_name": MONTHS[today.month - 1],
        "month_days": sum(1 for key in showed if key >= iso(month_start)),
        "show_count": {**{"today_count": True}, **(user.get("showing_up") or {})}["today_count"],
    }


@router.get("")
async def today_summary(user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db

    async def active_journeys():
        return [j async for j in db.journeys.find({"owner_id": user["_id"], "status": "active"}).sort("created_at", 1)]

    # Lookups that don't depend on each other run at the same time (Step 37).
    profile, journey_docs, journal, week, nudge = await asyncio.gather(
        db.profiles.find_one({"user_id": user["_id"]}),
        active_journeys(),
        journal_step(db, user, today),
        week_summary(db, user, today),
        waiting_nudge(db, user),
    )
    profile = profile or {}
    journey_titles = {j["_id"]: j["title"] for j in journey_docs}
    progress, (habits, missed), tasks = await asyncio.gather(
        progress_by_journey(db, user["_id"], [j["_id"] for j in journey_docs]),
        habit_steps(db, user, today, journey_titles),
        task_steps(db, user, today, journey_titles),
    )
    steps = habits + tasks + [journal]

    return {
        "date": iso(today),
        "date_label": f"{WEEKDAYS[today.weekday()]}, {today.day} {MONTHS[today.month - 1]}",
        "name": user["name"],
        "statement": profile.get("statement") or None,
        "steps": steps,
        "done_count": sum(1 for step in steps if step["done"]),
        "yesterday": {"date": iso(today - timedelta(days=1)), "habits": missed},
        "week": week,
        "journeys": [{**journey_out(j), **progress[j["_id"]]} for j in journey_docs],
        "nudge": nudge,
    }

