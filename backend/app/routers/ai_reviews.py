"""Growth Insights (screens/09-becoming-ai/AIInsights, AIInsightsMonthly) and
"Summarise my month" on the Timeline.

The app does the counting: every number, chart and list comes from the
member's own habit ticks, milestones, goals, tasks, journeys and journal dates.
The model only writes the words around them (a summary, a gentle note, next
steps and reflection questions), and it only sees the areas the member allowed
in AI settings. Journal entries are only ever counted, never read.

A review is written once and kept. Opening it again is free; writing it, or
refreshing it, counts as one message. The current month is a "first look"
until it ends, then it's written once more as the final review.
"""

import asyncio
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.routers.ai import ai_settings, burst, call_model, record_use, saved_out
from app.routers.ai_assist import DISCLAIMER_RULES, _clean, _first_name, _ready
from app.routers.habits import done_dates, range_counts, scheduled_on
from app.services.days import Today, iso, parse_day, today_in
from app.services.owned import object_id

router = APIRouter(prefix="/api/ai/reviews", tags=["Becoming AI"])

Kind = Literal["week", "month"]
MAX_PERIODS = 12
ON_TRACK = 0.6  # Done on at least 60% of the days it was due: "most days".
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
STEP_KINDS = ("task", "habit", "goal")


def _now():
    return datetime.now(timezone.utc)


def _pct(part: int, whole: int) -> int | None:
    return round(100 * part / whole) if whole else None


# ---------- periods ----------


def _month_end(start: date) -> date:
    following = date(start.year + (start.month == 12), start.month % 12 + 1, 1)
    return following - timedelta(days=1)


def _previous(kind: str, start: date) -> tuple[date, date]:
    if kind == "week":
        return start - timedelta(days=7), start - timedelta(days=1)
    end = start - timedelta(days=1)
    return end.replace(day=1), end


def _label(kind: str, start: date, end: date) -> str:
    if kind == "month":
        return f"{MONTHS[start.month - 1]} {start.year}"
    if start.month == end.month:
        return f"{start.day}–{end.day} {MONTHS[end.month - 1]}"
    return f"{start.day} {MONTHS[start.month - 1][:3]} – {end.day} {MONTHS[end.month - 1][:3]}"


def _latest(kind: str, today: date) -> date:
    """The newest period there is a review for: the week that ended on the
    last Sunday (today, on a Sunday), or this month so far."""
    if kind == "month":
        return today.replace(day=1)
    last_sunday = today - timedelta(days=(today.weekday() + 1) % 7)
    return last_sunday - timedelta(days=6)


def _period(kind: str, start: str | None, today: date) -> tuple[date, date]:
    latest = _latest(kind, today)
    if not start:
        first = latest
    else:
        first = parse_day(start)
        if kind == "week" and first.weekday() != 0:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "A week starts on a Monday.")
        if kind == "month" and first.day != 1:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "A month starts on the 1st.")
        if first > latest:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "That review isn't ready yet.")
    return first, (first + timedelta(days=6) if kind == "week" else _month_end(first))


def _over(kind: str, end: date, today: date) -> bool:
    """A week's review is final from its Sunday (it's prepared that evening);
    a month's once the month has ended."""
    return end <= today if kind == "week" else end < today


def _joined(user: dict) -> date:
    return today_in(user.get("timezone"), user["created_at"]) if user.get("created_at") else date.min


def _periods(kind: str, user: dict, today: date) -> list[dict]:
    """Earlier reviews to pick from, newest first, back to when they joined."""
    joined = _joined(user)
    found, start = [], _latest(kind, today)
    while len(found) < MAX_PERIODS:
        end = start + timedelta(days=6) if kind == "week" else _month_end(start)
        if end < joined:
            break
        found.append({"start": iso(start), "label": _label(kind, start, end)})
        start = _previous(kind, start)[0]
    return found


# ---------- counting (no AI) ----------


def _category_label(key: str | None) -> str:
    return CATEGORIES.get(key or "", "")


async def gather(db, user: dict, start: date, end: date, today: date, *, by_day: bool = False) -> dict:
    """What actually happened between start and end, from the member's data."""
    owner = user["_id"]
    last = min(end, today)
    days = [start + timedelta(days=i) for i in range((last - start).days + 1)] if last >= start else []
    first, final = iso(start), iso(end)
    span = {"$gte": first, "$lte": final}

    async def all_of(cursor) -> list:
        return [doc async for doc in cursor]

    # Everything at once: the database is a network hop away.
    journey_docs, habits, milestone_docs, goals_finished, goals_due, task_docs, entries = await asyncio.gather(
        all_of(db.journeys.find({"owner_id": owner})),
        all_of(db.habits.find({"owner_id": owner, "archived": False})),
        all_of(db.milestones.find({"owner_id": owner, "completed_on": span})),
        all_of(db.goals.find({"owner_id": owner, "completed_on": span})),
        all_of(db.goals.find({"owner_id": owner, "deadline": span})),
        all_of(db.tasks.find({"owner_id": owner, "done_on": span})),
        all_of(db.journal_entries.find({"owner_id": owner, "date": span}, {"date": 1})),
    )
    journeys = {j["_id"]: j for j in journey_docs}
    ticks = await done_dates(db, [h["_id"] for h in habits], start, end)

    def journey_title(journey_id) -> str | None:
        return journeys.get(journey_id, {}).get("title")

    def category_of(journey_id, own: str | None = None) -> str | None:
        return journeys.get(journey_id, {}).get("category") or own

    events: list[tuple[str, object, str | None]] = []  # (day, journey_id, category)

    # Habits.
    rows = []
    for habit in habits:
        done = ticks.get(habit["_id"], set())
        counts = range_counts(habit, days, today, done)
        counted = counts["done"] + counts["missed"]
        for day in done:
            events.append((day, habit.get("journey_id"), category_of(habit.get("journey_id"), habit.get("category"))))
        if not counts["total"] and not done:
            continue
        rows.append(
            {
                "title": habit["title"],
                "journey_id": habit.get("journey_id"),
                "done": counts["done"],
                "counted": counted,
                "rate": counts["done"] / counted if counted else None,
            }
        )
    tracked = [r for r in rows if r["rate"] is not None]
    on_track = [r for r in tracked if r["rate"] >= ON_TRACK]
    best = max((r for r in tracked if r["done"] >= 2), key=lambda r: (r["rate"], r["done"]), default=None)
    done_total = sum(r["done"] for r in tracked)
    counted_total = sum(r["counted"] for r in tracked)

    per_day = []
    if by_day:
        daily = [h for h in habits if h.get("frequency") != "weekly"]
        for offset in range((end - start).days + 1):
            day = start + timedelta(days=offset)
            due = [h for h in daily if scheduled_on(h, day)]
            value = None
            if day <= today and due:
                value = _pct(sum(1 for h in due if iso(day) in ticks.get(h["_id"], set())), len(due))
            per_day.append({"date": iso(day), "label": WEEKDAYS[day.weekday()], "pct": value})

    # Milestones, goals and tasks finished in the period.
    milestones = []
    for m in milestone_docs:
        milestones.append(
            {"id": str(m["_id"]), "title": m["title"], "date": m["completed_on"], "journey": journey_title(m.get("journey_id")), "evidence": len(m.get("evidence") or [])}
        )
        events.append((m["completed_on"], m.get("journey_id"), category_of(m.get("journey_id"))))
    milestones.sort(key=lambda m: m["date"], reverse=True)

    goals_done, planned = [], set()
    for g in goals_finished:
        goals_done.append({"title": g["title"], "date": g["completed_on"], "journey": journey_title(g.get("journey_id"))})
        planned.add(g["_id"])
        events.append((g["completed_on"], g.get("journey_id"), category_of(g.get("journey_id"))))
    for g in goals_due:
        planned.add(g["_id"])

    tasks_done = 0
    for t in task_docs:
        tasks_done += 1
        events.append((t["done_on"], t.get("journey_id"), category_of(t.get("journey_id"))))

    # Journeys.
    activity: dict = {}
    for _, journey_id, _ in events:
        if journey_id in journeys:
            activity[journey_id] = activity.get(journey_id, 0) + 1
    progressed = [{"id": str(j), "title": journeys[j]["title"], "count": n} for j, n in sorted(activity.items(), key=lambda x: -x[1])]
    completed = [{"id": str(j["_id"]), "title": j["title"]} for j in journeys.values() if first <= (j.get("completed_on") or "") <= final]
    active = [
        j for j in journeys.values()
        if j.get("status", "active") == "active" and (j.get("start_date") or iso(today_in(user.get("timezone"), j["created_at"]))) <= first
    ]
    quiet = [j["title"] for j in active if not activity.get(j["_id"])]

    categories: dict = {}
    for _, _, key in events:
        if key and _category_label(key):
            categories[key] = categories.get(key, 0) + 1
    category_rows = [{"key": k, "label": _category_label(k), "count": n} for k, n in sorted(categories.items(), key=lambda x: -x[1])]
    shares = {k: _pct(n, sum(categories.values())) for k, n in categories.items()}

    # Journal: dates only, never what was written.
    reflection_days = {e["date"] for e in entries}

    # Days something moved one of their journeys forward.
    active_days = {day for day, journey_id, _ in events if journey_id in journeys and first <= day <= final}
    return {
        "habits": {
            "tracked": len(tracked),
            "on_track": len(on_track),
            "consistency": _pct(done_total, counted_total),
            "most_consistent": best["title"] if best else None,
            "rows": [{"title": r["title"], "pct": _pct(r["done"], r["counted"]), "done": r["done"], "due": r["counted"]} for r in tracked],
            "days": per_day,
        },
        "milestones": milestones,
        "goals_done": goals_done,
        "goals_planned": len(planned),
        "tasks_done": tasks_done,
        "journeys_progressed": progressed,
        "journeys_completed": completed,
        "quiet_journeys": quiet,
        "categories": category_rows,
        "shares": shares,
        "journal_days": len(reflection_days),
        "active_days_pct": _pct(len(active_days), len(days)),
        "reflection_days_pct": _pct(len(reflection_days), len(days)),
        "empty": not (tracked or milestones or goals_done or tasks_done or completed),
    }


def _compare(now: dict, before: dict, kind: str, prev_start: date) -> dict:
    rows = [
        ("Habit consistency", now["habits"]["consistency"], before["habits"]["consistency"]),
        ("Goals completed", _pct(len(now["goals_done"]), now["goals_planned"]), _pct(len(before["goals_done"]), before["goals_planned"])),
        ("Journey activity", now["active_days_pct"], before["active_days_pct"]),
        ("Reflections", now["reflection_days_pct"], before["reflection_days_pct"]),
    ]
    shifts = []
    for key in set(now["shares"]) | set(before["shares"]):
        was, is_now = before["shares"].get(key) or 0, now["shares"].get(key) or 0
        if was and abs(is_now - was) >= 5:
            shifts.append({"key": key, "label": _category_label(key), "before": was, "now": is_now})
    shifts.sort(key=lambda s: -abs(s["now"] - s["before"]))
    return {
        "label": MONTHS[prev_start.month - 1] if kind == "month" else "last week",
        "rows": [{"label": label, "now": a, "before": b} for label, a, b in rows if a is not None or b is not None],
        "milestones": len(before["milestones"]),
        "consistency": before["habits"]["consistency"],
        "shifts": shifts[:3],
    }


# ---------- what the model sees ----------


def _facts(kind: str, label: str, stats: dict, compare: dict, allowed: dict) -> str:
    lines = [f"Period: {'the week of ' if kind == 'week' else ''}{label}."]
    h = stats["habits"]
    if allowed.get("habits") and h["tracked"]:
        lines.append(f"Habits: {h['on_track']} of {h['tracked']} habits done on most of the days they were due. Overall consistency {h['consistency']}%"
                     + (f" (previous {compare['label']}: {compare['consistency']}%)." if compare["consistency"] is not None else "."))
        for row in h["rows"]:
            lines.append(f"- Habit \"{row['title']}\": done {row['done']} of {row['due']} times it was due.")
        if h["most_consistent"]:
            lines.append(f"Most consistent habit: {h['most_consistent']}.")
    if allowed.get("journeys"):
        for m in stats["milestones"]:
            lines.append(f"- Milestone completed {m['date']}: \"{m['title']}\"" + (f" (journey: {m['journey']})" if m["journey"] else "") + ".")
        for g in stats["goals_done"]:
            lines.append(f"- Goal completed {g['date']}: \"{g['title']}\".")
        if kind == "month":
            lines.append(f"Goals completed: {len(stats['goals_done'])} of {stats['goals_planned']} that were due or finished this month.")
        for j in stats["journeys_completed"]:
            lines.append(f"- Journey completed: \"{j['title']}\".")
        if stats["journeys_progressed"]:
            lines.append("Journeys with activity: " + ", ".join(f"\"{j['title']}\" ({j['count']} activities)" for j in stats["journeys_progressed"]) + ".")
        if stats["quiet_journeys"]:
            lines.append("Active journeys with no activity: " + ", ".join(f"\"{t}\"" for t in stats["quiet_journeys"]) + ".")
        lines.append(f"Tasks done: {stats['tasks_done']}.")
        if stats["categories"]:
            lines.append("Activity by area: " + ", ".join(f"{c['label']} {c['count']}" for c in stats["categories"]) + ".")
        for s in compare["shifts"]:
            lines.append(f"- {s['label']} went from {s['before']}% to {s['now']}% of their activity.")
    if allowed.get("journal"):
        lines.append(f"Days with a journal entry: {stats['journal_days']} (only the count is shared, never what was written).")
    return "\n".join(lines)


STEP_ITEM = {
    "type": "object",
    "properties": {
        "kind": {"type": "string", "enum": list(STEP_KINDS)},
        "title": {"type": "string"},
        "detail": {"type": "string"},
        "journey": {"type": "string"},
    },
    "required": ["kind", "title", "detail"],
}

WEEK_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "attention": {"type": "string"},
        "steps": {"type": "array", "items": STEP_ITEM},
        "questions": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["summary", "attention", "steps", "questions"],
}

MONTH_SCHEMA = {
    "type": "object",
    "properties": {"summary": {"type": "string"}, "steps": {"type": "array", "items": STEP_ITEM}},
    "required": ["summary", "steps"],
}

SYSTEM = """You are Becoming AI, the growth companion inside Becoming. Write {name}'s {what}.

{rules}
- Every number and achievement you mention must come from the facts below. If something isn't there, don't mention it. Never guess why something happened.
- Encourage improvement without guilt. A quiet week or a missed habit is normal and never a failure.
- Speak to them as "you", without their name.
- Suggested steps must be new: never suggest a habit, goal or task they already have (the habits listed above are theirs already). A small task, or a smaller version of a habit, is better.

The facts, counted by the app from {name}'s own activity:
{facts}

{fields}"""

WEEK_FIELDS = """- summary: 2 or 3 sentences about the week, under 320 characters.
- attention: one kind sentence or two about one thing that got less attention (a journey with no activity, or the habit done least), with a small way back in. Under 200 characters. Leave it empty if nothing needs attention.
- steps: up to 2 small next steps for next week, each a task, habit or goal. "detail" says why in under 80 characters. "journey" is the exact title of the journey it belongs to, if any.
- questions: 2 short reflection questions about this week."""

MONTH_FIELDS = """- summary: 2 or 3 sentences about the month, under 360 characters.{first_look}
- steps: up to 2 things to focus on next month, each a goal, habit or task. "detail" says why in under 80 characters. "journey" is the exact title of the journey it belongs to, if any."""


def _steps(raw, journeys: dict) -> list[dict]:
    steps = []
    for item in (raw or [])[:2]:
        if not isinstance(item, dict) or item.get("kind") not in STEP_KINDS:
            continue
        title = _clean(item.get("title"), 120)
        if len(title) < 2:
            continue
        journey = journeys.get(_clean(item.get("journey"), 160).lower())
        steps.append(
            {
                "id": uuid.uuid4().hex[:10],
                "kind": item["kind"],
                "title": title,
                "detail": _clean(item.get("detail"), 160),
                "journey_id": str(journey["_id"]) if journey else None,
                "journey_title": journey["title"] if journey else None,
                "status": "new",
            }
        )
    return steps


# ---------- the review ----------


def review_out(doc: dict | None) -> dict | None:
    if not doc:
        return None
    return {
        "id": str(doc["_id"]),
        "summary": doc.get("summary", ""),
        "attention": doc.get("attention", ""),
        "steps": doc.get("steps", []),
        "questions": doc.get("questions", []),
        "as_of": doc.get("as_of"),
        "final": doc.get("final", False),
    }


async def _payload(db, user: dict, kind: str, start: date, end: date, today: date) -> dict:
    prev_start, prev_end = _previous(kind, start)
    stats, before, mine, doc = await asyncio.gather(
        gather(db, user, start, end, today, by_day=kind == "week"),
        gather(db, user, prev_start, prev_end, today),
        ai_settings(db, user["_id"]),
        db.ai_reviews.find_one({"owner_id": user["_id"], "kind": kind, "start": iso(start)}),
    )
    compare = _compare(stats, before, kind, prev_start)
    allowed = mine["permissions"]
    over = _over(kind, end, today)
    joined = _joined(user)

    # The first full week after joining ends on this Sunday.
    first_on = joined + timedelta(days=(7 - joined.weekday()) % 7 + 6) if joined != date.min else None
    if stats["empty"]:
        # Nothing to review. Before their first full week, say when it comes.
        state = "first" if kind == "week" and joined > start else "empty"
    elif not mine["consented"]:
        state = "off"
    elif not (allowed.get("journeys") or allowed.get("habits")):
        state = "no_permission"
    elif not doc or (over and not doc.get("final")):
        state = "write"
    else:
        state = "ready"
    return {
        "kind": kind,
        "start": iso(start),
        "end": iso(end),
        "label": _label(kind, start, end),
        "next_label": MONTHS[_month_end(start).month % 12] if kind == "month" else None,
        "first_look": kind == "month" and not over,
        "state": state,
        "first_on": iso(first_on) if state == "first" and first_on else None,
        "stats": stats,
        "compare": compare,
        "review": review_out(doc) if state == "ready" else None,
        "periods": _periods(kind, user, today),
    }


@router.get("/{kind}")
async def get_review(kind: Kind, user: CurrentUser, today: Today, request: Request, start: str | None = None):
    """The numbers, and the written review if there is one. Never calls the model."""
    first, end = _period(kind, start, today)
    return await _payload(request.app.state.db, user, kind, first, end, today)


class WriteInput(BaseModel):
    start: str | None = None
    refresh: bool = False


@router.post("/{kind}/write", dependencies=[Depends(burst)])
async def write_review(kind: Kind, data: WriteInput, user: CurrentUser, today: Today, request: Request):
    """Write (or rewrite) the review. Counts as one message when it works."""
    db = request.app.state.db
    first, end = _period(kind, data.start, today)
    payload = await _payload(db, user, kind, first, end, today)
    if payload["state"] in ("first", "empty"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "There isn't enough activity to review yet.")
    if payload["state"] == "ready" and not data.refresh:
        return payload
    mine = await _ready(db, user, today)
    allowed = mine["permissions"]
    if not (allowed.get("journeys") or allowed.get("habits")):
        raise HTTPException(status.HTTP_409_CONFLICT, "Let Becoming AI use your journeys or habits in Settings and privacy to write reviews.")

    over = _over(kind, end, today)
    facts = _facts(kind, payload["label"], payload["stats"], payload["compare"], allowed)
    if kind == "week":
        what, schema, fields = "weekly growth review", WEEK_SCHEMA, WEEK_FIELDS
    else:
        what, schema = "monthly growth review", MONTH_SCHEMA
        fields = MONTH_FIELDS.format(first_look="" if over else f" The month isn't over yet (today is {iso(today)}): call it a first look.")
    system = SYSTEM.format(name=_first_name(user), what=what, rules=DISCLAIMER_RULES, facts=facts, fields=fields)
    result = await call_model(system, [{"role": "user", "text": f"Write my {what} for {payload['label']}."}], schema, temperature=0.5)
    summary = _clean(result.get("summary"), 600)
    if not summary:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, "Becoming AI couldn't finish that. Try again, and this won't count towards your limit.")

    journeys = {}
    if allowed.get("journeys"):
        journeys = {j["title"].lower(): j async for j in db.journeys.find({"owner_id": user["_id"], "status": {"$nin": ["archived", "completed"]}})}
    values = {
        "summary": summary,
        "attention": _clean(result.get("attention"), 300) if kind == "week" else "",
        "steps": _steps(result.get("steps"), journeys),
        "questions": [q for q in (_clean(q, 160) for q in (result.get("questions") or [])[:2]) if len(q) > 3] if kind == "week" else [],
        "as_of": iso(today),
        "final": over,
        "updated_at": _now(),
    }
    key = {"owner_id": user["_id"], "kind": kind, "start": iso(first)}
    await db.ai_reviews.update_one(key, {"$set": values, "$setOnInsert": {**key, "end": iso(end), "created_at": _now()}}, upsert=True)
    await record_use(db, user["_id"], today)
    return await _payload(db, user, kind, first, end, today)


# ---------- saving a suggested step ----------


async def _step(db, review_id: str, step_id: str, user) -> tuple[dict, dict]:
    review = await db.ai_reviews.find_one({"_id": object_id(review_id, "review"), "owner_id": user["_id"]})
    found = next((s for s in (review or {}).get("steps", []) if s["id"] == step_id), None)
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Suggestion not found.")
    return review, found


async def set_step(db, review: dict, step_id: str, **values) -> None:
    steps = [{**s, **values} if s["id"] == step_id else s for s in review.get("steps", [])]
    await db.ai_reviews.update_one({"_id": review["_id"]}, {"$set": {"steps": steps}})


@router.post("/{review_id}/steps/{step_id}/save", status_code=status.HTTP_201_CREATED)
async def save_step(review_id: str, step_id: str, user: CurrentUser, request: Request):
    """"Save": keep the step in Saved recommendations."""
    db = request.app.state.db
    review, found = await _step(db, review_id, step_id, user)
    existing = await db.ai_saved.find_one({"owner_id": user["_id"], "review_id": review["_id"], "suggestion_id": step_id})
    if existing:
        return saved_out(existing)
    start = date.fromisoformat(review["start"])
    end = date.fromisoformat(review.get("end") or review["start"])
    source = f"{'Weekly' if review['kind'] == 'week' else 'Monthly'} growth review · {_label(review['kind'], start, end)}"
    suggestion = {k: v for k, v in found.items() if k not in ("status", "added_id", "saved_id")}
    doc = {
        "owner_id": user["_id"],
        "kind": found["kind"],
        "title": found["title"],
        "detail": found.get("detail"),
        "suggestion": suggestion,
        "review_id": review["_id"],
        "suggestion_id": step_id,
        "conversation_id": None,
        "source_title": source,
        "status": "added" if found.get("status") == "added" else "saved",
        "created_at": _now(),
    }
    doc["_id"] = (await db.ai_saved.insert_one(doc)).inserted_id
    if found.get("status") != "added":
        await set_step(db, review, step_id, status="saved")
    return saved_out(doc)
