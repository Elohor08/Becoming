"""Journeys. This step only needs creating and listing your own; the full
journey features (goals, milestones, stops) come later."""

import re
from datetime import datetime, timezone

from fastapi import APIRouter, Request, status
from pydantic import BaseModel, Field, field_validator

from app.categories import CATEGORIES
from app.deps import CurrentUser

router = APIRouter(prefix="/api/journeys", tags=["Journeys"])

# Each journey gets a time of day so they're easy to tell apart (DESIGN-SYSTEM.md).
SCENES = ["sunrise", "day", "dusk", "night"]


class JourneyInput(BaseModel):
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


def journey_out(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "title": doc["title"],
        "category": doc["category"],
        "target_month": doc.get("target_month"),
        "aspiration": doc.get("aspiration"),
        "scene": doc.get("scene", "sunrise"),
        "visibility": doc.get("visibility", "private"),
        "status": doc.get("status", "active"),
        "created_at": doc["created_at"],
    }


async def create_journey_for(db, user: dict, data: JourneyInput) -> dict:
    existing = await db.journeys.count_documents({"owner_id": user["_id"]})
    doc = {
        "owner_id": user["_id"],
        "title": data.title,
        "category": data.category,
        "target_month": data.target_month,
        "aspiration": data.aspiration,
        "scene": SCENES[existing % len(SCENES)],
        # Journeys are private unless the owner changes it (BACKEND.md).
        "visibility": "private",
        "status": "active",
        "created_at": datetime.now(timezone.utc),
    }
    result = await db.journeys.insert_one(doc)
    doc["_id"] = result.inserted_id
    return doc


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_journey(data: JourneyInput, user: CurrentUser, request: Request):
    return journey_out(await create_journey_for(request.app.state.db, user, data))


@router.get("")
async def list_my_journeys(user: CurrentUser, request: Request):
    cursor = request.app.state.db.journeys.find({"owner_id": user["_id"]}).sort("created_at", -1)
    return [journey_out(doc) async for doc in cursor]
