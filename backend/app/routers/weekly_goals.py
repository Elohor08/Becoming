"""Weekly goals (HabitsOverview.html, "Weekly goals"): one-off things for a
week, alongside daily habits. Private to their owner, like habits."""

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.services.days import iso, parse_day
from app.services.owned import get_owned

router = APIRouter(prefix="/api/weekly-goals", tags=["Weekly goals"])

MAX_PER_WEEK = 12


def _tidy(value: str) -> str:
    value = " ".join(value.split())
    if len(value) < 2:
        raise ValueError("Give it a few words.")
    return value


class WeeklyGoalInput(BaseModel):
    week_start: str = Field(description="The Monday of the week, YYYY-MM-DD")
    title: str = Field(min_length=2, max_length=80)

    @field_validator("title")
    @classmethod
    def tidy(cls, value: str) -> str:
        return _tidy(value)

    @field_validator("week_start")
    @classmethod
    def monday(cls, value: str) -> str:
        try:
            day = date.fromisoformat(value)
        except ValueError:
            raise ValueError("Use a date like 2026-12-14.")
        return iso(day - timedelta(days=day.weekday()))


class WeeklyGoalUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=80)
    done: bool | None = None

    @field_validator("title")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return _tidy(value) if value is not None else None


def goal_out(doc: dict) -> dict:
    return {"id": str(doc["_id"]), "week_start": doc["week_start"], "title": doc["title"], "done": doc.get("done", False)}


@router.get("")
async def list_weekly_goals(start: str, end: str, user: CurrentUser, request: Request):
    """Goals for every week that overlaps start..end."""
    first, last = parse_day(start), parse_day(end)
    first_monday = first - timedelta(days=first.weekday())
    cursor = request.app.state.db.weekly_goals.find(
        {"owner_id": user["_id"], "week_start": {"$gte": iso(first_monday), "$lte": iso(last)}}
    ).sort("created_at", 1)
    return [goal_out(doc) async for doc in cursor]


@router.post("", status_code=status.HTTP_201_CREATED)
async def add_weekly_goal(data: WeeklyGoalInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    if await db.weekly_goals.count_documents({"owner_id": user["_id"], "week_start": data.week_start}) >= MAX_PER_WEEK:
        raise HTTPException(status_code=422, detail=f"Keep it to {MAX_PER_WEEK} goals a week.")
    doc = {
        "owner_id": user["_id"],
        "week_start": data.week_start,
        "title": data.title,
        "done": False,
        "created_at": datetime.now(timezone.utc),
    }
    doc["_id"] = (await db.weekly_goals.insert_one(doc)).inserted_id
    return goal_out(doc)


@router.patch("/{goal_id}")
async def update_weekly_goal(goal_id: str, data: WeeklyGoalUpdate, user: CurrentUser, request: Request):
    db = request.app.state.db
    goal = await get_owned(db.weekly_goals, goal_id, user, "weekly goal")
    changes = {key: value for key, value in data.model_dump().items() if value is not None}
    if changes:
        await db.weekly_goals.update_one({"_id": goal["_id"]}, {"$set": changes})
        goal.update(changes)
    return goal_out(goal)


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_weekly_goal(goal_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    goal = await get_owned(db.weekly_goals, goal_id, user, "weekly goal")
    await db.weekly_goals.delete_many({"_id": goal["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
