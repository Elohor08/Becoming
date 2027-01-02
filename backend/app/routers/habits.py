"""Habits (PRD: habit tracker). This step covers creating, listing, editing and
ticking them off; the habit pages and history come with the Habits step.

How often a habit happens:
- daily:  every day from its start date
- days:   on the weekdays picked (0 = Monday ... 6 = Sunday). Days not picked
          are never counted as missed.
- weekly: N times a week, on any days. It shows each day until it has been
          done N times that week (weeks start on Monday).
- monthly (Step 59): "any" = N times a month (1 to 3), on any days, shown
          each day until done; "date" = on one date each month (the last
          day in months too short for it).
A habit can also end (end_date): after it, it's never due again.
"""

import re
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator, model_validator
from pymongo.errors import DuplicateKeyError

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.services.days import Today, iso, parse_day
from app.services.owned import get_owned, owned_journey_id

router = APIRouter(prefix="/api/habits", tags=["Habits"])

# Ticks can be fixed up for the past week, but never ahead of today.
EDITABLE_DAYS = 7


class HabitInput(BaseModel):
    title: str = Field(min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=280)
    category: str | None = None
    journey_id: str | None = None
    # "interval": every N days, counted from the start date (Step 41).
    frequency: Literal["daily", "days", "weekly", "interval", "monthly"] = "daily"
    days: list[int] = Field(default_factory=list)
    times_per_week: int | None = Field(default=None, ge=1, le=7)
    every_days: int | None = Field(default=None, ge=2, le=30)
    monthly_mode: Literal["any", "date"] | None = None
    times_per_month: int | None = Field(default=None, ge=1, le=3)
    month_day: int | None = Field(default=None, ge=1, le=31)
    end_date: str | None = Field(default=None, description="YYYY-MM-DD, the last day; empty for no end")
    reminder: str | None = Field(default=None, description="HH:MM, 24-hour, or empty for no reminder")
    start_date: str | None = Field(default=None, description="YYYY-MM-DD; defaults to today")

    @field_validator("title")
    @classmethod
    def tidy_title(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Give your habit a name.")
        return value

    @field_validator("description")
    @classmethod
    def tidy_description(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @field_validator("category")
    @classmethod
    def known_category(cls, value: str | None) -> str | None:
        if value and value not in CATEGORIES:
            raise ValueError("Choose a category from the list.")
        return value or None

    @field_validator("days")
    @classmethod
    def valid_days(cls, value: list[int]) -> list[int]:
        if any(day not in range(7) for day in value):
            raise ValueError("Days must be 0 (Monday) to 6 (Sunday).")
        return sorted(set(value))

    @field_validator("reminder")
    @classmethod
    def valid_reminder(cls, value: str | None) -> str | None:
        if not value:
            return None
        if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", value):
            raise ValueError("Use a time like 08:00.")
        return value

    @field_validator("start_date", "end_date")
    @classmethod
    def valid_start(cls, value: str | None) -> str | None:
        if not value:
            return None
        try:
            date.fromisoformat(value)
        except ValueError:
            raise ValueError("Use a date like 2027-01-31.")
        return value

    @model_validator(mode="after")
    def frequency_details(self):
        if self.frequency == "days" and not self.days:
            raise ValueError("Pick at least one day.")
        if self.frequency == "weekly" and not self.times_per_week:
            raise ValueError("Choose how many times a week.")
        if self.frequency == "interval" and not self.every_days:
            raise ValueError("Choose how many days apart.")
        if self.frequency == "monthly":
            self.monthly_mode = self.monthly_mode or "any"
            if self.monthly_mode == "date" and not self.month_day:
                raise ValueError("Choose a date in the month.")
            if self.monthly_mode == "any":
                self.times_per_month = self.times_per_month or 1
                self.month_day = None
            else:
                self.times_per_month = None
        else:
            self.monthly_mode = self.times_per_month = self.month_day = None
        if self.end_date and self.start_date and self.end_date < self.start_date:
            raise ValueError("The last day can't be before the start.")
        if self.frequency != "interval":
            self.every_days = None
        if self.frequency != "days":
            self.days = []
        if self.frequency != "weekly":
            self.times_per_week = None
        return self


class LogInput(BaseModel):
    date: str | None = Field(default=None, description="YYYY-MM-DD; defaults to today")


def week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def month_end(day: date) -> date:
    return (day.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)


def flexible(habit: dict) -> bool:
    """Habits done N times a week or a month on any days: a day without a
    tick isn't missed on its own, only a period that ends short."""
    frequency = habit.get("frequency")
    return frequency == "weekly" or (frequency == "monthly" and habit.get("monthly_mode", "any") != "date")


def period_of(habit: dict, day: date) -> tuple[date, date]:
    """The week or month (for monthly habits) that `day` falls in."""
    if habit.get("frequency") == "monthly":
        return day.replace(day=1), month_end(day)
    start = week_start(day)
    return start, start + timedelta(days=6)


def period_target(habit: dict) -> int:
    if habit.get("frequency") == "monthly":
        return habit.get("times_per_month") or 1
    return habit.get("times_per_week") or 1


def scheduled_on(habit: dict, day: date) -> bool:
    """Whether the habit is due on `day` (ignoring how often it was done)."""
    if habit.get("archived") or habit.get("paused"):
        return False
    if habit.get("start_date") and iso(day) < habit["start_date"]:
        return False
    if habit.get("end_date") and iso(day) > habit["end_date"]:
        return False
    frequency = habit.get("frequency", "daily")
    if frequency == "monthly" and habit.get("monthly_mode") == "date":
        return day.day == min(habit.get("month_day") or 1, month_end(day).day)
    if frequency == "days":
        return day.weekday() in habit.get("days", [])
    if frequency == "interval":
        start = date.fromisoformat(habit["start_date"]) if habit.get("start_date") else day
        return (day - start).days % max(2, habit.get("every_days") or 2) == 0
    return True


async def done_dates(db, habit_ids: list, start: date, end: date) -> dict:
    """{habit_id: set of "YYYY-MM-DD"} for ticks between start and end."""
    found: dict = {habit_id: set() for habit_id in habit_ids}
    cursor = db.habit_logs.find({"habit_id": {"$in": habit_ids}, "date": {"$gte": iso(start), "$lte": iso(end)}})
    async for log in cursor:
        found.setdefault(log["habit_id"], set()).add(log["date"])
    return found


def in_order(habits: list[dict]) -> list[dict]:
    """The member's own order (Step 57). Habits never moved keep the order
    they were made in, after the ones that have been placed."""
    far = datetime.max.replace(tzinfo=timezone.utc)
    def key(habit):
        made = habit.get("created_at") or far
        if made.tzinfo is None:
            made = made.replace(tzinfo=timezone.utc)
        return (habit.get("position", 10**9), made)
    return sorted(habits, key=key)


def habit_out(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "title": doc["title"],
        "description": doc.get("description"),
        "category": doc.get("category"),
        "journey_id": str(doc["journey_id"]) if doc.get("journey_id") else None,
        "frequency": doc.get("frequency", "daily"),
        "days": doc.get("days", []),
        "times_per_week": doc.get("times_per_week"),
        "every_days": doc.get("every_days"),
        "monthly_mode": doc.get("monthly_mode"),
        "times_per_month": doc.get("times_per_month"),
        "month_day": doc.get("month_day"),
        "end_date": doc.get("end_date"),
        "reminder": doc.get("reminder"),
        "start_date": doc.get("start_date"),
        "paused": doc.get("paused", False),
        "created_at": doc["created_at"],
    }


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_habit(data: HabitInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    doc = {
        "owner_id": user["_id"],
        **data.model_dump(exclude={"journey_id"}),
        "journey_id": await owned_journey_id(db, data.journey_id, user),
        "start_date": data.start_date or iso(today),
        # Habits are private to their owner.
        "visibility": "private",
        "archived": False,
        "created_at": datetime.now(timezone.utc),
    }
    check_end(doc)
    result = await db.habits.insert_one(doc)
    doc["_id"] = result.inserted_id
    return habit_out(doc)


def check_end(doc: dict) -> None:
    if doc.get("end_date") and doc["end_date"] < doc["start_date"]:
        raise HTTPException(status_code=422, detail="The last day can't be before the start.")


@router.get("")
async def list_habits(user: CurrentUser, request: Request):
    habits = [doc async for doc in request.app.state.db.habits.find({"owner_id": user["_id"], "archived": False})]
    return [habit_out(doc) for doc in in_order(habits)]


class OrderInput(BaseModel):
    ids: list[str] = Field(max_length=300)


@router.put("/order")
async def order_habits(data: OrderInput, user: CurrentUser, request: Request):
    """Saves the order the member dragged their habits into. The list can be
    part of their habits (Today only shows the ones due today): those move
    between the places they already hold, and the rest stay put. Ids that
    aren't theirs are ignored."""
    db = request.app.state.db
    full = in_order([h async for h in db.habits.find({"owner_id": user["_id"], "archived": False})])
    known = {str(h["_id"]) for h in full}
    moved = [habit_id for habit_id in dict.fromkeys(data.ids) if habit_id in known]
    chosen = set(moved)
    queue = iter(moved)
    ordered = [next(queue) if str(h["_id"]) in chosen else str(h["_id"]) for h in full]
    ids = {str(h["_id"]): h for h in full}
    for position, habit_id in enumerate(ordered):
        habit = ids[habit_id]
        if habit.get("position") != position:
            await db.habits.update_one({"_id": habit["_id"], "owner_id": user["_id"]}, {"$set": {"position": position}})
    return {"saved": len(moved)}


@router.put("/{habit_id}")
async def update_habit(habit_id: str, data: HabitInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    habit = await get_owned(db.habits, habit_id, user, "habit")
    changes = {
        **data.model_dump(exclude={"journey_id"}),
        "journey_id": await owned_journey_id(db, data.journey_id, user),
        "start_date": data.start_date or habit.get("start_date") or iso(today),
    }
    check_end(changes)
    await db.habits.update_one({"_id": habit["_id"]}, {"$set": changes})
    habit.update(changes)
    return habit_out(habit)


class PauseInput(BaseModel):
    paused: bool


@router.patch("/{habit_id}/pause")
async def pause_habit(habit_id: str, data: PauseInput, user: CurrentUser, request: Request):
    """A paused habit leaves Today and is never counted as missed until resumed."""
    db = request.app.state.db
    habit = await get_owned(db.habits, habit_id, user, "habit")
    await db.habits.update_one({"_id": habit["_id"]}, {"$set": {"paused": data.paused}})
    habit["paused"] = data.paused
    return habit_out(habit)


@router.delete("/{habit_id}", status_code=status.HTTP_204_NO_CONTENT)
async def archive_habit(habit_id: str, user: CurrentUser, request: Request, permanent: bool = False):
    """Archives by default, so past ticks still count as days you showed up.
    With permanent=true the habit and its ticks are deleted for good."""
    db = request.app.state.db
    habit = await get_owned(db.habits, habit_id, user, "habit")
    if permanent:
        await db.habit_logs.delete_many({"habit_id": habit["_id"]})
        await db.habits.delete_many({"_id": habit["_id"]})
    else:
        await db.habits.update_one({"_id": habit["_id"]}, {"$set": {"archived": True}})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def editable_day(value: str | None, today: date) -> date:
    day = parse_day(value) if value else today
    if day > today:
        raise HTTPException(status_code=422, detail="You can't tick off a day that hasn't happened yet.")
    if day < today - timedelta(days=EDITABLE_DAYS):
        raise HTTPException(status_code=422, detail="You can only change the last 7 days.")
    return day


@router.post("/{habit_id}/log")
async def tick_habit(habit_id: str, data: LogInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    habit = await get_owned(db.habits, habit_id, user, "habit")
    day = editable_day(data.date, today)
    try:
        await db.habit_logs.insert_one(
            {
                "habit_id": habit["_id"],
                "owner_id": user["_id"],
                "date": iso(day),
                "created_at": datetime.now(timezone.utc),
            }
        )
    except DuplicateKeyError:
        pass  # Already ticked: ticking twice is harmless.
    # Ticking a day before the start means it really started then (Step 59).
    if habit.get("start_date") and iso(day) < habit["start_date"]:
        await db.habits.update_one({"_id": habit["_id"]}, {"$set": {"start_date": iso(day)}})
    return {"habit_id": habit_id, "date": iso(day), "done": True}


@router.delete("/{habit_id}/log/{day}")
async def untick_habit(habit_id: str, day: str, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    habit = await get_owned(db.habits, habit_id, user, "habit")
    when = editable_day(day, today)
    await db.habit_logs.delete_many({"habit_id": habit["_id"], "date": iso(when)})
    return {"habit_id": habit_id, "date": iso(when), "done": False}


# ---------- Habit pages: grid and history ----------

MAX_GRID_DAYS = 42


def weekly_target(habit: dict) -> int:
    """How many ticks a week (or a month, for monthly habits) it asks for."""
    return period_target(habit)


def day_state(habit: dict, day: date, today: date, done: set) -> str:
    """done | missed | open (today, not yet) | future | off (not scheduled).
    Weekly habits (N times a week) can be done any day, so a day without a
    tick is never "missed" on its own: it shows as "free"."""
    key = iso(day)
    if not scheduled_on(habit, day):
        return "done" if key in done else "off"
    if key in done:
        return "done"
    if day > today:
        return "future"
    if day == today:
        return "open"
    return "free" if flexible(habit) else "missed"


def range_counts(habit: dict, days: list[date], today: date, done: set) -> dict:
    """Done / missed / still to come over `days` for one habit."""
    if flexible(habit):
        done_count = sum(1 for d in days if iso(d) in done and scheduled_on(habit, d))
        target = missed = 0
        weeks: dict = {}
        for d in days:
            if scheduled_on(habit, d) or iso(d) in done:
                weeks.setdefault(period_of(habit, d), []).append(d)
        for (start, last), in_range in weeks.items():
            goal = weekly_target(habit)
            target += goal
            if last < today:  # The week (or month) is over.
                missed += max(0, goal - sum(1 for d in in_range if iso(d) in done))
        return {"done": done_count, "missed": missed, "total": target, "left": max(0, target - done_count - missed)}
    states = [day_state(habit, d, today, done) for d in days]
    scheduled = [s for d, s in zip(days, states) if scheduled_on(habit, d)]
    done_count = scheduled.count("done")
    missed = scheduled.count("missed")
    return {"done": done_count, "missed": missed, "total": len(scheduled), "left": len(scheduled) - done_count - missed}


@router.get("/grid")
async def habit_grid(start: str, end: str, user: CurrentUser, today: Today, request: Request):
    """The month (or week) grid on the Habits page: one row per habit, one
    cell per day, with counts per habit, per day and for the whole range."""
    first, last = parse_day(start), parse_day(end)
    if last < first or (last - first).days >= MAX_GRID_DAYS:
        raise HTTPException(status_code=422, detail=f"Ask for 1 to {MAX_GRID_DAYS} days.")
    days = [first + timedelta(days=offset) for offset in range((last - first).days + 1)]
    db = request.app.state.db
    habits = in_order([h async for h in db.habits.find({"owner_id": user["_id"], "archived": False})])
    done = await done_dates(db, [h["_id"] for h in habits], first, last)

    rows = []
    totals = {"done": 0, "missed": 0, "left": 0}
    per_day = {iso(d): {"done": 0, "scheduled": 0} for d in days}
    for habit in habits:
        ticks = done.get(habit["_id"], set())
        counts = range_counts(habit, days, today, ticks)
        for key in totals:
            totals[key] += counts[key]
        cells = []
        for d in days:
            state = day_state(habit, d, today, ticks)
            cells.append(state)
            # A tick on a day the habit wasn't due (weekly habits, extra days)
            # counts on both sides, so a day never shows more than 100%.
            due = not flexible(habit) and scheduled_on(habit, d)
            if due or state == "done":
                per_day[iso(d)]["scheduled"] += 1
            if state == "done":
                per_day[iso(d)]["done"] += 1
        rows.append({**habit_out(habit), "cells": cells, **counts})

    return {
        "start": iso(first),
        "end": iso(last),
        "today": iso(today),
        "days": [
            {"date": iso(d), "day": d.day, "weekday": d.weekday(), "week": d.isocalendar().week, "future": d > today, **per_day[iso(d)]}
            for d in days
        ],
        "habits": rows,
        "totals": totals,
    }


def _streaks(habit: dict, ticks: set, today: date) -> dict:
    """Current and longest run of scheduled days done (or, for weekly habits,
    of weeks that met their target). Days not scheduled don't break a run,
    and today doesn't break it until it's over."""
    start = date.fromisoformat(habit.get("start_date") or iso(today))
    last_day = min(today, date.fromisoformat(habit["end_date"])) if habit.get("end_date") else today
    monthly = habit.get("frequency") == "monthly"
    if flexible(habit):
        unit = "months" if monthly else "weeks"
        periods = []
        first, last = period_of(habit, start)
        while first <= last_day:
            count = sum(1 for key in ticks if iso(first) <= key <= iso(last))
            periods.append((first, count >= weekly_target(habit), last >= today))
            first, last = period_of(habit, last + timedelta(days=1))
    else:
        # A monthly habit on a set date is due once a month.
        unit = "months" if monthly else "days"
        periods = []
        day = start
        while day <= last_day:
            if scheduled_on(habit, day):
                periods.append((day, iso(day) in ticks, day == today))
            day += timedelta(days=1)

    longest = run = 0
    longest_end = run_start = None
    for when, met, _ in periods:
        if met:
            run_start = run_start if run else when
            run += 1
            if run > longest:
                longest, longest_end = run, when
        else:
            run = 0
    # Current run, counting back from today; an unfinished today/this week is skipped.
    current = 0
    since = None
    for when, met, ongoing in reversed(periods):
        if met:
            current += 1
            since = when
        elif ongoing:
            continue
        else:
            break
    return {
        "unit": unit,
        "current": current,
        "current_since": iso(since) if since else None,
        "longest": longest,
        "longest_month": iso(longest_end)[:7] if longest_end else None,
    }


@router.get("/{habit_id}/stats")
async def habit_stats(habit_id: str, user: CurrentUser, today: Today, request: Request, month: str | None = None):
    """Everything on one habit's page (HabitDetails.html)."""
    db = request.app.state.db
    habit = await get_owned(db.habits, habit_id, user, "habit")
    month = month or iso(today)[:7]
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month):
        raise HTTPException(status_code=422, detail="Use a month like 2026-12.")
    month_first = date.fromisoformat(f"{month}-01")
    month_last = (month_first.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)

    history_start = min(month_first, today - timedelta(days=7 * 12 + 7))
    if habit.get("start_date"):
        history_start = min(history_start, date.fromisoformat(habit["start_date"]))
    ticks = (await done_dates(db, [habit["_id"]], history_start, max(today, month_last)))[habit["_id"]]

    last_30 = [today - timedelta(days=offset) for offset in range(29, -1, -1)]
    counted = [d for d in last_30 if scheduled_on(habit, d) and (d < today or iso(d) in ticks)]
    if flexible(habit):
        recent = range_counts(habit, [d for d in last_30 if d < today or iso(d) in ticks], today, ticks)
        rate = round(100 * recent["done"] / recent["total"]) if recent["total"] else None
    else:
        rate = round(100 * sum(1 for d in counted if iso(d) in ticks) / len(counted)) if counted else None

    # Monthly habits count this month instead of this week.
    first, last = period_of(habit, today)
    this_week = [first + timedelta(days=offset) for offset in range((last - first).days + 1)]
    week_counts = range_counts(habit, this_week, today, ticks)

    weeks = []
    for back in range(11, -1, -1):
        start = week_start(today) - timedelta(days=7 * back)
        span = [start + timedelta(days=offset) for offset in range(7)]
        weeks.append({"start": iso(start), "done": sum(1 for d in span if iso(d) in ticks)})

    month_days = [month_first + timedelta(days=offset) for offset in range((month_last - month_first).days + 1)]
    # A habit with an end: how the whole run went (Step 59).
    run = None
    if habit.get("end_date") and habit.get("start_date"):
        run_first, run_last = date.fromisoformat(habit["start_date"]), date.fromisoformat(habit["end_date"])
        span = [run_first + timedelta(days=offset) for offset in range((run_last - run_first).days + 1)]
        counts = range_counts(habit, span, today, ticks)
        run = {
            "day": max(0, min(len(span), (today - run_first).days + 1)),
            "days": len(span),
            "finished": today > run_last,
            "done": counts["done"],
            "due": counts["total"],
        }
    return {
        "run": run,
        **habit_out(habit),
        "streak": _streaks(habit, ticks, today),
        "completion_rate": rate,
        "this_week": {
            "done": week_counts["done"],
            "scheduled": week_counts["total"],
            "today_open": scheduled_on(habit, today) and iso(today) not in ticks,
            "period": "month" if habit.get("frequency") == "monthly" else "week",
        },
        "month": month,
        "calendar": [{"date": iso(d), "state": day_state(habit, d, today, ticks)} for d in month_days],
        "weeks": weeks,
        "today": iso(today),
        "done_today": iso(today) in ticks,
    }
