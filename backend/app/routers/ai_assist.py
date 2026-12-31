"""Becoming AI inside the rest of the app (screens/09-becoming-ai).

- Journey draft (AIJourneyCreate): a whole journey the member edits before saving.
- Journey suggestions (AIGoalHabit): goals and habits for one journey.
- Vision assistant (AIVisionAssist): help with one aspiration on a board.
- Journal reflection (AIReflection): one entry, shared only for that request.
- Today note: one short line a day for the Today screen.

The model never writes to the database. Everything comes back as a draft or
a suggestion, and the app creates what the member accepts through the normal
endpoints. Each request counts towards the daily limit, except the Today
note, which is written at most once a day.
"""

import re
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field, field_validator

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.routers.ai import FAILED, _check_limit, _require_consent, burst, call_model, record_use
from app.routers.ai_memory import remember
from app.services.ai_context import build
from app.services.days import Today, iso
from app.services.owned import object_id

router = APIRouter(prefix="/api/ai/assist", tags=["Becoming AI"])

DAY_NAMES = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"]
DISCLAIMER_RULES = """- Be warm, practical and realistic. Plain British English. No emoji.
- Never shame anyone. Small, doable steps beat big plans.
- You are not a doctor, therapist, lawyer or financial adviser. Don't give medical, psychological, legal or financial advice, and never guess sensitive things about the person.
- Only use what's given here. Never invent progress, numbers or achievements."""


def _now():
    return datetime.now(timezone.utc)


def _clean(value, limit: int) -> str:
    return " ".join(str(value or "").split())[:limit]


def _first_name(user: dict) -> str:
    return (user.get("name") or "there").split(" ")[0]


def _future(value, today: date, latest: date | None = None) -> str | None:
    """A date after today (and not absurdly far away), or nothing."""
    try:
        day = date.fromisoformat(str(value or "").strip()[:10])
    except ValueError:
        return None
    if day <= today or day > (latest or today + timedelta(days=3 * 365)):
        return None
    return iso(day)


HABIT_FIELDS = {
    "title": {"type": "string"},
    "detail": {"type": "string"},
    "frequency": {"type": "string", "enum": ["daily", "weekdays", "one_day", "times_per_week"]},
    "day": {"type": "string", "enum": DAY_NAMES},
    "times": {"type": "integer"},
    "minutes": {"type": "integer"},
}

HABIT_RULE = """For each habit: "frequency" is daily, weekdays, one_day (set "day", like saturday) or times_per_week (set "times", 1 to 6). "minutes" is how long it takes, if that helps."""


def _habit(raw) -> dict | None:
    """A habit suggestion in the shape POST /api/habits takes, plus a label."""
    if not isinstance(raw, dict):
        return None
    title = _clean(raw.get("title"), 80)
    if len(title) < 2:
        return None
    habit = {"id": uuid.uuid4().hex[:10], "title": title, "detail": _clean(raw.get("detail"), 200), "frequency": "daily", "days": [], "times_per_week": None}
    frequency = raw.get("frequency")
    if frequency == "weekdays":
        habit.update(frequency="days", days=[0, 1, 2, 3, 4], label="Weekdays")
    elif frequency == "one_day" and raw.get("day") in DAY_NAMES:
        day = DAY_NAMES.index(raw["day"])
        habit.update(frequency="days", days=[day], label=raw["day"].capitalize() + "s")
    elif frequency == "times_per_week":
        times = raw.get("times") if isinstance(raw.get("times"), int) else 3
        times = min(max(times, 1), 6)
        habit.update(frequency="weekly", times_per_week=times, label=f"{times} times a week" if times > 1 else "Once a week")
    else:
        habit["label"] = "Daily"
    minutes = raw.get("minutes")
    if isinstance(minutes, int) and 0 < minutes <= 240:
        habit["label"] += f" · {minutes} min"
    return habit


def _goal(raw, today: date, *, milestones: int = 3) -> dict | None:
    if not isinstance(raw, dict):
        return None
    title = _clean(raw.get("title"), 120)
    if len(title) < 2:
        return None
    steps = [_clean(m, 120) for m in (raw.get("milestones") or []) if _clean(m, 120)]
    return {
        "id": uuid.uuid4().hex[:10],
        "title": title,
        "detail": _clean(raw.get("detail"), 200),
        "deadline": _future(raw.get("deadline"), today),
        "milestones": steps[:milestones],
    }


async def _ready(db, user, today: date) -> dict:
    """Consent first, then the daily limit."""
    mine = await _require_consent(db, user)
    await _check_limit(db, user, today)
    return mine


# ---------- journey draft (AIJourneyCreate) ----------


class DraftInput(BaseModel):
    text: str = Field(max_length=1000)
    time_per_week: Literal["1-2", "3-5", "6-8", "9+"] = "3-5"
    level: Literal["new", "basics", "some", "experienced"] = "basics"
    target: Literal["3", "6", "12"] = "6"
    ideas: list[str] = Field(default_factory=list, max_length=8)

    @field_validator("text")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 3:
            raise ValueError("Tell Becoming AI what you want to become.")
        return value

    @field_validator("ideas")
    @classmethod
    def tidy_ideas(cls, value: list[str]) -> list[str]:
        return [" ".join(v.split())[:160] for v in value if v.strip()]


DRAFT_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "description": {"type": "string"},
        "category": {"type": "string", "enum": list(CATEGORIES)},
        "goals": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "deadline": {"type": "string"},
                    "milestones": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {"title": {"type": "string"}, "due_date": {"type": "string"}, "steps": {"type": "string"}},
                            "required": ["title"],
                        },
                    },
                },
                "required": ["title", "milestones"],
            },
        },
        "habits": {"type": "array", "items": {"type": "object", "properties": HABIT_FIELDS, "required": ["title", "frequency"]}},
        "learning": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["title", "description", "category", "goals", "habits", "learning"],
}

LEVELS = {"new": "completely new to this", "basics": "knows some basics", "some": "has some experience", "experienced": "already experienced"}
HOURS = {"1-2": "1 to 2 hours", "3-5": "3 to 5 hours", "6-8": "6 to 8 hours", "9+": "9 or more hours"}

DRAFT_SYSTEM = """You are Becoming AI, the growth companion inside Becoming. Draft one journey for {name}: a direction they're growing in, broken into goals, milestones and habits. They will edit it before anything is saved.

Today is {today}. The journey starts today and should finish by about {target_day} ({months} months).
{name} has {hours} a week and is {level}.

{rules}
- Fit the plan to the time they have. Fewer, clearer goals are better.

What {name} has allowed you to see:
{context}

The draft:
- title: "Become …", "Build …" or similar, under 60 characters.
- description: 1 to 2 sentences in their words, under 240 characters.
- category: the closest one.
- goals: 2 or 3 outcomes, each with a realistic "deadline" (YYYY-MM-DD between today and {target_day}).
- Each goal has 1 to 3 milestones: a short title, a "due_date" (YYYY-MM-DD, in order, by the goal's deadline) and "steps": a few comma-separated steps, under 100 characters.
- habits: 2 or 3 small habits that move the journey forward. Don't repeat habits they already have. {habit_rule}
- learning: 2 or 3 short learning ideas (a resource type, a practice or a community), under 80 characters each. Don't name paid products."""


def _months_from(today: date, months: int) -> date:
    month = today.month - 1 + months
    year = today.year + month // 12
    month = month % 12 + 1
    day = min(today.day, 28)
    return date(year, month, day)


@router.post("/journey-draft", dependencies=[Depends(burst)])
async def journey_draft(data: DraftInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    mine = await _ready(db, user, today)
    ctx = await build(db, user, mine["permissions"], today)
    months = int(data.target)
    target_day = _months_from(today, months)
    system = DRAFT_SYSTEM.format(
        name=_first_name(user), today=f"{today:%A} {iso(today)}", target_day=iso(target_day), months=months,
        hours=HOURS[data.time_per_week], level=LEVELS[data.level], rules=DISCLAIMER_RULES, context=ctx.text(), habit_rule=HABIT_RULE,
    )
    ask = f"What I want to become: {data.text}"
    if data.ideas:
        ask += "\nIdeas I'd like included:\n" + "\n".join(f"- {idea}" for idea in data.ideas)
    result = await call_model(system, [{"role": "user", "text": ask}], DRAFT_SCHEMA)

    title = _clean(result.get("title"), 120)
    if len(title) < 3:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, FAILED)
    latest = target_day + timedelta(days=31)
    goals = []
    for raw in (result.get("goals") or [])[:4]:
        if not isinstance(raw, dict) or len(_clean(raw.get("title"), 120)) < 2:
            continue
        stops = []
        for m in (raw.get("milestones") or [])[:4]:
            if isinstance(m, dict) and len(_clean(m.get("title"), 120)) >= 2:
                stops.append({"title": _clean(m["title"], 120), "due_date": _future(m.get("due_date"), today, latest), "steps": _clean(m.get("steps"), 200)})
        goals.append({"title": _clean(raw["title"], 120), "deadline": _future(raw.get("deadline"), today, latest), "milestones": stops})
    category = result.get("category") if result.get("category") in CATEGORIES else None
    await record_use(db, user["_id"], today)
    return {
        "draft": {
            "title": title,
            "description": _clean(result.get("description"), 400),
            "category": category,
            "start_date": iso(today),
            "target_date": iso(target_day),
            "goals": goals,
            "habits": [h for h in (_habit(raw) for raw in (result.get("habits") or [])[:4]) if h],
            "learning": [_clean(item, 120) for item in (result.get("learning") or [])[:4] if _clean(item, 120)],
        },
        "using": ctx.using(),
    }


# ---------- suggestions for one journey (AIGoalHabit) ----------


class SuggestInput(BaseModel):
    text: str | None = Field(default=None, max_length=500)
    only: Literal["both", "habits"] = "both"


SUGGEST_SCHEMA = {
    "type": "object",
    "properties": {
        "intro": {"type": "string"},
        "goals": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "title": {"type": "string"},
                    "detail": {"type": "string"},
                    "deadline": {"type": "string"},
                    "milestones": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["title"],
            },
        },
        "habits": {"type": "array", "items": {"type": "object", "properties": HABIT_FIELDS, "required": ["title", "frequency"]}},
    },
    "required": ["intro", "goals", "habits"],
}

SUGGEST_SYSTEM = """You are Becoming AI, the growth companion inside Becoming. {name} asked for help with one journey and shared it with you.

Today is {today}.

{rules}

The journey {name} asked about:
{journey}

Background only (other things {name} allowed you to see; use it to fit their time and style, never as a topic):
{context}

What to return:
- Every goal and habit must move "{journey_title}" forward. Never suggest anything for their other journeys or habits.
- intro: 1 to 2 sentences on what would help most, using what you can see. Under 240 characters.
- {what}
- goals: realistic outcomes, each with a "detail" (why it fits, under 120 characters), a "deadline" (YYYY-MM-DD after today) and up to 2 short "milestones".
- habits: small and specific, each with a "detail" under 120 characters. {habit_rule}
- Never suggest something they already have."""


async def _journey_summary(db, user, journey: dict, today: date) -> str:
    goals = [g async for g in db.goals.find({"owner_id": user["_id"], "journey_id": journey["_id"]})]
    milestones = [m async for m in db.milestones.find({"owner_id": user["_id"], "journey_id": journey["_id"]})]
    habits = [h async for h in db.habits.find({"owner_id": user["_id"], "journey_id": journey["_id"], "archived": False})]
    lines = [f'Journey "{journey["title"]}" ({CATEGORIES.get(journey.get("category"), "")}), {journey.get("status", "active").replace("_", " ")}']
    if journey.get("description"):
        lines.append(f"About it: {_clean(journey['description'], 300)}")
    target = journey.get("target_date") or journey.get("target_month")
    if target:
        lines.append(f"Aiming for {target}")
    for goal in goals[:8]:
        stops = [m for m in milestones if m.get("goal_id") == goal["_id"]]
        done = sum(1 for m in stops if m.get("completed_on"))
        state = "completed" if goal.get("completed_on") else "in progress"
        line = f'Goal "{goal["title"]}", {state}'
        if goal.get("deadline"):
            line += f", deadline {goal['deadline']}"
        if stops:
            line += f", {done} of {len(stops)} milestones done"
        lines.append(line)
    for habit in habits[:8]:
        lines.append(f'Habit "{habit["title"]}"')
    if not goals:
        lines.append("No goals yet.")
    return "\n".join(lines)


@router.post("/journeys/{journey_id}/suggest", dependencies=[Depends(burst)])
async def suggest_for_journey(journey_id: str, data: SuggestInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    journey = await db.journeys.find_one({"_id": object_id(journey_id, "journey"), "owner_id": user["_id"]})
    if not journey:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that journey.")
    mine = await _ready(db, user, today)
    ctx = await build(db, user, mine["permissions"], today)
    what = (
        "Suggest 2 or 3 habits only. Leave goals empty."
        if data.only == "habits"
        else "Suggest 2 or 3 goals and 1 or 2 supporting habits."
    )
    system = SUGGEST_SYSTEM.format(
        name=_first_name(user), today=f"{today:%A} {iso(today)}", rules=DISCLAIMER_RULES,
        journey=await _journey_summary(db, user, journey, today), journey_title=journey["title"], context=ctx.text(), what=what, habit_rule=HABIT_RULE,
    )
    ask = data.text or (
        f'Suggest habits for my journey "{journey["title"]}".' if data.only == "habits" else f'Suggest realistic goals and habits for my journey "{journey["title"]}".'
    )
    result = await call_model(system, [{"role": "user", "text": ask}], SUGGEST_SCHEMA)
    goals = [] if data.only == "habits" else [g for g in (_goal(raw, today, milestones=2) for raw in (result.get("goals") or [])[:3]) if g]
    habits = [h for h in (_habit(raw) for raw in (result.get("habits") or [])[:3]) if h]
    if not goals and not habits:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, FAILED)
    await record_use(db, user["_id"], today)
    return {"ask": ask, "intro": _clean(result.get("intro"), 400), "goals": goals, "habits": habits, "journey": {"id": journey_id, "title": journey["title"], "category": journey.get("category")}}


# ---------- build my system, for one goal (Step 52) ----------


class SystemInput(BaseModel):
    text: str | None = Field(default=None, max_length=500)
    time: Literal["15", "30", "60", "90"] = "30"

    @field_validator("text")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return " ".join((value or "").split()) or None


SYSTEM_SCHEMA = {
    "type": "object",
    "properties": {
        "intro": {"type": "string"},
        "habits": {
            "type": "array",
            "items": {"type": "object", "properties": {**HABIT_FIELDS, "reminder": {"type": "string"}}, "required": ["title", "frequency"]},
        },
        "tasks": {
            "type": "array",
            "items": {"type": "object", "properties": {"title": {"type": "string"}, "due_date": {"type": "string"}}, "required": ["title"]},
        },
        "dates": {
            "type": "array",
            "items": {"type": "object", "properties": {"number": {"type": "integer"}, "due_date": {"type": "string"}}, "required": ["number", "due_date"]},
        },
        "plan": {"type": "string"},
    },
    "required": ["intro", "habits", "tasks", "dates", "plan"],
}

SYSTEM_PROMPT = """You are Becoming AI, the growth companion inside Becoming. {name} asked you to build a simple system for one goal: the small, repeatable things that make the goal happen without relying on motivation.

Today is {today}.

{rules}

The goal {name} asked about:
{goal}

They can give it about {time} minutes on a normal day.

Background only (other things {name} allowed you to see; use it to fit their time and style, never as a topic):
{context}

What to return:
- intro: 1 to 2 sentences on how this system works. Under 240 characters.
- habits: 2 or 3 small, specific habits that move this goal forward and fit the time they have, each with a "detail" under 120 characters. {habit_rule} Give each a "reminder" time (HH:MM, 24-hour) when it would be easiest to do; use what they told you about their day if they did.
- tasks: 2 to 4 one-off steps for the next two weeks, each under 100 characters, with a "due_date" (YYYY-MM-DD after today, within 14 days).
- dates: for milestones listed as "no due date" only, a realistic "due_date" (YYYY-MM-DD after today{deadline_rule}), by their number. Leave out milestones that already have a date or are done.
- plan: one or two sentences for when they miss a day, starting "If I miss a day,". Kind and practical. Under 200 characters.
- Never suggest something they already have."""


REMINDER = re.compile(r"([01]\d|2[0-3]):[0-5]\d")


async def _goal_summary(db, user, goal: dict, journey: dict | None, milestones: list[dict]) -> str:
    lines = [f'Goal "{goal["title"]}"' + (f' on the journey "{journey["title"]}" ({CATEGORIES.get(journey.get("category"), "")})' if journey else "")]
    if goal.get("description"):
        lines.append(f"About it: {_clean(goal['description'], 300)}")
    if goal.get("deadline"):
        lines.append(f"Deadline {goal['deadline']}")
    for number, m in enumerate(milestones, start=1):
        state = "done" if m.get("completed_on") else f"due {m['due_date']}" if m.get("due_date") else "no due date"
        lines.append(f'Milestone {number}: "{m["title"]}", {state}')
    if not milestones:
        lines.append("No milestones yet.")
    tasks = [t async for t in db.tasks.find({"owner_id": user["_id"], "goal_id": goal["_id"], "done_on": None})]
    for t in tasks[:8]:
        lines.append(f'Open task "{t["title"]}"')
    if journey:
        async for h in db.habits.find({"owner_id": user["_id"], "journey_id": journey["_id"], "archived": False}):
            lines.append(f'Habit they already have: "{h["title"]}"')
    return "\n".join(lines)


@router.post("/goals/{goal_id}/system", dependencies=[Depends(burst)])
async def build_system(goal_id: str, data: SystemInput, user: CurrentUser, today: Today, request: Request):
    """Habits with reminder times, a few tasks, dates for undated milestones
    and a plan for missed days, for one goal. Nothing is saved here: the app
    creates only what the member accepts."""
    db = request.app.state.db
    goal = await db.goals.find_one({"_id": object_id(goal_id, "goal"), "owner_id": user["_id"]})
    if not goal:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that goal.")
    journey = await db.journeys.find_one({"_id": goal.get("journey_id"), "owner_id": user["_id"]})
    milestones = sorted([m async for m in db.milestones.find({"owner_id": user["_id"], "goal_id": goal["_id"]})], key=lambda m: (m.get("order", 0), m.get("created_at")))
    mine = await _ready(db, user, today)
    ctx = await build(db, user, mine["permissions"], today)
    deadline = None
    if goal.get("deadline"):
        try:
            deadline = date.fromisoformat(goal["deadline"])
        except ValueError:
            deadline = None
    system = SYSTEM_PROMPT.format(
        name=_first_name(user), today=f"{today:%A} {iso(today)}", rules=DISCLAIMER_RULES, time=data.time,
        goal=await _goal_summary(db, user, goal, journey, milestones), context=ctx.text(), habit_rule=HABIT_RULE,
        deadline_rule=f", and no later than the goal's deadline {iso(deadline)}" if deadline and deadline > today else "",
    )
    ask = data.text or f'Build a simple system for my goal "{goal["title"]}".'
    result = await call_model(system, [{"role": "user", "text": ask}], SYSTEM_SCHEMA)

    habits = []
    for raw in (result.get("habits") or [])[:3]:
        habit = _habit(raw)
        if not habit:
            continue
        reminder = str((raw or {}).get("reminder") or "").strip()[:5]
        habit["reminder"] = reminder if REMINDER.fullmatch(reminder) else None
        if habit["reminder"]:
            hours, minutes = (int(x) for x in reminder.split(":"))
            habit["label"] += f" · {hours % 12 or 12}:{minutes:02d} {'PM' if hours >= 12 else 'AM'}"
        habits.append(habit)
    tasks = []
    for raw in (result.get("tasks") or [])[:4]:
        title = _clean((raw or {}).get("title"), 100) if isinstance(raw, dict) else ""
        if len(title) >= 2:
            tasks.append({"id": uuid.uuid4().hex[:10], "title": title, "due_date": _future(raw.get("due_date"), today, today + timedelta(days=14))})
    dates, seen = [], set()
    latest = deadline if deadline and deadline > today else None
    for raw in result.get("dates") or []:
        number = raw.get("number") if isinstance(raw, dict) else None
        if not isinstance(number, int) or not 1 <= number <= len(milestones) or number in seen:
            continue
        m = milestones[number - 1]
        due = _future(raw.get("due_date"), today, latest)
        if m.get("completed_on") or m.get("due_date") or not due:
            continue
        seen.add(number)
        dates.append({"id": uuid.uuid4().hex[:10], "milestone_id": str(m["_id"]), "title": m["title"], "description": m.get("description"), "due_date": due})
    plan = _clean(result.get("plan"), 240)
    if not habits and not tasks and not dates:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, FAILED)
    await record_use(db, user["_id"], today)
    return {
        "ask": ask,
        "intro": _clean(result.get("intro"), 400),
        "habits": habits,
        "tasks": tasks,
        "dates": dates,
        "plan": plan,
        "goal": {"id": goal_id, "title": goal["title"], "journey_id": str(journey["_id"]) if journey else None, "category": journey.get("category") if journey else None},
    }


# ---------- vision assistant (AIVisionAssist) ----------


class VisionInput(BaseModel):
    mode: Literal["clarify", "affirmations", "goals", "habits", "actions"]


VISION_SCHEMA = {
    "type": "object",
    "properties": {
        "clarify": {"type": "string"},
        "affirmations": {"type": "array", "items": {"type": "string"}},
        "goals": {
            "type": "array",
            "items": {"type": "object", "properties": {"title": {"type": "string"}, "detail": {"type": "string"}, "deadline": {"type": "string"}}, "required": ["title"]},
        },
        "habits": {"type": "array", "items": {"type": "object", "properties": HABIT_FIELDS, "required": ["title", "frequency"]}},
        "actions": {"type": "array", "items": {"type": "string"}},
    },
}

VISION_ASK = {
    "clarify": 'In "clarify", rewrite the aspiration as one clear, specific, realistic sentence with a timeframe. Under 200 characters.',
    "affirmations": 'In "affirmations", write 3 short first-person affirmations that fit the aspiration. Under 70 characters each, no quotation marks.',
    "goals": 'In "goals", suggest 2 realistic goals that move towards it, each with a "detail" under 100 characters and a "deadline" (YYYY-MM-DD after today).',
    "habits": f'In "habits", suggest 2 small habits that build towards it, each with a "detail" under 100 characters. {HABIT_RULE}',
    "actions": 'In "actions", list 3 small one-off actions they could take this week. Under 80 characters each.',
}

VISION_SYSTEM = """You are Becoming AI, the growth companion inside Becoming. {name} picked one aspiration on their vision board and asked for help with it. Only the aspiration and the board's title are shared with you.

Today is {today}.

{rules}

Board: "{board}"
Aspiration: "{aspiration}"{detail}

{ask} Leave the other fields empty."""


@router.post("/vision/{board_id}/items/{item_id}", dependencies=[Depends(burst)])
async def vision_assist(board_id: str, item_id: str, data: VisionInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    board = await db.vision_boards.find_one({"_id": object_id(board_id, "board"), "owner_id": user["_id"]})
    item = next((i for i in (board or {}).get("items", []) if i.get("id") == item_id), None)
    if not board or not item or item.get("kind") != "aspiration" or not (item.get("text") or "").strip():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that aspiration.")
    await _ready(db, user, today)
    detail = f'\nMore about it: "{_clean(item["detail"], 200)}"' if item.get("detail") else ""
    system = VISION_SYSTEM.format(
        name=_first_name(user), today=f"{today:%A} {iso(today)}", rules=DISCLAIMER_RULES,
        board=_clean(board.get("title"), 80), aspiration=_clean(item["text"], 200), detail=detail, ask=VISION_ASK[data.mode],
    )
    result = await call_model(system, [{"role": "user", "text": f"Help me with this aspiration: {data.mode}."}], VISION_SCHEMA, temperature=0.8)
    out: dict = {"mode": data.mode, "aspiration": _clean(item["text"], 200)}
    if data.mode == "clarify":
        out["clarify"] = _clean(result.get("clarify"), 300)
        found = bool(out["clarify"])
    elif data.mode in ("affirmations", "actions"):
        out[data.mode] = [_clean(x, 120).strip("\"“”") for x in (result.get(data.mode) or [])[:3] if _clean(x, 120)]
        found = bool(out[data.mode])
    elif data.mode == "goals":
        out["goals"] = [g for g in (_goal(raw, today, milestones=0) for raw in (result.get("goals") or [])[:3]) if g]
        found = bool(out["goals"])
    else:
        out["habits"] = [h for h in (_habit(raw) for raw in (result.get("habits") or [])[:3]) if h]
        found = bool(out["habits"])
    if not found:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, FAILED)
    await record_use(db, user["_id"], today)
    return out


# ---------- journal reflection (AIReflection) ----------


REFLECT_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "lessons": {"type": "array", "items": {"type": "string"}},
        "question": {"type": "string"},
        "next_steps": {"type": "array", "items": {"type": "string"}},
        "prompts": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["summary", "lessons", "question", "next_steps", "prompts"],
}

REFLECT_SYSTEM = """You are Becoming AI, the growth companion inside Becoming. {name} shared one private journal entry with you, only for this reflection. Nothing else from their journal is shared.

{rules}
- Reflect back what they wrote kindly. Don't diagnose, judge or lecture.
- If the entry suggests they may be in crisis or in danger, gently encourage them in the summary to contact local emergency services or someone they trust, and keep everything else short.

Return:
- summary: 1 to 2 sentences, speaking to them as "you". Under 240 characters.
- lessons: up to 2 short lessons they might keep, in their voice ("I …"). Under 90 characters each. None about health, religion, relationships or money.
- question: one gentle question to sit with. Under 140 characters.
- next_steps: 2 or 3 small next steps that follow from the entry. Under 90 characters each.
- prompts: 3 short journal prompts for their next entry. Under 90 characters each."""


@router.post("/journal/{entry_id}/reflect", dependencies=[Depends(burst)])
async def reflect(entry_id: str, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    entry = await db.journal_entries.find_one({"_id": object_id(entry_id, "entry"), "owner_id": user["_id"]})
    if not entry:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that entry.")
    body = (entry.get("body") or "").strip()
    if len(body) < 20:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Write a little more in this entry first, then reflect on it.")
    await _ready(db, user, today)
    system = REFLECT_SYSTEM.format(name=_first_name(user), rules=DISCLAIMER_RULES)
    shared = f"Date: {entry.get('date') or ''}\nTitle: {entry.get('title') or '(none)'}\n"
    if entry.get("prompt"):
        shared += f"Prompt: {entry['prompt']}\n"
    shared += f"\n{body[:6000]}"
    result = await call_model(system, [{"role": "user", "text": shared}], REFLECT_SCHEMA, temperature=0.6)
    summary = _clean(result.get("summary"), 400)
    if not summary:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, FAILED)
    await record_use(db, user["_id"], today)
    listed = lambda key, n, limit: [_clean(x, limit) for x in (result.get(key) or [])[:n] if _clean(x, limit)]  # noqa: E731
    # Nothing from the entry or the reflection is stored.
    return {
        "summary": summary,
        "lessons": listed("lessons", 2, 140),
        "question": _clean(result.get("question"), 200),
        "next_steps": listed("next_steps", 3, 140),
        "prompts": listed("prompts", 3, 140),
    }


class LessonInput(BaseModel):
    text: str = Field(min_length=3, max_length=140)


@router.post("/journal/{entry_id}/lessons", status_code=status.HTTP_201_CREATED)
async def save_lesson(entry_id: str, data: LessonInput, user: CurrentUser, request: Request):
    """The member chose to keep a lesson: it goes into Personal Growth Memory."""
    db = request.app.state.db
    entry = await db.journal_entries.find_one({"_id": object_id(entry_id, "entry"), "owner_id": user["_id"]}, {"_id": 1})
    if not entry:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that entry.")
    await _require_consent(db, user)
    added = await remember(
        db, user["_id"], [{"section": "patterns", "text": data.text, "told": True}],
        {"label": "Saved from a journal reflection", "link": f"/journal/{entry_id}"},
    )
    return {"saved": True, "id": str(added[0]["_id"]) if added else None}


# ---------- Today note ----------


NOTE_SCHEMA = {
    "type": "object",
    "properties": {"note": {"type": "string"}, "ask": {"type": "string"}},
    "required": ["note", "ask"],
}

NOTE_SYSTEM = """You are Becoming AI, the growth companion inside Becoming. Write {name}'s note for the Today screen.

Today is {today}.

{rules}

What {name} has allowed you to see:
{context}

- note: one or two encouraging sentences about the most useful next step, using what you can see. Under 170 characters. Speak to them as "you", without their name.
- ask: the first message {name} would send you to plan that step, in their voice. Under 120 characters."""

RETRY_AFTER = timedelta(hours=1)


@router.get("/today-note")
async def today_note(user: CurrentUser, today: Today, request: Request):
    """Written at most once a day, and never counted towards the limit."""
    db = request.app.state.db
    saved = await db.ai_settings.find_one({"user_id": user["_id"]}) or {}
    permissions = saved.get("permissions") or {}
    if not saved.get("consented_at") or not (permissions.get("journeys") or permissions.get("habits")):
        return {"note": None}
    cached = await db.ai_daily.find_one({"owner_id": user["_id"], "day": iso(today)})
    if cached and cached.get("note"):
        return {"note": cached["note"], "ask": cached.get("ask")}
    tried = cached.get("tried_at") if cached else None
    if tried and tried.tzinfo is None:
        tried = tried.replace(tzinfo=timezone.utc)
    if tried and _now() - tried < RETRY_AFTER:
        return {"note": None}
    ctx = await build(db, user, permissions, today)
    if not (ctx.counts["journeys"] or ctx.counts["habits"]):
        return {"note": None}
    system = NOTE_SYSTEM.format(name=_first_name(user), today=f"{today:%A} {iso(today)}", rules=DISCLAIMER_RULES, context=ctx.text())
    key = {"owner_id": user["_id"], "day": iso(today)}
    try:
        result = await call_model(system, [{"role": "user", "text": "Write today's note."}], NOTE_SCHEMA)
        note, ask = _clean(result.get("note"), 240), _clean(result.get("ask"), 200)
    except HTTPException:
        note, ask = "", ""
    if not note:
        await db.ai_daily.update_one(key, {"$set": {"tried_at": _now()}, "$setOnInsert": key}, upsert=True)
        return {"note": None}
    await db.ai_daily.update_one(key, {"$set": {"note": note, "ask": ask or "Help me plan my next step.", "tried_at": _now()}, "$setOnInsert": key}, upsert=True)
    return {"note": note, "ask": ask or "Help me plan my next step."}
