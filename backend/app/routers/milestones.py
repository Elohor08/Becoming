"""Milestones (PRD 11.3): the stops on a journey's path.

Completing one records the date, an optional private note ("What did it
take?") and whether it goes on the member's Becoming Timeline. The note is
private content: it is never copied into activity events or shown to others.
Evidence (pictures or documents, up to five) is attached when completing it;
see routers/uploads.py for who can see those files.
"""

from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.routers.journeys import milestone_out
from app.routers.uploads import MAX_EVIDENCE, evidence_entry, owned_upload, remove_evidence_of, remove_upload_id
from app.services.activity import record
from app.services.share_links import forget_shares
from app.services.days import Today, iso
from app.services.owned import get_owned
from app.services.notify import notify
from app.services.progress import stops_for

router = APIRouter(prefix="/api/milestones", tags=["Milestones"])


def _date(value: str | None) -> str | None:
    if not value:
        return None
    try:
        date.fromisoformat(value)
    except ValueError:
        raise ValueError("Use a date like 2027-01-31.")
    return value


class MilestoneFields(BaseModel):
    title: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    due_date: str | None = None

    @field_validator("title")
    @classmethod
    def tidy_title(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Give your milestone a name.")
        return value

    @field_validator("description")
    @classmethod
    def tidy_description(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @field_validator("due_date")
    @classmethod
    def valid_due(cls, value: str | None) -> str | None:
        return _date(value)


class MilestoneCreate(MilestoneFields):
    goal_id: str


class MilestoneStatus(BaseModel):
    completed: bool
    completed_on: str | None = None
    note: str | None = Field(default=None, max_length=1000)
    on_timeline: bool = False
    # Uploads with purpose "evidence". Leave out to keep what's attached.
    evidence_ids: list[str] | None = Field(default=None, max_length=MAX_EVIDENCE)

    @field_validator("completed_on")
    @classmethod
    def valid_date(cls, value: str | None) -> str | None:
        return _date(value)

    @field_validator("note")
    @classmethod
    def tidy_note(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_milestone(data: MilestoneCreate, user: CurrentUser, request: Request):
    db = request.app.state.db
    goal = await get_owned(db.goals, data.goal_id, user, "goal")
    order = await db.milestones.count_documents({"goal_id": goal["_id"]})
    doc = {
        "owner_id": user["_id"],
        "journey_id": goal["journey_id"],
        "goal_id": goal["_id"],
        **data.model_dump(exclude={"goal_id"}),
        "completed_on": None,
        "note": None,
        "on_timeline": False,
        "order": order,
        "created_at": datetime.now(timezone.utc),
    }
    doc["_id"] = (await db.milestones.insert_one(doc)).inserted_id
    await record(db, user["_id"], "milestone_added", journey_id=goal["journey_id"], goal_id=goal["_id"], milestone_id=doc["_id"], data={"title": doc["title"]})
    return milestone_out(doc)


@router.put("/{milestone_id}")
async def update_milestone(milestone_id: str, data: MilestoneFields, user: CurrentUser, request: Request):
    db = request.app.state.db
    milestone = await get_owned(db.milestones, milestone_id, user, "milestone")
    changes = data.model_dump()
    await db.milestones.update_one({"_id": milestone["_id"]}, {"$set": changes})
    milestone.update(changes)
    return milestone_out(milestone)


async def _next_stop(db, user, done: dict) -> None:
    """Journey activities: "Your next stop is ready" after a stop is reached."""
    goals = [g async for g in db.goals.find({"journey_id": done["journey_id"], "owner_id": user["_id"]})]
    stops = stops_for(goals, [m async for m in db.milestones.find({"journey_id": done["journey_id"], "owner_id": user["_id"]})])
    upcoming = next((s for s in stops if not s.get("completed_on") and s["_id"] != done["_id"]), None)
    if upcoming:
        await notify(db, user["_id"], "next_stop", None, snippet=upcoming["title"], link=f"/journeys/{done['journey_id']}", extra={"title": upcoming["title"]})


@router.put("/{milestone_id}/status")
async def set_status(milestone_id: str, data: MilestoneStatus, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    milestone = await get_owned(db.milestones, milestone_id, user, "milestone")
    if data.completed:
        when = data.completed_on or iso(today)
        if when > iso(today + timedelta(days=1)):
            raise HTTPException(status_code=422, detail="You can't complete a milestone in the future.")
        changes = {"completed_on": when, "note": data.note, "on_timeline": data.on_timeline}
        if data.evidence_ids is not None:
            files = [await owned_upload(db, raw, user, "evidence") for raw in dict.fromkeys(data.evidence_ids)]
            kept = {f["_id"] for f in files}
            for old in milestone.get("evidence_ids", []):
                if old not in kept:
                    await remove_upload_id(db, old, user["_id"])  # Taken off: the file goes too.
            changes["evidence_ids"] = [f["_id"] for f in files]
            changes["evidence"] = [evidence_entry(f) for f in files]
        if not milestone.get("completed_on"):
            await _next_stop(db, user, milestone)
            await record(
                db, user["_id"], "milestone_completed",
                journey_id=milestone["journey_id"], goal_id=milestone["goal_id"], milestone_id=milestone["_id"],
                data={"title": milestone["title"]},
            )
    else:
        changes = {"completed_on": None, "on_timeline": False}
    await db.milestones.update_one({"_id": milestone["_id"]}, {"$set": changes})
    milestone.update(changes)
    return milestone_out(milestone)


@router.delete("/{milestone_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_milestone(milestone_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    milestone = await get_owned(db.milestones, milestone_id, user, "milestone")
    await remove_evidence_of(db, [milestone])
    await forget_shares(db, [milestone["_id"]])
    await db.milestones.delete_many({"_id": milestone["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
