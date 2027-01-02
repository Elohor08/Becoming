"""Year plan (BUILD-PLAN Phase 8): choose 2 or 3 focus journeys, give their
milestones a quarter, and plan the weekly actions that get you there.

Nothing here is new progress data. The plan reuses journeys, milestones and
habits: milestones get a quarter ("quarter" and "quarter_year"), weekly
actions are ordinary habits, and "This week" reads the habit tracker. The
only new collection is `year_plans`: the focus and "later this year"
journeys, the two review switches, and a draft while the plan is being set up.
"""

import asyncio
import re
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.routers.habits import done_dates, flexible, scheduled_on
from app.routers.journeys import add_goal, schedule_label
from app.services.activity import record
from app.services.days import Today, iso
from app.services.owned import object_id
from app.services.progress import ordered, stops_for

router = APIRouter(prefix="/api/plan", tags=["Year plan"])

MAX_FOCUS = 6
MAX_ACTIONS = 40
MAX_PLACEMENTS = 120
WORDS = {1: "One", 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six"}


def plan_year(today: date) -> int:
    """From November, the plan being made is next year's."""
    return today.year + 1 if today.month >= 11 else today.year


def quarter_of(day: date) -> int:
    return (day.month - 1) // 3 + 1


def quarter_end(year: int, quarter: int) -> date:
    return date(year, quarter * 3, 31 if quarter in (1, 4) else 30)


def current_quarter(year: int, today: date) -> int:
    if today.year < year:
        return 1
    if today.year > year:
        return 4
    return quarter_of(today)


def first_saturday(year: int, month: int) -> date:
    first = date(year, month, 1)
    return first + timedelta(days=(5 - first.weekday()) % 7)


def next_checkin(year: int, today: date) -> date:
    """The first Saturday of a month, looking back at the month before. The
    first one is in February, looking back at January."""
    this_month = first_saturday(today.year, today.month)
    if this_month >= today:
        found = this_month
    else:
        month, y = (today.month % 12) + 1, today.year + (today.month == 12)
        found = first_saturday(y, month)
    return max(found, first_saturday(year, 2))


def _date(value: str | None) -> date | None:
    try:
        return date.fromisoformat(value) if value else None
    except ValueError:
        return None


# --- What the plan is made of -------------------------------------------------


async def _vision(db, user_id, year: int) -> tuple[list[dict], dict]:
    """The aspirations on the board for this year (a board named for the year,
    otherwise the one changed last), and {journey_id: aspiration text}."""
    boards = [b async for b in db.vision_boards.find({"owner_id": user_id})]
    if not boards:
        return [], {}
    named = [b for b in boards if str(year) in (b.get("title") or "")]
    board = max(named or boards, key=lambda b: b.get("updated_at") or b.get("created_at") or datetime.min.replace(tzinfo=timezone.utc))
    items = [i for i in board.get("items", []) if i.get("kind") == "aspiration" and i.get("text")]
    items.sort(key=lambda i: (i.get("y", 0), i.get("x", 0)))
    linked = {}
    for board in boards:
        for item in board.get("items", []):
            if item.get("kind") == "aspiration" and item.get("journey_id") and item.get("text"):
                linked.setdefault(item["journey_id"], item["text"])
    return [{"text": i["text"], "colour": i.get("colour") or "sand"} for i in items][:8], linked


def _journey_card(j: dict, vision: dict) -> dict:
    return {
        "id": str(j["_id"]),
        "title": j["title"],
        "category": j.get("category"),
        "scene": j.get("scene") or "sunrise",
        "cover_id": str(j["cover_upload_id"]) if j.get("cover_upload_id") else None,
        "vision": vision.get(j["_id"]),
    }


def _habit_card(h: dict) -> dict:
    return {
        "id": str(h["_id"]),
        "journey_id": str(h["journey_id"]) if h.get("journey_id") else None,
        "title": h["title"],
        "frequency": h.get("frequency", "daily"),
        "days": h.get("days", []),
        "times_per_week": h.get("times_per_week"),
        "every_days": h.get("every_days"),
        "reminder": h.get("reminder"),
        "schedule": schedule_label(h) if h.get("frequency") in ("days", "weekly", "interval", "monthly") else "Every day",
    }


def _suggest(stops: list[dict], year: int, start_q: int) -> dict:
    """Where each open milestone could go: the quarter it's due in, Q1 if it's
    overdue, and milestones without a date spread one a quarter in path order."""
    out = {}
    taken = set()
    for stop in stops:
        done = _date(stop.get("completed_on"))
        if done and done.year == year:
            out[stop["_id"]] = quarter_of(done)  # Reached this year: where it happened.
            continue
        due = _date(stop.get("due_date"))
        if done or not due or due.year > year:
            continue
        q = quarter_of(due) if due.year == year else start_q
        out[stop["_id"]] = max(q, start_q)
        taken.add(out[stop["_id"]])
    q = start_q
    for stop in stops:
        if stop.get("completed_on") or stop.get("due_date"):
            continue
        while q in taken and q < 4:
            q += 1
        if q > 4 or q in taken:
            break
        out[stop["_id"]] = q
        taken.add(q)
        q += 1
    return out


def _milestone_card(m: dict, year: int, suggested: dict) -> dict:
    planned = m.get("quarter") if m.get("quarter_year") == year else None
    done = _date(m.get("completed_on"))
    return {
        "id": str(m["_id"]),
        "journey_id": str(m["journey_id"]),
        "title": m["title"],
        "due_date": m.get("due_date"),
        "done": done is not None,
        "completed_on": m.get("completed_on"),
        "quarter": planned,
        "suggested": None if planned else suggested.get(m["_id"]),
        "carried": m.get("carried_from") is not None,
    }


async def _material(db, user: dict, year: int, today: date) -> dict:
    """Journeys, their milestones and their habits, ready for the plan."""
    journeys = [j async for j in db.journeys.find({"owner_id": user["_id"], "status": {"$in": ["active", "paused"]}}).sort("created_at", 1)]
    ids = [j["_id"] for j in journeys]
    goals = [g async for g in db.goals.find({"journey_id": {"$in": ids}, "owner_id": user["_id"]})] if ids else []
    milestones = [m async for m in db.milestones.find({"journey_id": {"$in": ids}, "owner_id": user["_id"]})] if ids else []
    habits = [h async for h in db.habits.find({"owner_id": user["_id"], "archived": False, "journey_id": {"$in": ids}}).sort("created_at", 1)] if ids else []
    vision, linked = await _vision(db, user["_id"], year)
    start_q = current_quarter(year, today)
    cards = []
    for j in journeys:
        stops = stops_for([g for g in goals if g["journey_id"] == j["_id"]], [m for m in milestones if m["journey_id"] == j["_id"]])
        suggested = _suggest(stops, year, start_q)
        # Milestones reached before this year aren't part of it.
        keep = [s for s in stops if not (_date(s.get("completed_on")) and _date(s["completed_on"]).year < year)]
        cards.append({**_journey_card(j, linked), "milestones": [_milestone_card(s, year, suggested) for s in keep]})
    return {
        "vision": vision,
        "journeys": cards,
        "habits": [_habit_card(h) for h in habits],
        "start_quarter": start_q,
    }


# --- Setting it up -------------------------------------------------------------


class Placement(BaseModel):
    id: str | None = None  # An existing milestone; leave out for a new one.
    journey_id: str
    title: str | None = Field(default=None, max_length=120)
    quarter: int | None = Field(default=None, ge=1, le=4)

    @field_validator("title")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return " ".join((value or "").split()) or None


class Action(BaseModel):
    id: str | None = None  # An existing habit; leave out for a new one.
    journey_id: str
    title: str | None = Field(default=None, max_length=80)
    days: list[int] = Field(default_factory=list)

    @field_validator("title")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return " ".join((value or "").split()) or None

    @field_validator("days")
    @classmethod
    def valid_days(cls, value: list[int]) -> list[int]:
        if any(d not in range(7) for d in value):
            raise ValueError("Days must be 0 (Monday) to 6 (Sunday).")
        return sorted(set(value))


class PlanInput(BaseModel):
    focus_ids: list[str] = Field(default_factory=list, max_length=MAX_FOCUS)
    placements: list[Placement] = Field(default_factory=list, max_length=MAX_PLACEMENTS)
    actions: list[Action] = Field(default_factory=list, max_length=MAX_ACTIONS)
    monthly_checkin: bool = True
    weekly_question: bool = True


class DraftInput(PlanInput):
    step: int = Field(default=1, ge=1, le=3)


async def _plan(db, user_id, year: int) -> dict | None:
    return await db.year_plans.find_one({"owner_id": user_id, "year": year})


@router.get("/status")
async def plan_status(user: CurrentUser, today: Today, request: Request):
    """For the Today card and the Journeys button."""
    db = request.app.state.db
    year = plan_year(today)
    plan = await _plan(db, user["_id"], year)
    journeys = await db.journeys.count_documents({"owner_id": user["_id"], "status": "active"})
    state = "saved" if plan and plan.get("saved_at") else "draft" if plan and plan.get("draft") else "none"
    # The Today card: from November to March, or while a draft waits.
    suggest = journeys > 0 and state != "saved" and (today.month in (11, 12, 1, 2, 3) or state == "draft")
    return {"year": year, "state": state, "journeys": journeys, "suggest": suggest, "weekly_question": await weekly_question_on(db, user["_id"], today)}


@router.get("/setup")
async def setup(user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    year = plan_year(today)
    plan = await _plan(db, user["_id"], year)
    material = await _material(db, user, year, today)
    return {
        "year": year,
        "saved": bool(plan and plan.get("saved_at")),
        "focus_ids": [str(i) for i in (plan or {}).get("focus_ids", [])],
        "monthly_checkin": (plan or {}).get("monthly_checkin", True),
        "weekly_question": (plan or {}).get("weekly_question", True),
        "draft": (plan or {}).get("draft"),
        **material,
    }


@router.put("/draft")
async def save_draft(data: DraftInput, user: CurrentUser, today: Today, request: Request):
    """"Save and finish later": nothing changes in journeys or habits yet."""
    db = request.app.state.db
    year = plan_year(today)
    now = datetime.now(timezone.utc)
    await db.year_plans.update_one(
        {"owner_id": user["_id"], "year": year},
        {"$set": {"draft": data.model_dump(), "updated_at": now}, "$setOnInsert": {"created_at": now}},
        upsert=True,
    )
    return {"saved": True}


async def _owned_journeys(db, user: dict, ids: list[str]) -> dict:
    wanted = [object_id(i, "journey") for i in dict.fromkeys(ids)]
    found = {j["_id"]: j async for j in db.journeys.find({"_id": {"$in": wanted}, "owner_id": user["_id"]})} if wanted else {}
    if len(found) != len(wanted):
        raise HTTPException(status_code=404, detail="We couldn't find one of those journeys.")
    return found


async def _goal_for(db, user: dict, journey: dict, year: int, today: date):
    """New milestones join the journey's last open goal (or a new one)."""
    goals = ordered([g async for g in db.goals.find({"journey_id": journey["_id"], "owner_id": user["_id"]})])
    open_goals = [g for g in goals if not g.get("completed_on")]
    if open_goals:
        return open_goals[-1]
    return await add_goal(db, user, journey, f"My {year} milestones", today=today)


@router.post("")
async def save_plan(data: PlanInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    year = plan_year(today)
    if not data.focus_ids:
        raise HTTPException(status_code=422, detail="Choose at least one journey to focus on.")
    focus = await _owned_journeys(db, user, data.focus_ids)
    focus_order = [object_id(i, "journey") for i in dict.fromkeys(data.focus_ids)]
    others = [j["_id"] async for j in db.journeys.find({"owner_id": user["_id"], "status": {"$in": ["active", "paused"]}, "_id": {"$nin": focus_order}}).sort("created_at", 1)]

    dated = added = 0
    placed_ids = set()
    goals: dict = {}
    for p in data.placements:
        jid = object_id(p.journey_id, "journey")
        if jid not in focus:
            continue
        if p.id:
            m = await db.milestones.find_one({"_id": object_id(p.id, "milestone"), "owner_id": user["_id"], "journey_id": jid})
            if not m:
                raise HTTPException(status_code=404, detail="We couldn't find one of those milestones.")
            placed_ids.add(m["_id"])
            if p.quarter is None:
                continue
            changes = {"quarter": p.quarter, "quarter_year": year}
            due = _date(m.get("due_date"))
            if not m.get("completed_on") and (not due or due.year != year or quarter_of(due) != p.quarter):
                changes["due_date"] = iso(quarter_end(year, p.quarter))
            if m.get("quarter") != p.quarter or m.get("quarter_year") != year or "due_date" in changes:
                dated += 1
            await db.milestones.update_one({"_id": m["_id"]}, {"$set": changes})
        elif p.title and p.quarter:
            if len(p.title) < 2:
                raise HTTPException(status_code=422, detail="Give each new milestone a name.")
            if jid not in goals:
                goals[jid] = await _goal_for(db, user, focus[jid], year, today)
            goal = goals[jid]
            order = await db.milestones.count_documents({"goal_id": goal["_id"]})
            doc = {
                "owner_id": user["_id"], "journey_id": jid, "goal_id": goal["_id"], "title": p.title, "description": None,
                "due_date": iso(quarter_end(year, p.quarter)), "completed_on": None, "note": None, "on_timeline": False,
                "order": order, "quarter": p.quarter, "quarter_year": year, "created_at": datetime.now(timezone.utc),
            }
            doc["_id"] = (await db.milestones.insert_one(doc)).inserted_id
            placed_ids.add(doc["_id"])
            added += 1
            await record(db, user["_id"], "milestone_added", journey_id=jid, goal_id=goal["_id"], milestone_id=doc["_id"], data={"title": p.title})
    # Taken out of the year: the quarter goes, the milestone stays.
    await db.milestones.update_many(
        {"owner_id": user["_id"], "journey_id": {"$in": list(focus)}, "quarter_year": year, "_id": {"$nin": list(placed_ids)}},
        {"$set": {"quarter": None, "quarter_year": None}},
    )
    for p in data.placements:
        if p.id and p.quarter is None:
            await db.milestones.update_one({"_id": object_id(p.id, "milestone"), "owner_id": user["_id"]}, {"$set": {"quarter": None, "quarter_year": None}})

    new_habits = changed_habits = 0
    start = max(today, date(year, 1, 1))
    for a in data.actions:
        jid = object_id(a.journey_id, "journey")
        if jid not in focus:
            continue
        if a.id:
            habit = await db.habits.find_one({"_id": object_id(a.id, "habit"), "owner_id": user["_id"]})
            if not habit:
                raise HTTPException(status_code=404, detail="We couldn't find one of those habits.")
            same = habit.get("frequency") == "days" and habit.get("days", []) == a.days
            if a.days and not same and not (habit.get("frequency", "daily") == "daily" and len(a.days) == 7):
                await db.habits.update_one({"_id": habit["_id"]}, {"$set": {"frequency": "days", "days": a.days, "times_per_week": None}})
                changed_habits += 1
            continue
        if not a.title or len(a.title) < 2 or not a.days:
            raise HTTPException(status_code=422, detail="Give each new weekly action a name and at least one day.")
        await db.habits.insert_one(
            {
                "owner_id": user["_id"], "title": a.title, "description": None, "category": focus[jid].get("category"),
                "journey_id": jid, "frequency": "daily" if len(a.days) == 7 else "days", "days": [] if len(a.days) == 7 else a.days,
                "times_per_week": None, "reminder": None, "start_date": iso(start), "visibility": "private", "archived": False,
                "created_at": datetime.now(timezone.utc),
            }
        )
        new_habits += 1

    now = datetime.now(timezone.utc)
    existing = await _plan(db, user["_id"], year)
    await db.year_plans.update_one(
        {"owner_id": user["_id"], "year": year},
        {
            "$set": {
                "focus_ids": focus_order, "later_ids": others, "monthly_checkin": data.monthly_checkin,
                "weekly_question": data.weekly_question, "draft": None, "saved_at": now, "updated_at": now,
            },
            "$setOnInsert": {"created_at": now},
        },
        upsert=True,
    )
    if not (existing and existing.get("saved_at")):
        await record(db, user["_id"], "year_plan_saved", data={"year": year})
    return {"year": year, "new_habits": new_habits, "changed_habits": changed_habits, "milestones_dated": dated, "milestones_added": added, "later": len(others)}


# --- The plan page -------------------------------------------------------------


def _target(h: dict) -> int:
    frequency = h.get("frequency", "daily")
    if frequency == "days":
        return len(h.get("days", [])) or 1
    if frequency == "weekly":
        return h.get("times_per_week") or 1
    if frequency == "interval":
        return max(1, round(7 / (h.get("every_days") or 2)))
    return 7


async def active_plan(db, user_id, today: date) -> tuple[int, dict | None]:
    """The plan being lived: next year's once it's saved (from November),
    otherwise this year's, so November and December still show this year."""
    year = plan_year(today)
    plan = await _plan(db, user_id, year)
    if (not plan or not plan.get("saved_at")) and year != today.year:
        current = await _plan(db, user_id, today.year)
        if current and current.get("saved_at"):
            return today.year, current
    return year, plan if plan and plan.get("saved_at") else None


@router.get("")
async def my_plan(user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    year, plan = await active_plan(db, user["_id"], today)
    if not plan:
        return {"year": year, "saved": False}
    material = await _material(db, user, year, today)
    by_id = {j["id"]: j for j in material["journeys"]}
    focus = [by_id[str(i)] for i in plan.get("focus_ids", []) if str(i) in by_id]
    later = [{k: by_id[str(i)][k] for k in ("id", "title", "scene")} for i in plan.get("later_ids", []) if str(i) in by_id]
    for j in focus:
        j["milestones"] = [m for m in j["milestones"] if m["quarter"]]
        j["milestones"].sort(key=lambda m: (m["quarter"], m["due_date"] or ""))

    # This week, Monday to Sunday, from the habit tracker.
    monday = today - timedelta(days=today.weekday())
    week = [monday + timedelta(days=i) for i in range(7)]
    focus_ids = {j["id"] for j in focus}
    habits = [h async for h in db.habits.find({"owner_id": user["_id"], "archived": False, "journey_id": {"$in": [object_id(i, "journey") for i in focus_ids]}}).sort("created_at", 1)]
    ticks = await done_dates(db, [h["_id"] for h in habits], week[0], week[-1])
    groups, done, total = [], 0, 0
    for j in focus:
        rows = []
        for h in [h for h in habits if str(h["journey_id"]) == j["id"]]:
            # Monthly habits don't have a weekly number to hit.
            if h.get("paused") or h.get("frequency") == "monthly":
                continue
            target = _target(h)
            got = ticks.get(h["_id"], set())
            count = sum(1 for d in week if iso(d) in got)
            done += min(count, target)
            total += target
            rows.append(
                {
                    "id": str(h["_id"]), "title": h["title"], "target": target, "count": count,
                    "days": [{"date": iso(d), "done": iso(d) in got, "due": d <= today and not flexible(h) and scheduled_on(h, d)} for d in week],
                }
            )
        groups.append({"journey_id": j["id"], "title": j["title"], "scene": j["scene"], "habits": rows})

    q = current_quarter(year, today)
    q_end = quarter_end(year, q)
    started = today >= date(year, 1, 1)
    q_start = date(year, (q - 1) * 3 + 1, 1)
    in_q = [m for j in focus for m in j["milestones"] if m["quarter"] == q]
    checkin = next_checkin(year, today)
    month = checkin_month(year, today)
    done_checkin = await db.plan_checkins.find_one({"owner_id": user["_id"], "month": month}) if month else None
    closed = plan.get("closed_quarters", [])
    ready = q - 1 if started and q > 1 and (q - 1) not in closed and (today - q_start).days <= 31 else None
    return {
        "checkin_ready": month,
        "checkin_done": bool(done_checkin),
        "quarter_ready": ready,
        "year": year,
        "saved": True,
        "today": iso(today),
        "started": started,
        "week_number": min(52, (today - date(year, 1, 1)).days // 7 + 1) if started else None,
        "quarter": q,
        "quarter_end": iso(q_end),
        "weeks_left": max(0, (q_end - today).days // 7) if started else None,
        "weeks_in": max(0, (today - q_start).days // 7) if started else 0,
        "quarter_done": sum(1 for m in in_q if m["done"]),
        "quarter_total": len(in_q),
        "count_word": WORDS.get(len(focus), str(len(focus))),
        "vision": material["vision"],
        "journeys": focus,
        "later": later,
        "week": {"days": [iso(d) for d in week], "groups": groups, "done": done, "total": total},
        "monthly_checkin": plan.get("monthly_checkin", True),
        "weekly_question": plan.get("weekly_question", True),
        "next_checkin": iso(checkin),
        "checkin_month": (checkin.replace(day=1) - timedelta(days=1)).strftime("%B"),
    }


# --- Monthly check-in ------------------------------------------------------------

MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
ORDINAL = {1: "1st", 2: "2nd", 3: "3rd"}


def checkin_month(year: int, today: date) -> str | None:
    """The month a check-in looks back at: last month in the first week of a
    month, otherwise this month so far. None before the plan's year starts."""
    day = today.replace(day=1) - timedelta(days=1) if today.day <= 7 else today
    if day.year < year or today < date(year, 1, 1):
        return None
    if day.year > year:
        day = date(year, 12, 1)
    return f"{day:%Y-%m}"


def _month_window(month: str, today: date) -> tuple[date, date]:
    y, m = int(month[:4]), int(month[5:])
    start = date(y, m, 1)
    end = (date(y + (m == 12), m % 12 + 1, 1) - timedelta(days=1))
    return start, min(end, today)


def _scheduled(h: dict, start: date, end: date) -> int:
    begin = max(start, _date(h.get("start_date")) or start)
    if begin > end:
        return 0
    days = (end - begin).days + 1
    if h.get("frequency") == "weekly":
        return max(1, round((h.get("times_per_week") or 1) * days / 7))
    if flexible(h):  # N times a month, any days.
        return max(1, round((h.get("times_per_month") or 1) * days / 30.4))
    return sum(1 for i in range(days) if scheduled_on({**h, "paused": False}, begin + timedelta(days=i)))


async def _focus_habits(db, user_id, plan: dict) -> list[dict]:
    ids = plan.get("focus_ids", [])
    return [h async for h in db.habits.find({"owner_id": user_id, "archived": False, "journey_id": {"$in": ids}}).sort("created_at", 1)] if ids else []


def _lighter_day(h: dict, ticks: set) -> int | None:
    """For "make it lighter": the scheduled day ticked least often."""
    days = h.get("days", [])
    if h.get("frequency") != "days" or len(days) < 2:
        return None
    counts = {d: sum(1 for t in ticks if date.fromisoformat(t).weekday() == d) for d in days}
    return min(days, key=lambda d: (counts[d], -d))


async def _checkin_facts(db, user: dict, year: int, plan: dict, month: str, today: date) -> dict:
    start, end = _month_window(month, today)
    habits = await _focus_habits(db, user["_id"], plan)
    ticks = await done_dates(db, [h["_id"] for h in habits], start, end)
    rows = []
    for h in habits:
        target = _scheduled(h, start, end)
        got = ticks.get(h["_id"], set())
        rows.append({"habit": h, "target": target, "done": min(len(got), target) if target else len(got), "ticks": got})
    done = sum(r["done"] for r in rows)
    target = sum(r["target"] for r in rows)
    # Whole weeks (Monday to Sunday) inside the month, and how many were on track.
    weeks = on_track = 0
    monday = start + timedelta(days=(7 - start.weekday()) % 7)
    while monday + timedelta(days=6) <= end:
        sunday = monday + timedelta(days=6)
        want = sum(_scheduled(r["habit"], monday, sunday) for r in rows)
        got = sum(min(sum(1 for t in r["ticks"] if iso(monday) <= t <= iso(sunday)), _scheduled(r["habit"], monday, sunday)) for r in rows)
        weeks += 1
        on_track += 1 if want and got >= 0.8 * want else 0
        monday += timedelta(days=7)
    showed = len({t for r in rows for t in r["ticks"]})
    focus = plan.get("focus_ids", [])
    reached = [m async for m in db.milestones.find({"owner_id": user["_id"], "journey_id": {"$in": focus}, "completed_on": {"$gte": iso(start), "$lte": iso(end)}})] if focus else []
    return {"rows": rows, "done": done, "target": target, "weeks": weeks, "on_track": on_track, "showed": showed, "reached": reached, "start": start, "end": end}


def _summary(facts: dict, month_name: str, quarter: dict) -> str:
    rated = [r for r in facts["rows"] if r["target"] >= 2]
    parts = []
    if rated:
        best = max(rated, key=lambda r: r["done"] / r["target"])
        worst = min(rated, key=lambda r: r["done"] / r["target"])
        if best["done"] / best["target"] >= 0.7:
            parts.append(f"Your {best['habit']['title']} held strong ({best['done']} of {best['target']}).")
        if worst is not best and worst["done"] / worst["target"] < 0.6:
            parts.append(f"{worst['habit']['title']} slipped ({worst['done']} of {worst['target']}).")
    elif not facts["rows"]:
        parts.append(f"No weekly actions in {month_name} yet.")
    if quarter["total"]:
        parts.append(f"{quarter['done']} of {quarter['total']} Q{quarter['q']} {'milestone' if quarter['total'] == 1 else 'milestones'} reached, with {quarter['weeks_left']} {'week' if quarter['weeks_left'] == 1 else 'weeks'} left in Q{quarter['q']}.")
    return " ".join(parts) or f"A quiet {month_name}. One small step a week is enough to get going again."


async def _focus_cards(db, user: dict, year: int, plan: dict, today: date) -> tuple[list[dict], list[dict]]:
    material = await _material(db, user, year, today)
    by_id = {j["id"]: j for j in material["journeys"]}
    focus = [by_id[str(i)] for i in plan.get("focus_ids", []) if str(i) in by_id]
    later = [by_id[str(i)] for i in plan.get("later_ids", []) if str(i) in by_id]
    return focus, later


class Adjustment(BaseModel):
    kind: str = Field(pattern=r"^(lighter|move|bring|add_action)$")
    id: str | None = None


class CheckinInput(BaseModel):
    month: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")
    worked: str | None = Field(default=None, max_length=2000)
    blocked: str | None = Field(default=None, max_length=2000)
    adjustments: list[Adjustment] = Field(default_factory=list, max_length=10)

    @field_validator("worked", "blocked")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


@router.get("/checkin")
async def get_checkin(user: CurrentUser, today: Today, request: Request, month: str | None = None):
    db = request.app.state.db
    year, plan = await active_plan(db, user["_id"], today)
    if not plan:
        raise HTTPException(status_code=404, detail="Save your plan first.")
    month = month if month and re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month) and month <= f"{today:%Y-%m}" and month.startswith(str(year)) else checkin_month(year, today)
    if not month:
        return {"year": year, "available": False, "first": iso(first_saturday(year, 2))}
    facts = await _checkin_facts(db, user, year, plan, month, today)
    m = int(month[5:])
    month_name = MONTH_NAMES[m - 1]
    focus, later = await _focus_cards(db, user, year, plan, today)
    q = current_quarter(year, today)
    q_ms = [{**ms, "scene": j["scene"]} for j in focus for ms in j["milestones"] if ms["quarter"] == q]
    q_end = quarter_end(year, q)
    quarter = {"q": q, "done": sum(1 for x in q_ms if x["done"]), "total": len(q_ms), "weeks_left": max(0, (q_end - today).days // 7)}

    offers = []
    rated = [r for r in facts["rows"] if r["target"] >= 2 and r["done"] / r["target"] < 0.6]
    for r in sorted(rated, key=lambda r: r["done"] / r["target"])[:1]:
        drop = _lighter_day(r["habit"], r["ticks"])
        if drop is not None:
            n = len(r["habit"]["days"])
            offers.append({"kind": "lighter", "id": str(r["habit"]["_id"]), "title": f"Make {r['habit']['title']} lighter", "detail": f"{n} days → {n - 1} a week (no more {DAY_NAMES[drop]}s)"})
    if q < 4:
        for x in [x for x in q_ms if not x["done"]][:2]:
            offers.append({"kind": "move", "id": x["id"], "title": f"Move \u201c{x['title']}\u201d to Q{q + 1}", "detail": "If it needs more time"})
    for j in later[:2]:
        n = len(focus) + 1
        offers.append({"kind": "bring", "id": j["id"], "title": f"Bring {j['title']} into the plan", "detail": f"It would become your {ORDINAL.get(n, f'{n}th')} focus journey"})
    offers.append({"kind": "add_action", "id": None, "title": "Add a weekly action", "detail": "For any focus journey"})

    saved = await db.plan_checkins.find_one({"owner_id": user["_id"], "month": month})
    next_month = MONTH_NAMES[m % 12]
    reached = facts["reached"]
    return {
        "year": year,
        "available": True,
        "month": month,
        "month_name": month_name,
        "next_month": next_month,
        "today": iso(today),
        "tiles": {
            "actions": {"done": facts["done"], "target": facts["target"]},
            "milestones": {"count": len(reached), "titles": [x["title"] for x in reached][:3]},
            "weeks": {"on_track": facts["on_track"], "total": facts["weeks"]},
            "showed_up": facts["showed"],
        },
        "summary": _summary(facts, month_name, quarter),
        "quarter": {**quarter, "milestones": [{k: x[k] for k in ("id", "title", "scene", "done", "due_date")} for x in q_ms]},
        "offers": offers,
        "saved": {"worked": saved.get("worked"), "blocked": saved.get("blocked"), "adjustments": saved.get("adjustments", []), "saved_at": saved["created_at"]} if saved else None,
    }


@router.post("/checkin")
async def save_checkin(data: CheckinInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    year, plan = await active_plan(db, user["_id"], today)
    if not plan:
        raise HTTPException(status_code=404, detail="Save your plan first.")
    if not data.month.startswith(str(year)) or data.month > f"{today:%Y-%m}":
        raise HTTPException(status_code=422, detail="Check in on a month of this year's plan that has started.")
    q = current_quarter(year, today)
    changed = 0
    applied = []
    for adj in data.adjustments:
        if adj.kind == "lighter" and adj.id:
            habit = await db.habits.find_one({"_id": object_id(adj.id, "habit"), "owner_id": user["_id"]})
            if not habit:
                raise HTTPException(status_code=404, detail="We couldn't find that habit.")
            start, end = _month_window(data.month, today)
            ticks = (await done_dates(db, [habit["_id"]], start, end)).get(habit["_id"], set())
            drop = _lighter_day(habit, ticks)
            if drop is not None:
                await db.habits.update_one({"_id": habit["_id"]}, {"$set": {"days": [d for d in habit["days"] if d != drop]}})
                changed += 1
                applied.append({"kind": "lighter", "id": adj.id, "dropped": drop})
        elif adj.kind == "move" and adj.id and q < 4:
            ms = await db.milestones.find_one({"_id": object_id(adj.id, "milestone"), "owner_id": user["_id"], "completed_on": None})
            if ms:
                await db.milestones.update_one({"_id": ms["_id"]}, {"$set": {"quarter": q + 1, "quarter_year": year, "due_date": iso(quarter_end(year, q + 1))}})
                applied.append({"kind": "move", "id": adj.id, "to": q + 1})
        elif adj.kind == "bring" and adj.id:
            jid = object_id(adj.id, "journey")
            if jid in plan.get("later_ids", []):
                plan["later_ids"] = [i for i in plan["later_ids"] if i != jid]
                plan["focus_ids"] = [*plan.get("focus_ids", []), jid]
                await db.year_plans.update_one({"_id": plan["_id"]}, {"$set": {"later_ids": plan["later_ids"], "focus_ids": plan["focus_ids"]}})
                applied.append({"kind": "bring", "id": adj.id})
        elif adj.kind == "add_action":
            applied.append({"kind": "add_action"})
    now = datetime.now(timezone.utc)
    await db.plan_checkins.update_one(
        {"owner_id": user["_id"], "month": data.month},
        {"$set": {"year": year, "worked": data.worked, "blocked": data.blocked, "adjustments": applied, "date": iso(today), "updated_at": now}, "$setOnInsert": {"created_at": now}},
        upsert=True,
    )
    return {"month": data.month, "changed_habits": changed, "applied": applied}


# --- End of quarter ----------------------------------------------------------------


class CloseInput(BaseModel):
    carry: list[str] = Field(default_factory=list, max_length=60)


def _quarter_start(year: int, q: int) -> date:
    return date(year, (q - 1) * 3 + 1, 1)


@router.get("/quarter")
async def quarter_review(user: CurrentUser, today: Today, request: Request, q: int | None = None):
    db = request.app.state.db
    year, plan = await active_plan(db, user["_id"], today)
    if not plan:
        raise HTTPException(status_code=404, detail="Save your plan first.")
    now_q = current_quarter(year, today)
    closed = plan.get("closed_quarters", [])
    if q is None or not 1 <= q <= 4:
        q = now_q - 1 if now_q > 1 and (now_q - 1) not in closed and (today - _quarter_start(year, now_q)).days <= 31 else now_q
    start, end = _quarter_start(year, q), quarter_end(year, q)
    focus, _ = await _focus_cards(db, user, year, plan, today)
    reached, open_ = [], []
    for j in focus:
        for ms in j["milestones"]:
            if ms["quarter"] != q:
                continue
            row = {"id": ms["id"], "title": ms["title"], "scene": j["scene"], "journey": j["title"], "due_date": ms["due_date"], "completed_on": ms["completed_on"]}
            if ms["done"]:
                due = _date(ms["due_date"]) or end
                done_on = _date(ms["completed_on"])
                row["weeks_early"] = max(0, (due - done_on).days // 7) if done_on else 0
                reached.append(row)
            else:
                open_.append(row)
    habits = await _focus_habits(db, user["_id"], plan)
    ticks = await done_dates(db, [h["_id"] for h in habits], start, min(end, today))
    nxt = q + 1 if q < 4 else None
    up_next = []
    if nxt:
        for j in focus:
            for ms in j["milestones"]:
                if ms["quarter"] == nxt and not ms["done"]:
                    up_next.append({"id": ms["id"], "title": ms["title"], "scene": j["scene"], "carried": ms["carried"]})
    return {
        "year": year,
        "quarter": q,
        "ended": today > end,
        "closed": q in closed,
        "reached": reached,
        "open": open_,
        "actions_done": sum(len(t) for t in ticks.values()),
        "next": nxt,
        "up_next": up_next,
    }


@router.post("/quarter/{q}/close")
async def close_quarter(q: int, data: CloseInput, user: CurrentUser, today: Today, request: Request):
    """"Start Q2": carry what wasn't reached, and mark the quarter done."""
    db = request.app.state.db
    if not 1 <= q <= 4:
        raise HTTPException(status_code=404, detail="We couldn't find that quarter.")
    year, plan = await active_plan(db, user["_id"], today)
    if not plan:
        raise HTTPException(status_code=404, detail="Save your plan first.")
    carried = 0
    if q < 4:
        for raw in dict.fromkeys(data.carry):
            ms = await db.milestones.find_one({"_id": object_id(raw, "milestone"), "owner_id": user["_id"], "quarter": q, "quarter_year": year, "completed_on": None})
            if ms:
                await db.milestones.update_one({"_id": ms["_id"]}, {"$set": {"quarter": q + 1, "due_date": iso(quarter_end(year, q + 1)), "carried_from": q}})
                carried += 1
    closed = sorted({*plan.get("closed_quarters", []), q})
    await db.year_plans.update_one({"_id": plan["_id"]}, {"$set": {"closed_quarters": closed}})
    return {"quarter": q, "carried": carried}


# --- Weekly plan question (Step 38) -------------------------------------------
#
# "Weekly plan question: added to your Sunday reflection" (PlanWeekly.html).
# On Sunday the member looks at last week's weekly goals, this quarter's open
# milestones and their weekly actions, then answers "What would make next week
# a win?". Answers (and unfinished goals they carry over) become next week's
# weekly goals, which the habit tracker shows and ticks.

WEEK_ANSWERS = 3


def plan_week_start(today: date) -> date:
    """Monday plans the week it starts; any other day plans the next one."""
    monday = today - timedelta(days=today.weekday())
    return monday if today.weekday() == 0 else monday + timedelta(days=7)


def _week_label(monday: date) -> str:
    sunday = monday + timedelta(days=6)
    if monday.month == sunday.month:
        return f"{monday.day}–{sunday.day} {MONTH_NAMES[monday.month - 1]}"
    return f"{monday.day} {MONTH_NAMES[monday.month - 1][:3]} – {sunday.day} {MONTH_NAMES[sunday.month - 1][:3]}"


async def weekly_question_on(db, user_id, today: date) -> bool:
    _, plan = await active_plan(db, user_id, today)
    return bool(plan and plan.get("weekly_question", True))


async def _goals(db, user_id, monday: date) -> list[dict]:
    return [g async for g in db.weekly_goals.find({"owner_id": user_id, "week_start": iso(monday)}).sort("created_at", 1)]


@router.get("/week")
async def plan_week(user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    year, plan = await active_plan(db, user["_id"], today)
    if not plan:
        return {"available": False, "reason": "no_plan"}
    if not plan.get("weekly_question", True):
        return {"available": False, "reason": "off"}
    monday = plan_week_start(today)
    last_monday = monday - timedelta(days=7)
    material, last, planned, saved = await asyncio.gather(
        _material(db, user, year, today),
        _goals(db, user["_id"], last_monday),
        _goals(db, user["_id"], monday),
        db.plan_weeks.find_one({"owner_id": user["_id"], "week_start": iso(monday)}),
    )
    by_id = {j["id"]: j for j in material["journeys"]}
    q = current_quarter(year, monday) if monday.year == year else 4
    journeys = []
    for i in plan.get("focus_ids", []):
        j = by_id.get(str(i))
        if not j:
            continue
        open_stops = [m for m in j["milestones"] if m["quarter"] == q and not m["done"]]
        open_stops.sort(key=lambda m: m["due_date"] or "")
        actions = [{"title": h["title"], "schedule": h["schedule"]} for h in material["habits"] if h["journey_id"] == j["id"]]
        journeys.append({"id": j["id"], "title": j["title"], "scene": j["scene"], "milestones": [{"title": m["title"], "due_date": m["due_date"]} for m in open_stops], "actions": actions})
    return {
        "available": True,
        "week_start": iso(monday),
        "week_label": _week_label(monday),
        "this_week": monday <= today,
        "quarter": q,
        "journeys": journeys,
        "last_week": [{"id": str(g["_id"]), "title": g["title"], "done": g.get("done", False)} for g in last],
        "planned": [{"id": str(g["_id"]), "title": g["title"], "done": g.get("done", False)} for g in planned],
        "saved": saved is not None,
    }


class WeekInput(BaseModel):
    week_start: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    answers: list[str] = Field(default_factory=list, max_length=WEEK_ANSWERS)
    carry: list[str] = Field(default_factory=list, max_length=12)

    @field_validator("answers")
    @classmethod
    def tidy(cls, values: list[str]) -> list[str]:
        out = []
        for value in values:
            value = " ".join(value.split())
            if not value:
                continue
            if len(value) < 2 or len(value) > 80:
                raise ValueError("Keep each answer between 2 and 80 characters.")
            out.append(value)
        return out


@router.post("/week")
async def save_plan_week(data: WeekInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    if not await weekly_question_on(db, user["_id"], today):
        raise HTTPException(status_code=409, detail="Weekly planning is off in your year plan.")
    monday = plan_week_start(today)
    if data.week_start != iso(monday):
        raise HTTPException(status_code=409, detail="This page is out of date. Refresh to plan the right week.")
    last = {str(g["_id"]): g for g in await _goals(db, user["_id"], monday - timedelta(days=7))}
    carried = [last[i]["title"] for i in data.carry if i in last and not last[i].get("done")]
    existing = await _goals(db, user["_id"], monday)
    seen = {g["title"].lower() for g in existing}
    room = 12 - len(existing)
    now = datetime.now(timezone.utc)
    added = 0
    for title in carried + data.answers:
        if title.lower() in seen or added >= room:
            continue
        seen.add(title.lower())
        await db.weekly_goals.insert_one({"owner_id": user["_id"], "week_start": iso(monday), "title": title, "done": False, "created_at": now})
        added += 1
    await db.plan_weeks.update_one(
        {"owner_id": user["_id"], "week_start": iso(monday)},
        {"$set": {"answers": data.answers, "carried": len(carried), "saved_at": now}, "$setOnInsert": {"owner_id": user["_id"], "week_start": iso(monday)}},
        upsert=True,
    )
    return await plan_week(user, today, request)
