"""Habits (PRD: habit tracker). This step covers creating, listing, editing and
ticking them off; the habit pages and history come with the Habits step.

How often a habit happens:
- daily:  every day from its start date
- days:   on the weekdays picked (0 = Monday ... 6 = Sunday). Days not picked
          are never counted as missed.
- weekly: N times a week, on any days. It shows each day until it has been
          done N times that week (weeks start on Monday).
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
    frequency: Literal["daily", "days", "weekly"] = "daily"
    days: list[int] = Field(default_factory=list)
    times_per_week: int | None = Field(default=None, ge=1, le=7)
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

    @field_validator("start_date")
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
        if self.frequency != "days":
            self.days = []
        if self.frequency != "weekly":
            self.times_per_week = None
        return self


class LogInput(BaseModel):
    date: str | None = Field(default=None, description="YYYY-MM-DD; defaults to today")


def week_start(day: date) -> date:
    return day - timedelta(days=day.weekday())


def scheduled_on(habit: dict, day: date) -> bool:
    """Whether the habit is due on `day` (ignoring how often it was done)."""
    if habit.get("archived"):
        return False
    if habit.get("start_date") and iso(day) < habit["start_date"]:
        return False
    frequency = habit.get("frequency", "daily")
    if frequency == "days":
        return day.weekday() in habit.get("days", [])
    return True


async def done_dates(db, habit_ids: list, start: date, end: date) -> dict:
    """{habit_id: set of "YYYY-MM-DD"} for ticks between start and end."""
    found: dict = {habit_id: set() for habit_id in habit_ids}
    cursor = db.habit_logs.find({"habit_id": {"$in": habit_ids}, "date": {"$gte": iso(start), "$lte": iso(end)}})
    async for log in cursor:
        found.setdefault(log["habit_id"], set()).add(log["date"])
    return found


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
        "reminder": doc.get("reminder"),
        "start_date": doc.get("start_date"),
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
    result = await db.habits.insert_one(doc)
    doc["_id"] = result.inserted_id
    return habit_out(doc)


@router.get("")
async def list_habits(user: CurrentUser, request: Request):
    cursor = request.app.state.db.habits.find({"owner_id": user["_id"], "archived": False}).sort("created_at", 1)
    return [habit_out(doc) async for doc in cursor]


@router.put("/{habit_id}")
async def update_habit(habit_id: str, data: HabitInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    habit = await get_owned(db.habits, habit_id, user, "habit")
    changes = {
        **data.model_dump(exclude={"journey_id"}),
        "journey_id": await owned_journey_id(db, data.journey_id, user),
        "start_date": data.start_date or habit.get("start_date") or iso(today),
    }
    await db.habits.update_one({"_id": habit["_id"]}, {"$set": changes})
    habit.update(changes)
    return habit_out(habit)


@router.delete("/{habit_id}", status_code=status.HTTP_204_NO_CONTENT)
async def archive_habit(habit_id: str, user: CurrentUser, request: Request):
    """Archives rather than deletes, so past ticks still count as days you showed up."""
    db = request.app.state.db
    habit = await get_owned(db.habits, habit_id, user, "habit")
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
    return {"habit_id": habit_id, "date": iso(day), "done": True}


@router.delete("/{habit_id}/log/{day}")
async def untick_habit(habit_id: str, day: str, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    habit = await get_owned(db.habits, habit_id, user, "habit")
    when = editable_day(day, today)
    await db.habit_logs.delete_many({"habit_id": habit["_id"], "date": iso(when)})
    return {"habit_id": habit_id, "date": iso(when), "done": False}
