"""Goals (PRD 11): outcomes within a journey, each with milestones."""

from datetime import date

from fastapi import APIRouter, Request, Response, status
from pydantic import BaseModel, Field, field_validator, model_validator

from app.deps import CurrentUser
from app.routers.journeys import add_goal, milestone_out
from app.routers.uploads import remove_evidence_of
from app.services.share_links import forget_shares
from app.services.activity import record
from app.services.days import Today, iso, today_in
from app.services.owned import get_owned
from app.services.progress import goal_status, ordered

router = APIRouter(prefix="/api/goals", tags=["Goals"])


def _date(value: str | None) -> str | None:
    if not value:
        return None
    try:
        date.fromisoformat(value)
    except ValueError:
        raise ValueError("Use a date like 2027-01-31.")
    return value


class GoalFields(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    start_date: str | None = None
    deadline: str | None = None

    @field_validator("title")
    @classmethod
    def tidy_title(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Give your goal a name.")
        return value

    @field_validator("description")
    @classmethod
    def tidy_description(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @field_validator("start_date", "deadline")
    @classmethod
    def valid_dates(cls, value: str | None) -> str | None:
        return _date(value)

    @model_validator(mode="after")
    def deadline_after_start(self):
        if self.start_date and self.deadline and self.deadline < self.start_date:
            raise ValueError("The deadline can't be before the start date.")
        return self


class GoalCreate(GoalFields):
    journey_id: str
    milestones: list[str] = Field(default_factory=list, max_length=20)

    @field_validator("milestones")
    @classmethod
    def tidy_milestones(cls, value: list[str]) -> list[str]:
        cleaned = [" ".join(item.split()) for item in value]
        if any(len(item) > 120 for item in cleaned):
            raise ValueError("Keep each milestone under 120 characters.")
        return [item for item in cleaned if item]


class GoalComplete(BaseModel):
    completed: bool


def goal_out(goal: dict, milestones: list[dict], today: date) -> dict:
    return {
        "id": str(goal["_id"]),
        "journey_id": str(goal["journey_id"]),
        "title": goal["title"],
        "description": goal.get("description"),
        "start_date": goal.get("start_date"),
        "deadline": goal.get("deadline"),
        "completed_on": goal.get("completed_on"),
        "status": goal_status(goal, milestones, today),
        "created_at": goal["created_at"],
    }


ACTIVITY_TEXT = {
    "goal_created": lambda e: "Goal created",
    "goal_completed": lambda e: "Goal completed",
    "goal_reopened": lambda e: "Goal reopened",
    "milestone_completed": lambda e: f"Milestone completed: {e['data'].get('title', '')}",
    "milestone_added": lambda e: f"Milestone added: {e['data'].get('title', '')}",
    "deadline_moved": lambda e: (
        f"Deadline moved from {e['data'].get('from_label')} to {e['data'].get('to_label')}"
        if e["data"].get("from")
        else f"Deadline set to {e['data'].get('to_label')}"
        if e["data"].get("to")
        else "Deadline removed"
    ),
}


def short(value: str | None) -> str | None:
    if not value:
        return None
    day = date.fromisoformat(value)
    return f"{day.day} {day.strftime('%b')}"


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_goal(data: GoalCreate, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    journey = await get_owned(db.journeys, data.journey_id, user, "journey")
    goal = await add_goal(
        db, user, journey, data.title,
        description=data.description, start_date=data.start_date, deadline=data.deadline,
        milestones=data.milestones, today=today,
    )
    return goal_out(goal, [], today)


@router.get("/{goal_id}")
async def goal_details(goal_id: str, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    goal = await get_owned(db.goals, goal_id, user, "goal")
    journey = await db.journeys.find_one({"_id": goal["journey_id"], "owner_id": user["_id"]})
    milestones = ordered([m async for m in db.milestones.find({"goal_id": goal["_id"], "owner_id": user["_id"]})])
    tasks = [t async for t in db.tasks.find({"goal_id": goal["_id"], "owner_id": user["_id"]}).sort("created_at", 1)]
    events = [e async for e in db.activity_events.find({"goal_id": goal["_id"], "owner_id": user["_id"]}).sort("created_at", -1)]

    return {
        **goal_out(goal, milestones, today),
        "journey": {
            "id": str(journey["_id"]),
            "title": journey["title"],
            "visibility": journey.get("visibility", "private"),
        }
        if journey
        else None,
        "milestones": [milestone_out(m) for m in milestones],
        "tasks": [
            {"id": str(t["_id"]), "title": t["title"], "due_date": t.get("due_date"), "done": t.get("done_on") is not None, "done_on": t.get("done_on")}
            for t in tasks
        ],
        "activity": [
            {
                "type": e["type"],
                "text": ACTIVITY_TEXT.get(e["type"], lambda _: e["type"])(e),
                "created_at": e["created_at"],
                # The day it happened where the member is.
                "date": iso(today_in(user.get("timezone"), e["created_at"])),
            }
            for e in events
        ],
    }


@router.put("/{goal_id}")
async def update_goal(goal_id: str, data: GoalFields, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    goal = await get_owned(db.goals, goal_id, user, "goal")
    changes = data.model_dump()
    changes["start_date"] = data.start_date or goal.get("start_date")
    if data.deadline != goal.get("deadline"):
        await record(
            db, user["_id"], "deadline_moved", journey_id=goal["journey_id"], goal_id=goal["_id"],
            data={"from": goal.get("deadline"), "to": data.deadline, "from_label": short(goal.get("deadline")), "to_label": short(data.deadline)},
        )
    await db.goals.update_one({"_id": goal["_id"]}, {"$set": changes})
    goal.update(changes)
    milestones = [m async for m in db.milestones.find({"goal_id": goal["_id"], "owner_id": user["_id"]})]
    return goal_out(goal, milestones, today)


@router.post("/{goal_id}/complete")
async def complete_goal(goal_id: str, data: GoalComplete, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    goal = await get_owned(db.goals, goal_id, user, "goal")
    completed_on = (goal.get("completed_on") or iso(today)) if data.completed else None
    if bool(goal.get("completed_on")) != data.completed:
        await record(db, user["_id"], "goal_completed" if data.completed else "goal_reopened", journey_id=goal["journey_id"], goal_id=goal["_id"])
    await db.goals.update_one({"_id": goal["_id"]}, {"$set": {"completed_on": completed_on}})
    goal["completed_on"] = completed_on
    milestones = [m async for m in db.milestones.find({"goal_id": goal["_id"], "owner_id": user["_id"]})]
    return goal_out(goal, milestones, today)


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_goal(goal_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    goal = await get_owned(db.goals, goal_id, user, "goal")
    gone = [m async for m in db.milestones.find({"goal_id": goal["_id"], "owner_id": user["_id"]})]
    await remove_evidence_of(db, gone)
    await forget_shares(db, [m["_id"] for m in gone])
    await db.milestones.delete_many({"goal_id": goal["_id"], "owner_id": user["_id"]})
    await db.tasks.update_many({"goal_id": goal["_id"], "owner_id": user["_id"]}, {"$set": {"goal_id": None}})
    await db.goals.delete_many({"_id": goal["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# Not an endpoint: a guard used by tasks.py.
async def owned_goal(db, goal_id: str | None, user: dict) -> dict | None:
    if not goal_id:
        return None
    return await get_owned(db.goals, goal_id, user, "goal")

