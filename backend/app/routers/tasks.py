"""Tasks: one-off things to do, optionally with a due date, a journey and a
goal. Today shows tasks due today or overdue; the Tasks page shows them all."""

from datetime import date, datetime, timezone

from fastapi import APIRouter, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.services.days import Today, iso
from app.services.owned import get_owned, owned_journey_id


async def links(db, data, user: dict) -> dict:
    """Journey and goal links, checked to be the member's own. A goal brings its journey."""
    if data.goal_id:
        goal = await get_owned(db.goals, data.goal_id, user, "goal")
        return {"goal_id": goal["_id"], "journey_id": goal["journey_id"]}
    return {"goal_id": None, "journey_id": await owned_journey_id(db, data.journey_id, user)}

router = APIRouter(prefix="/api/tasks", tags=["Tasks"])


def _valid_date(value: str | None) -> str | None:
    if not value:
        return None
    try:
        date.fromisoformat(value)
    except ValueError:
        raise ValueError("Use a date like 2027-01-31.")
    return value


class TaskInput(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    due_date: str | None = Field(default=None, description="YYYY-MM-DD")
    journey_id: str | None = None
    goal_id: str | None = None

    @field_validator("title")
    @classmethod
    def tidy_title(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Give your task a name.")
        return value

    @field_validator("description")
    @classmethod
    def tidy_description(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @field_validator("due_date")
    @classmethod
    def valid_due(cls, value: str | None) -> str | None:
        return _valid_date(value)


class TaskDone(BaseModel):
    done: bool


def task_out(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "title": doc["title"],
        "description": doc.get("description"),
        "due_date": doc.get("due_date"),
        "journey_id": str(doc["journey_id"]) if doc.get("journey_id") else None,
        "goal_id": str(doc["goal_id"]) if doc.get("goal_id") else None,
        "done": doc.get("done_on") is not None,
        "done_on": doc.get("done_on"),
        "created_at": doc["created_at"],
    }


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_task(data: TaskInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    doc = {
        "owner_id": user["_id"],
        **data.model_dump(exclude={"journey_id", "goal_id"}),
        **await links(db, data, user),
        "done_on": None,
        "visibility": "private",
        "created_at": datetime.now(timezone.utc),
    }
    result = await db.tasks.insert_one(doc)
    doc["_id"] = result.inserted_id
    return task_out(doc)


@router.get("")
async def list_tasks(user: CurrentUser, request: Request):
    """All the member's tasks, with the names of their journey and goal for the
    Tasks page. Filtering (today, this week, overdue, by journey) is done there."""
    db = request.app.state.db
    tasks = [doc async for doc in db.tasks.find({"owner_id": user["_id"]}).sort("created_at", 1)]
    journey_ids = list({t["journey_id"] for t in tasks if t.get("journey_id")})
    goal_ids = list({t["goal_id"] for t in tasks if t.get("goal_id")})
    journeys = {j["_id"]: j["title"] async for j in db.journeys.find({"owner_id": user["_id"], "_id": {"$in": journey_ids}})} if journey_ids else {}
    goals = {g["_id"]: g["title"] async for g in db.goals.find({"owner_id": user["_id"], "_id": {"$in": goal_ids}})} if goal_ids else {}
    return [
        {**task_out(t), "journey_title": journeys.get(t.get("journey_id")), "goal_title": goals.get(t.get("goal_id"))}
        for t in tasks
    ]


@router.put("/{task_id}")
async def update_task(task_id: str, data: TaskInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    task = await get_owned(db.tasks, task_id, user, "task")
    changes = {**data.model_dump(exclude={"journey_id", "goal_id"}), **await links(db, data, user)}
    await db.tasks.update_one({"_id": task["_id"]}, {"$set": changes})
    task.update(changes)
    return task_out(task)


@router.patch("/{task_id}/done")
async def set_done(task_id: str, data: TaskDone, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    task = await get_owned(db.tasks, task_id, user, "task")
    # done_on is the member's own date, so it counts toward the right day.
    done_on = iso(today) if data.done else None
    if data.done and task.get("done_on"):
        done_on = task["done_on"]
    await db.tasks.update_one({"_id": task["_id"]}, {"$set": {"done_on": done_on}})
    task["done_on"] = done_on
    return task_out(task)


@router.delete("/{task_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_task(task_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    task = await get_owned(db.tasks, task_id, user, "task")
    await db.tasks.delete_many({"_id": task["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
