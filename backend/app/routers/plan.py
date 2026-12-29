"""Year plan (BUILD-PLAN Phase 8): choose 2 or 3 focus journeys, give their
milestones a quarter, and plan the weekly actions that get you there.

Nothing here is new progress data. The plan reuses journeys, milestones and
habits: milestones get a quarter ("quarter" and "quarter_year"), weekly
actions are ordinary habits, and "This week" reads the habit tracker. The
only new collection is `year_plans`: the focus and "later this year"
journeys, the two review switches, and a draft while the plan is being set up.
"""

import re
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.routers.habits import done_dates, scheduled_on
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
        "reminder": h.get("reminder"),
        "schedule": schedule_label(h) if h.get("frequency") in ("days", "weekly") else "Every day",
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
    return {"year": year, "state": state, "journeys": journeys, "suggest": suggest}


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
    return 7


@router.get("")
async def my_plan(user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    year = plan_year(today)
    plan = await _plan(db, user["_id"], year)
    if not plan or not plan.get("saved_at"):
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
            if h.get("paused"):
                continue
            target = _target(h)
            got = ticks.get(h["_id"], set())
            count = sum(1 for d in week if iso(d) in got)
            done += min(count, target)
            total += target
            rows.append(
                {
                    "id": str(h["_id"]), "title": h["title"], "target": target, "count": count,
                    "days": [{"date": iso(d), "done": iso(d) in got, "due": d <= today and h.get("frequency") != "weekly" and scheduled_on(h, d)} for d in week],
                }
            )
        groups.append({"journey_id": j["id"], "title": j["title"], "scene": j["scene"], "habits": rows})

    q = current_quarter(year, today)
    q_end = quarter_end(year, q)
    started = today >= date(year, 1, 1)
    q_start = date(year, (q - 1) * 3 + 1, 1)
    in_q = [m for j in focus for m in j["milestones"] if m["quarter"] == q]
    checkin = next_checkin(year, today)
    return {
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
        "next_checkin": iso(checkin),
        "checkin_month": (checkin.replace(day=1) - timedelta(days=1)).strftime("%B"),
    }
