"""Journeys (PRD 10): who you want to become, with goals, milestones (the
stops on the path) and habits.

Privacy: journeys are private unless the owner makes them public. Every
endpoint here only ever reads and writes the signed-in member's own
journeys. Public journeys become visible to others when profiles and the
community arrive; that reading will go through its own endpoints.
"""

import re
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Request, Response, status
from pydantic import BaseModel, Field, field_validator, model_validator

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.services.share_links import forget_shares
from app.services.activity import record
from app.services.days import Today, iso
from app.routers.habits import in_order
from app.routers.uploads import evidence_out, owned_upload, remove_evidence_of, remove_upload_id
from app.services.owned import get_owned
from app.services.progress import goal_status, ordered, progress_by_journey, stops_for, summary

router = APIRouter(prefix="/api/journeys", tags=["Journeys"])

# Each journey gets a time of day so they're easy to tell apart (DESIGN-SYSTEM.md).
SCENES = ["sunrise", "day", "dusk", "night"]
Status = Literal["not_started", "active", "paused", "completed", "archived"]


def _date(value: str | None) -> str | None:
    if not value:
        return None
    try:
        date.fromisoformat(value)
    except ValueError:
        raise ValueError("Use a date like 2027-01-31.")
    return value


def _tidy(value: str | None) -> str | None:
    return (value or "").strip() or None


class JourneyInput(BaseModel):
    """The fields onboarding (step 7) sends. Everything else has a default."""

    title: str = Field(min_length=3, max_length=120)
    category: str
    target_month: str | None = Field(default=None, description="YYYY-MM")
    aspiration: str | None = Field(default=None, max_length=80)

    @field_validator("title")
    @classmethod
    def tidy_title(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 3:
            raise ValueError("Give your journey a title of at least 3 characters.")
        return value

    @field_validator("category")
    @classmethod
    def known_category(cls, value: str) -> str:
        if value not in CATEGORIES:
            raise ValueError("Choose a category from the list.")
        return value

    @field_validator("target_month")
    @classmethod
    def valid_month(cls, value: str | None) -> str | None:
        if not value:
            return None
        if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", value):
            raise ValueError("Use a month like 2027-06.")
        return value

    @field_validator("aspiration")
    @classmethod
    def tidy_aspiration(cls, value: str | None) -> str | None:
        return _tidy(value)


class JourneyDetailsInput(JourneyInput):
    description: str | None = Field(default=None, max_length=1000)
    why: str | None = Field(default=None, max_length=1000)
    status: Status = "active"
    scene: Literal["sunrise", "day", "dusk", "night"] | None = None
    # An uploaded cover picture (purpose "journey_cover"); shown instead of the scene.
    cover_upload_id: str | None = None
    start_date: str | None = None
    target_date: str | None = None
    identity_id: str | None = None
    visibility: Literal["private", "public"] = "private"

    @field_validator("start_date", "target_date")
    @classmethod
    def valid_dates(cls, value: str | None) -> str | None:
        return _date(value)

    @field_validator("description", "why")
    @classmethod
    def tidy_text(cls, value: str | None) -> str | None:
        return _tidy(value)

    @model_validator(mode="after")
    def target_after_start(self):
        if self.start_date and self.target_date and self.target_date < self.start_date:
            raise ValueError("The target date can't be before the start date.")
        return self


class MilestoneDraft(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=280)
    due_date: str | None = None

    @field_validator("due_date")
    @classmethod
    def valid_due(cls, value: str | None) -> str | None:
        return _valid_day(value)

    @field_validator("title")
    @classmethod
    def tidy(cls, value: str) -> str:
        return " ".join(value.split())


class GoalDraft(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    deadline: str | None = None
    milestones: list[MilestoneDraft] = Field(default_factory=list, max_length=20)

    @field_validator("title")
    @classmethod
    def tidy(cls, value: str) -> str:
        return " ".join(value.split())

    @field_validator("deadline")
    @classmethod
    def valid_deadline(cls, value: str | None) -> str | None:
        return _valid_day(value)


def _valid_day(value: str | None) -> str | None:
    if not value:
        return None
    try:
        return date.fromisoformat(value).isoformat()
    except ValueError:
        raise ValueError("Use a date like 2027-03-31.")


class JourneyCreate(JourneyDetailsInput):
    goals: list[GoalDraft] = Field(default_factory=list, max_length=20)
    habit_ids: list[str] = Field(default_factory=list, max_length=30)


def journey_out(doc: dict) -> dict:
    target_month = doc.get("target_month") or (doc["target_date"][:7] if doc.get("target_date") else None)
    return {
        "id": str(doc["_id"]),
        "title": doc["title"],
        "category": doc["category"],
        "description": doc.get("description"),
        "why": doc.get("why"),
        "target_month": target_month,
        "target_date": doc.get("target_date"),
        "start_date": doc.get("start_date"),
        "aspiration": doc.get("aspiration"),
        "identity_id": str(doc["identity_id"]) if doc.get("identity_id") else None,
        "scene": doc.get("scene", "sunrise"),
        "cover_id": str(doc["cover_upload_id"]) if doc.get("cover_upload_id") else None,
        "visibility": doc.get("visibility", "private"),
        "status": doc.get("status", "active"),
        "completed_on": doc.get("completed_on"),
        "created_at": doc["created_at"],
    }


async def _identity_id(db, identity_id: str | None, user: dict):
    if not identity_id:
        return None
    identity = await get_owned(db.identities, identity_id, user, "identity")
    return identity["_id"]


async def _cover_id(db, upload_id: str | None, user: dict):
    doc = await owned_upload(db, upload_id, user, "journey_cover")
    return doc["_id"] if doc else None


async def create_journey_for(db, user: dict, data: JourneyInput, today: date | None = None) -> dict:
    existing = await db.journeys.count_documents({"owner_id": user["_id"]})
    details = data if isinstance(data, JourneyDetailsInput) else None
    status_value = details.status if details else "active"
    now = datetime.now(timezone.utc)
    doc = {
        "owner_id": user["_id"],
        "title": data.title,
        "category": data.category,
        "target_month": data.target_month,
        "aspiration": data.aspiration,
        "description": details.description if details else None,
        "why": details.why if details else None,
        "start_date": (details.start_date if details else None) or (iso(today) if today else None),
        "target_date": details.target_date if details else None,
        "identity_id": await _identity_id(db, details.identity_id, user) if details else None,
        "scene": (details.scene if details and details.scene else None) or SCENES[existing % len(SCENES)],
        "cover_upload_id": (await _cover_id(db, details.cover_upload_id, user)) if details else None,
        # Journeys are private unless the owner changes it (BACKEND.md).
        "visibility": details.visibility if details else "private",
        "status": status_value,
        "completed_on": iso(today) if (status_value == "completed" and today) else None,
        "created_at": now,
    }
    result = await db.journeys.insert_one(doc)
    doc["_id"] = result.inserted_id
    if status_value == "active":
        await record(db, user["_id"], "journey_started", journey_id=doc["_id"])
    return doc


async def add_goal(db, user: dict, journey: dict, title: str, *, description=None, start_date=None, deadline=None, milestones=(), today: date):
    order = await db.goals.count_documents({"journey_id": journey["_id"]})
    goal = {
        "owner_id": user["_id"],
        "journey_id": journey["_id"],
        "title": title,
        "description": description,
        "start_date": start_date or iso(today),
        "deadline": deadline,
        "completed_on": None,
        "order": order,
        "created_at": datetime.now(timezone.utc),
    }
    goal["_id"] = (await db.goals.insert_one(goal)).inserted_id
    for index, item in enumerate(milestones):
        # A milestone is a title, or {"title", "due_date"} from a journey draft.
        if isinstance(item, dict):
            milestone_title, due, about = item["title"], item.get("due_date"), item.get("description")
        else:
            milestone_title, due, about = item, None, None
        await db.milestones.insert_one(
            {
                "owner_id": user["_id"],
                "journey_id": journey["_id"],
                "goal_id": goal["_id"],
                "title": milestone_title,
                "description": about,
                "due_date": due,
                "completed_on": None,
                "note": None,
                "on_timeline": False,
                "order": index,
                "created_at": datetime.now(timezone.utc),
            }
        )
    await record(db, user["_id"], "goal_created", journey_id=journey["_id"], goal_id=goal["_id"])
    return goal


def milestone_out(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "goal_id": str(doc["goal_id"]),
        "journey_id": str(doc["journey_id"]),
        "title": doc["title"],
        "description": doc.get("description"),
        "due_date": doc.get("due_date"),
        "completed_on": doc.get("completed_on"),
        "done": doc.get("completed_on") is not None,
        "on_timeline": doc.get("on_timeline", False),
        "evidence": evidence_out(doc),
        # The private note goes only to its owner, and only on the milestone itself.
        "note": doc.get("note"),
    }


def schedule_label(habit: dict) -> str:
    frequency = habit.get("frequency", "daily")
    if frequency == "days":
        names = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"]
        days = habit.get("days", [])
        return names[days[0]] if len(days) == 1 else ", ".join(names[d][:3] for d in days)
    if frequency == "weekly":
        times = habit.get("times_per_week") or 1
        return "Once a week" if times == 1 else f"{times} times a week"
    if frequency == "interval":
        return f"Every {habit.get('every_days') or 2} days"
    if frequency == "monthly":
        if habit.get("monthly_mode") == "date":
            return f"Monthly, on the {ordinal(habit.get('month_day') or 1)}"
        times = habit.get("times_per_month") or 1
        return "Once a month" if times == 1 else f"{times} times a month"
    return "Daily"


def ordinal(n: int) -> str:
    suffix = "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")
    return f"{n}{suffix}"


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_journey(data: JourneyCreate, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    journey = await create_journey_for(db, user, data, today)
    for goal in data.goals:
        await add_goal(
            db, user, journey, goal.title, deadline=goal.deadline,
            milestones=[{"title": m.title, "description": m.description, "due_date": m.due_date} for m in goal.milestones], today=today,
        )
    for habit_id in data.habit_ids:
        habit = await get_owned(db.habits, habit_id, user, "habit")
        await db.habits.update_one({"_id": habit["_id"]}, {"$set": {"journey_id": journey["_id"]}})
    return journey_out(journey)


@router.get("")
async def list_my_journeys(user: CurrentUser, request: Request):
    db = request.app.state.db
    journeys = [doc async for doc in db.journeys.find({"owner_id": user["_id"]}).sort("created_at", 1)]
    progress = await progress_by_journey(db, user["_id"], [j["_id"] for j in journeys])
    return [{**journey_out(j), **progress[j["_id"]]} for j in journeys]


@router.get("/{journey_id}")
async def journey_details(journey_id: str, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    journey = await get_owned(db.journeys, journey_id, user, "journey")
    goals = [g async for g in db.goals.find({"owner_id": user["_id"], "journey_id": journey["_id"]})]
    milestones = [m async for m in db.milestones.find({"owner_id": user["_id"], "journey_id": journey["_id"]})]
    stops = stops_for(goals, milestones)

    identity = None
    if journey.get("identity_id"):
        found = await db.identities.find_one({"_id": journey["identity_id"], "owner_id": user["_id"]})
        identity = {"id": str(found["_id"]), "title": found["title"]} if found else None

    week_ago = iso(today - timedelta(days=6))
    habits = []
    for habit in in_order([h async for h in db.habits.find({"owner_id": user["_id"], "journey_id": journey["_id"], "archived": False})]):
        done = await db.habit_logs.count_documents({"habit_id": habit["_id"], "date": {"$gte": week_ago, "$lte": iso(today)}})
        habits.append({"id": str(habit["_id"]), "title": habit["title"], "schedule": schedule_label(habit), "done_last_7_days": done})

    return {
        **journey_out(journey),
        **summary(stops),
        "identity": identity,
        "stops": [{**milestone_out(stop), "goal_title": stop["goal_title"]} for stop in stops],
        "goals": [
            {
                "id": str(goal["_id"]),
                "title": goal["title"],
                "deadline": goal.get("deadline"),
                "status": goal_status(goal, [m for m in milestones if m["goal_id"] == goal["_id"]], today),
                "milestones_total": sum(1 for m in milestones if m["goal_id"] == goal["_id"]),
                "milestones_done": sum(1 for m in milestones if m["goal_id"] == goal["_id"] and m.get("completed_on")),
            }
            for goal in ordered(goals)
        ],
        "habits": habits,
    }


@router.put("/{journey_id}")
async def update_journey(journey_id: str, data: JourneyDetailsInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    journey = await get_owned(db.journeys, journey_id, user, "journey")
    changes = {
        "title": data.title,
        "category": data.category,
        "description": data.description,
        "why": data.why,
        "aspiration": data.aspiration,
        "status": data.status,
        "start_date": data.start_date or journey.get("start_date"),
        "target_date": data.target_date,
        "target_month": data.target_date[:7] if data.target_date else data.target_month,
        "identity_id": await _identity_id(db, data.identity_id, user),
        "scene": data.scene or journey.get("scene", "sunrise"),
        "cover_upload_id": await _cover_id(db, data.cover_upload_id, user),
        "visibility": data.visibility,
    }
    if journey.get("cover_upload_id") and journey["cover_upload_id"] != changes["cover_upload_id"]:
        await remove_upload_id(db, journey["cover_upload_id"], user["_id"])  # The old picture goes.
    if data.status == "completed" and journey.get("status") != "completed":
        changes["completed_on"] = iso(today)
        await record(db, user["_id"], "journey_completed", journey_id=journey["_id"])
    elif data.status != "completed":
        changes["completed_on"] = None
    if data.status == "active" and journey.get("status") == "not_started":
        await record(db, user["_id"], "journey_started", journey_id=journey["_id"])
    await db.journeys.update_one({"_id": journey["_id"]}, {"$set": changes})
    journey.update(changes)
    return journey_out(journey)


@router.delete("/{journey_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_journey(journey_id: str, user: CurrentUser, request: Request):
    """Deletes the journey with its goals and milestones. Habits and tasks stay,
    just no longer linked to it."""
    db = request.app.state.db
    journey = await get_owned(db.journeys, journey_id, user, "journey")
    gone = [m async for m in db.milestones.find({"journey_id": journey["_id"], "owner_id": user["_id"]})]
    await remove_evidence_of(db, gone)
    await forget_shares(db, [m["_id"] for m in gone])
    await remove_upload_id(db, journey.get("cover_upload_id"), user["_id"])
    await db.milestones.delete_many({"journey_id": journey["_id"], "owner_id": user["_id"]})
    await db.goals.delete_many({"journey_id": journey["_id"], "owner_id": user["_id"]})
    await db.habits.update_many({"journey_id": journey["_id"], "owner_id": user["_id"]}, {"$set": {"journey_id": None}})
    await db.tasks.update_many({"journey_id": journey["_id"], "owner_id": user["_id"]}, {"$set": {"journey_id": None, "goal_id": None}})
    await db.journeys.delete_many({"_id": journey["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)

