"""Identities (PRD 7): who you are becoming, e.g. "Becoming a Frontend Developer".

My Becoming lists them with the journeys linked to each. One can be the
primary identity: it is the headline under the member's name.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.services.owned import get_owned
from app.services.progress import progress_by_journey

router = APIRouter(prefix="/api/identities", tags=["Identities"])


class IdentityInput(BaseModel):
    title: str = Field(min_length=3, max_length=80)
    category: str | None = None
    description: str | None = Field(default=None, max_length=280)
    why: str | None = Field(default=None, max_length=280)

    @field_validator("title")
    @classmethod
    def tidy_title(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 3:
            raise ValueError("Give this identity a few words, like “Becoming a Better Communicator”.")
        return value

    @field_validator("category")
    @classmethod
    def known_category(cls, value: str | None) -> str | None:
        if value and value not in CATEGORIES:
            raise ValueError("Choose a category from the list.")
        return value or None

    @field_validator("description", "why")
    @classmethod
    def tidy_text(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


def identity_out(doc: dict, primary_id=None, journeys: list | None = None) -> dict:
    out = {
        "id": str(doc["_id"]),
        "title": doc["title"],
        "category": doc.get("category"),
        "description": doc.get("description"),
        "why": doc.get("why"),
        "status": doc.get("status", "active"),
        "primary": primary_id is not None and doc["_id"] == primary_id,
    }
    if journeys is not None:
        out["journeys"] = journeys
    return out


async def primary_identity_id(db, user: dict):
    profile = await db.profiles.find_one({"user_id": user["_id"]}) or {}
    return profile.get("headline_identity_id")


async def set_primary_id(db, user: dict, identity_oid) -> None:
    await db.profiles.update_one(
        {"user_id": user["_id"]},
        {"$set": {"headline_identity_id": identity_oid}, "$setOnInsert": {"user_id": user["_id"]}},
        upsert=True,
    )


@router.get("")
async def list_identities(user: CurrentUser, request: Request):
    """Identities, oldest first, each with its journeys and their stops."""
    db = request.app.state.db
    docs = [doc async for doc in db.identities.find({"owner_id": user["_id"]}).sort("created_at", 1)]
    primary = await primary_identity_id(db, user)
    ids = [d["_id"] for d in docs]
    journeys = [j async for j in db.journeys.find({"owner_id": user["_id"], "identity_id": {"$in": ids}})] if ids else []
    progress = await progress_by_journey(db, user["_id"], [j["_id"] for j in journeys])
    linked: dict = {}
    for journey in sorted(journeys, key=lambda j: str(j["created_at"])):
        stops = progress.get(journey["_id"], {})
        linked.setdefault(journey["identity_id"], []).append(
            {
                "id": str(journey["_id"]),
                "title": journey["title"],
                "status": journey.get("status", "active"),
                "stops_reached": stops.get("stops_reached", 0),
                "stops_total": stops.get("stops_total", 0),
            }
        )
    return [identity_out(doc, primary, linked.get(doc["_id"], [])) for doc in docs]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_identity(data: IdentityInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    doc = {
        "owner_id": user["_id"],
        "title": data.title,
        "category": data.category,
        "description": data.description,
        "why": data.why,
        "status": "active",
        "created_at": datetime.now(timezone.utc),
    }
    doc["_id"] = (await db.identities.insert_one(doc)).inserted_id
    # The first identity becomes the headline until the member picks another.
    primary = await primary_identity_id(db, user)
    if primary is None:
        await set_primary_id(db, user, doc["_id"])
        primary = doc["_id"]
    return identity_out(doc, primary, [])


@router.put("/{identity_id}")
async def update_identity(identity_id: str, data: IdentityInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    doc = await get_owned(db.identities, identity_id, user, "identity")
    changes = data.model_dump()
    await db.identities.update_one({"_id": doc["_id"]}, {"$set": changes})
    doc.update(changes)
    return identity_out(doc, await primary_identity_id(db, user))


@router.post("/{identity_id}/primary")
async def make_primary(identity_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    doc = await get_owned(db.identities, identity_id, user, "identity")
    await set_primary_id(db, user, doc["_id"])
    return identity_out(doc, doc["_id"])


@router.delete("/{identity_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_identity(identity_id: str, user: CurrentUser, request: Request):
    """Deletes the identity. Its journeys stay; they are just no longer linked."""
    db = request.app.state.db
    doc = await get_owned(db.identities, identity_id, user, "identity")
    await db.journeys.update_many({"owner_id": user["_id"], "identity_id": doc["_id"]}, {"$set": {"identity_id": None}})
    await db.identities.delete_many({"_id": doc["_id"]})
    if await primary_identity_id(db, user) == doc["_id"]:
        await db.profiles.update_one({"user_id": user["_id"]}, {"$set": {"headline_identity_id": None}})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
