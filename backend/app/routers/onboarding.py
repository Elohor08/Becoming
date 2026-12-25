"""Onboarding (PRD 5.4): seven steps, saved as the person goes, so they can
leave and come back. Steps 2, 5 and 6 are optional."""

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, Field, field_validator
from pymongo.errors import DuplicateKeyError

from app.categories import check_categories
from app.deps import CurrentUser
from app.routers.journeys import JourneyInput, create_journey_for, journey_out
from app.usernames import is_taken, normalise, username_problem

router = APIRouter(prefix="/api/onboarding", tags=["Onboarding"])

TOTAL_STEPS = 7


class OnboardingUpdate(BaseModel):
    """Everything is optional: each step sends only its own fields."""

    step: int = Field(ge=1, le=TOTAL_STEPS, description="The step being saved")
    name: str | None = Field(default=None, min_length=2, max_length=80)
    username: str | None = None
    bio: str | None = Field(default=None, max_length=160)
    statement: str | None = Field(default=None, max_length=280)
    statement_public: bool | None = None
    interests: list[str] | None = Field(default=None, max_length=10)
    aspirations: list[str] | None = Field(default=None, max_length=8)
    community_interests: list[str] | None = Field(default=None, max_length=10)

    @field_validator("username")
    @classmethod
    def check_username(cls, value: str | None) -> str | None:
        if value is None:
            return None
        problem = username_problem(value)
        if problem:
            raise ValueError(problem)
        return value.strip()

    @field_validator("interests", "community_interests")
    @classmethod
    def known_categories(cls, value: list[str] | None) -> list[str] | None:
        return None if value is None else check_categories(value)

    @field_validator("aspirations")
    @classmethod
    def tidy_aspirations(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        cleaned = [" ".join(item.split()) for item in value]
        too_long = [item for item in cleaned if len(item) > 80]
        if too_long:
            raise ValueError("Keep each aspiration under 80 characters.")
        return [item for item in cleaned if item]

    @field_validator("bio", "statement")
    @classmethod
    def strip_text(cls, value: str | None) -> str | None:
        return None if value is None else value.strip()


class CompleteInput(BaseModel):
    journey: JourneyInput | None = None


PROFILE_FIELDS = ["bio", "statement", "statement_public", "interests", "aspirations", "community_interests"]


async def state(db, user: dict) -> dict:
    profile = await db.profiles.find_one({"user_id": user["_id"]}) or {}
    return {
        "step": user.get("onboarding_step", 1),
        "completed": user.get("onboarded_at") is not None,
        "name": user["name"],
        "username": user.get("username"),
        "bio": profile.get("bio", ""),
        "statement": profile.get("statement", ""),
        "statement_public": profile.get("statement_public", True),
        "interests": profile.get("interests", []),
        "aspirations": profile.get("aspirations", []),
        "community_interests": profile.get("community_interests", []),
    }


@router.get("")
async def get_onboarding(user: CurrentUser, request: Request):
    return await state(request.app.state.db, user)


@router.patch("")
async def save_step(data: OnboardingUpdate, user: CurrentUser, request: Request):
    db = request.app.state.db
    user_updates: dict = {"onboarding_step": max(user.get("onboarding_step", 1), min(data.step + 1, TOTAL_STEPS))}

    if data.name is not None:
        user_updates["name"] = " ".join(data.name.split())

    if data.username is not None and normalise(data.username) != user.get("username_lower"):
        if await is_taken(db, data.username):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That username is taken. Try another one.")
        user_updates["username"] = data.username
        user_updates["username_lower"] = normalise(data.username)

    try:
        await db.users.update_one({"_id": user["_id"]}, {"$set": user_updates})
    except DuplicateKeyError:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That username is taken. Try another one.")

    profile_updates = {field: getattr(data, field) for field in PROFILE_FIELDS if getattr(data, field) is not None}
    if profile_updates:
        profile_updates["updated_at"] = datetime.now(timezone.utc)
        await db.profiles.update_one(
            {"user_id": user["_id"]},
            {"$set": profile_updates, "$setOnInsert": {"user_id": user["_id"]}},
            upsert=True,
        )

    user.update(user_updates)
    return await state(db, user)


@router.post("/complete")
async def complete(data: CompleteInput, user: CurrentUser, request: Request):
    """Finishes onboarding, optionally creating the first journey (step 7).
    "Skip for now" also calls this, without a journey."""
    db = request.app.state.db
    journey = await create_journey_for(db, user, data.journey) if data.journey else None
    await db.users.update_one(
        {"_id": user["_id"]},
        {"$set": {"onboarded_at": datetime.now(timezone.utc), "onboarding_step": TOTAL_STEPS}},
    )
    return {"completed": True, "journey": journey_out(journey) if journey else None}
