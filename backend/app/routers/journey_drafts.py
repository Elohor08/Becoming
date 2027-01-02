"""Journey drafts (Step 65): a half-filled "New journey" form, saved to
finish later.

A draft is kept apart from real journeys on purpose. It never shows in
Today, on a profile, in the community, in reminders or in any count; it is
only the form's contents. Finishing the form creates the journey as usual
and the page then deletes the draft.
"""

import json
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, field_validator

from app.deps import CurrentUser
from app.services.owned import get_owned

router = APIRouter(prefix="/api/journey-drafts", tags=["Journey drafts"])

MAX_DRAFTS = 20
MAX_SIZE = 20_000  # Characters of the saved form: plenty for 20 goals.


class DraftInput(BaseModel):
    data: dict[str, Any]

    @field_validator("data")
    @classmethod
    def small_enough(cls, value: dict) -> dict:
        if len(json.dumps(value, default=str)) > MAX_SIZE:
            raise ValueError("This draft is too long to save. Shorten a few goals and try again.")
        return value


def _title(data: dict) -> str:
    title = data.get("title")
    return " ".join(title.split())[:120] if isinstance(title, str) and title.strip() else ""


def _goal_count(data: dict) -> int:
    goals = data.get("goals")
    if not isinstance(goals, list):
        return 0
    return sum(1 for g in goals if isinstance(g, dict) and isinstance(g.get("title"), str) and g["title"].strip())


def draft_out(doc: dict, with_data: bool = False) -> dict:
    out = {
        "id": str(doc["_id"]),
        "title": doc.get("title") or "",
        "category": doc["data"].get("category") if isinstance(doc.get("data"), dict) else None,
        "goals": _goal_count(doc.get("data") or {}),
        "updated_at": doc["updated_at"],
    }
    if with_data:
        out["data"] = doc.get("data") or {}
    return out


@router.get("")
async def list_drafts(user: CurrentUser, request: Request):
    db = request.app.state.db
    docs = [d async for d in db.journey_drafts.find({"owner_id": user["_id"]}).sort("updated_at", -1)]
    return [draft_out(d) for d in docs]


@router.get("/{draft_id}")
async def get_draft(draft_id: str, user: CurrentUser, request: Request):
    doc = await get_owned(request.app.state.db.journey_drafts, draft_id, user, "draft")
    return draft_out(doc, with_data=True)


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_draft(body: DraftInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    if await db.journey_drafts.count_documents({"owner_id": user["_id"]}) >= MAX_DRAFTS:
        raise HTTPException(status_code=422, detail=f"You have {MAX_DRAFTS} drafts already. Finish or delete one first.")
    now = datetime.now(timezone.utc)
    doc = {"owner_id": user["_id"], "title": _title(body.data), "data": body.data, "created_at": now, "updated_at": now}
    doc["_id"] = (await db.journey_drafts.insert_one(doc)).inserted_id
    return draft_out(doc, with_data=True)


@router.put("/{draft_id}")
async def update_draft(draft_id: str, body: DraftInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    doc = await get_owned(db.journey_drafts, draft_id, user, "draft")
    changes = {"title": _title(body.data), "data": body.data, "updated_at": datetime.now(timezone.utc)}
    await db.journey_drafts.update_one({"_id": doc["_id"]}, {"$set": changes})
    doc.update(changes)
    return draft_out(doc, with_data=True)


@router.delete("/{draft_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_draft(draft_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    doc = await get_owned(db.journey_drafts, draft_id, user, "draft")
    await db.journey_drafts.delete_many({"_id": doc["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
