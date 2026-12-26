"""Identities (PRD 7): who you are becoming, e.g. "Becoming a Frontend Developer".

This step only lists and creates them so a journey can be linked to one.
Editing, a primary identity and progress per identity come with My Becoming.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Request, status
from pydantic import BaseModel, Field, field_validator

from app.categories import CATEGORIES
from app.deps import CurrentUser

router = APIRouter(prefix="/api/identities", tags=["Identities"])


class IdentityInput(BaseModel):
    title: str = Field(min_length=3, max_length=80)
    category: str | None = None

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


def identity_out(doc: dict) -> dict:
    return {"id": str(doc["_id"]), "title": doc["title"], "category": doc.get("category")}


@router.get("")
async def list_identities(user: CurrentUser, request: Request):
    cursor = request.app.state.db.identities.find({"owner_id": user["_id"]}).sort("created_at", 1)
    return [identity_out(doc) async for doc in cursor]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_identity(data: IdentityInput, user: CurrentUser, request: Request):
    doc = {
        "owner_id": user["_id"],
        "title": data.title,
        "category": data.category,
        "status": "active",
        "created_at": datetime.now(timezone.utc),
    }
    doc["_id"] = (await request.app.state.db.identities.insert_one(doc)).inserted_id
    return identity_out(doc)
