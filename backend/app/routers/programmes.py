"""30 Days of Becoming (ThirtyDays, ThirtyDaysJoin, ThirtyDaysDone)."""

from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.services import programme as p
from app.services.days import Today, iso, parse_day

router = APIRouter(prefix="/api/programme", tags=["30 Days of Becoming"])

INVITE_FOR = timedelta(days=30)  # The invitation shows once, to members who onboarded this recently.


class StartInput(BaseModel):
    pace: Literal["steady", "gentle", "own"] = "steady"


class SettingsInput(BaseModel):
    pace: Literal["steady", "gentle", "own"] | None = None
    reminder: bool | None = None
    paused: bool | None = None


class StepInput(BaseModel):
    done: bool = True
    note: str | None = Field(default=None, max_length=200)

    @field_validator("note")
    @classmethod
    def tidy(cls, value):
        value = " ".join((value or "").split())
        return value or None


async def _current(db, user) -> dict | None:
    docs = [d async for d in db.programmes.find({"owner_id": user["_id"]}).sort("round", -1).limit(1)]
    return docs[0] if docs else None


async def _ai_on(db, user) -> bool:
    saved = await db.ai_settings.find_one({"user_id": user["_id"]}) or {}
    return bool(saved.get("consented_at"))


async def _out(db, user, doc, today) -> dict:
    data = await p.view(db, user, doc, today, await _ai_on(db, user))
    if data["status"] == "done" and not doc.get("finished_at"):
        doc["finished_at"] = datetime.now(timezone.utc)
        await db.programmes.update_one({"_id": doc["_id"]}, {"$set": {"finished_at": doc["finished_at"]}})
    if data["status"] == "done":
        data["summary"] = await p.summary(db, user, doc, today)
        data["name"] = (user.get("name") or "").split(" ")[0]
    else:
        data["cohort"] = await p.cohort(db, doc, data["this_week"], today)
    return data


@router.get("")
async def get_programme(request: Request, user: CurrentUser, today: Today):
    db = request.app.state.db
    doc = await _current(db, user)
    onboarded = p.aware(user.get("onboarded_at"))
    recent = bool(onboarded and datetime.now(timezone.utc) - onboarded <= INVITE_FOR)
    return {
        "programme": await _out(db, user, doc, today) if doc else None,
        "invite": not doc and recent and not user.get("thirty_invited"),
        "card": not doc and not user.get("thirty_hidden"),
    }


@router.post("/start")
async def start(data: StartInput, request: Request, user: CurrentUser, today: Today):
    db = request.app.state.db
    doc = await _current(db, user)
    if doc and not doc.get("finished_at"):
        raise HTTPException(status_code=409, detail="You're already on 30 Days of Becoming.")
    new = {
        "owner_id": user["_id"],
        "round": (doc or {}).get("round", 0) + 1,
        "start_date": iso(today),
        "started_at": datetime.now(timezone.utc),
        "pace": data.pace,
        "reminder": True,
        "ticked": [],
        "blocker": None,
        "paused_on": None,
        "finished_at": None,
    }
    new["_id"] = (await db.programmes.insert_one(new)).inserted_id
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"thirty_invited": True}})
    return await _out(db, user, new, today)


@router.post("/later")
async def later(request: Request, user: CurrentUser):
    """'Maybe later' on the invitation: it isn't shown again (Today keeps a card)."""
    await request.app.state.db.users.update_one({"_id": user["_id"]}, {"$set": {"thirty_invited": True}})
    return {"ok": True}


@router.post("/hide")
async def hide(request: Request, user: CurrentUser):
    """'Not for me' on Today's card."""
    await request.app.state.db.users.update_one({"_id": user["_id"]}, {"$set": {"thirty_invited": True, "thirty_hidden": True}})
    return {"ok": True}


async def _running(db, user) -> dict:
    doc = await _current(db, user)
    if not doc or doc.get("finished_at"):
        raise HTTPException(status_code=404, detail="You're not on 30 Days of Becoming right now.")
    return doc


@router.put("/settings")
async def settings(data: SettingsInput, request: Request, user: CurrentUser, today: Today):
    db = request.app.state.db
    doc = await _running(db, user)
    changes: dict = {}
    if data.pace is not None:
        changes["pace"] = data.pace
    if data.reminder is not None:
        changes["reminder"] = data.reminder
    if data.paused is True and not doc.get("paused_on"):
        changes["paused_on"] = iso(today)
    if data.paused is False and doc.get("paused_on"):
        # Resuming: the start moves forward by the pause, so no days were lost.
        gap = (today - parse_day(doc["paused_on"])).days
        changes["start_date"] = iso(parse_day(doc["start_date"]) + timedelta(days=gap))
        changes["paused_on"] = None
    if changes:
        await db.programmes.update_one({"_id": doc["_id"]}, {"$set": changes})
        doc.update(changes)
    return await _out(db, user, doc, today)


@router.post("/steps/{key}")
async def tick(key: str, data: StepInput, request: Request, user: CurrentUser, today: Today):
    """Week 4's steps are ticked by the member; the others tick themselves."""
    db = request.app.state.db
    doc = await _running(db, user)
    step = next((s for w in p.WEEKS for s in w["steps"] if s["key"] == key), None)
    if not step or step["auto"]:
        raise HTTPException(status_code=404, detail="That step ticks itself off when you do it.")
    done = await p.done_steps(db, user, doc)
    if p.open_weeks(doc, today, done) < 4:
        raise HTTPException(status_code=409, detail="Week 4 hasn't opened yet.")
    if key == "blocker" and data.done and not data.note:
        raise HTTPException(status_code=422, detail="Write one sentence about what got in the way.")
    ticked = [k for k in doc.get("ticked", []) if k != key] + ([key] if data.done else [])
    changes: dict = {"ticked": ticked}
    if key == "blocker":
        changes["blocker"] = data.note if data.done else None
    await db.programmes.update_one({"_id": doc["_id"]}, {"$set": changes})
    doc.update(changes)
    return await _out(db, user, doc, today)
