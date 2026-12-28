"""Profiles (PRD 5.5, 13): the public page at /u/:username and Edit profile.

Profiles are public by default and can be made private. A public profile
only ever shows public journeys and stops reached on them; private journeys,
vision boards, journal entries and notes never appear here.
"""

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, Field, field_validator
from pymongo.errors import DuplicateKeyError

from app.categories import check_categories
from app.deps import CurrentUser
from app.routers.uploads import evidence_out, owned_upload, remove_upload_id
from app.services.owned import object_id
from app.services.blocks import is_blocked
from app.services.people import is_public
from app.services.progress import progress_by_journey
from app.usernames import is_taken, normalise, username_problem

from app.routers.showing_up import profile_badges  # noqa: E402

router = APIRouter(prefix="/api/profile", tags=["Profile"])

COVER_SCENES = ["sunrise", "day", "dusk", "night"]
SECTIONS = ["featured", "becoming", "journeys", "milestones"]
MAX_FEATURED = 3
MAX_STOPS = 6


class Links(BaseModel):
    website: str | None = Field(default=None, max_length=200)
    github: str | None = Field(default=None, max_length=200)
    linkedin: str | None = Field(default=None, max_length=200)

    @field_validator("website", "github", "linkedin")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        if not value:
            return None
        if any(c.isspace() for c in value) or "<" in value or ">" in value:
            raise ValueError("Use a web address without spaces.")
        if value.lower().startswith(("javascript:", "data:")):
            raise ValueError("Use a normal web address.")
        return value


class ProfileInput(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    username: str
    location: str | None = Field(default=None, max_length=80)
    bio: str | None = Field(default=None, max_length=160)
    statement: str | None = Field(default=None, max_length=280)
    headline_identity_id: str | None = None
    interests: list[str] = Field(default_factory=list, max_length=10)
    links: Links = Field(default_factory=Links)
    cover_colour: Literal["sunrise", "day", "dusk", "night"] = "sunrise"
    # An uploaded cover (purpose "cover"); shown instead of the scene.
    cover_upload_id: str | None = None
    featured_journey_ids: list[str] = Field(default_factory=list, max_length=MAX_FEATURED)
    sections: dict[str, bool] = Field(default_factory=dict)
    visibility: Literal["public", "private"] = "public"

    @field_validator("name")
    @classmethod
    def tidy_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Enter your name.")
        return value

    @field_validator("username")
    @classmethod
    def check_username(cls, value: str) -> str:
        problem = username_problem(value)
        if problem:
            raise ValueError(problem)
        return value.strip()

    @field_validator("location", "bio", "statement")
    @classmethod
    def tidy_text(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @field_validator("interests")
    @classmethod
    def known_interests(cls, value: list[str]) -> list[str]:
        return check_categories(value)

    @field_validator("sections")
    @classmethod
    def known_sections(cls, value: dict[str, bool]) -> dict[str, bool]:
        return {key: bool(value[key]) for key in SECTIONS if key in value}


def _sections(profile: dict) -> dict:
    saved = profile.get("sections") or {}
    return {key: saved.get(key, True) for key in SECTIONS}


def own_profile(user: dict, profile: dict) -> dict:
    headline = profile.get("headline_identity_id")
    return {
        "name": user["name"],
        "username": user.get("username"),
        "location": profile.get("location"),
        "bio": profile.get("bio"),
        "statement": profile.get("statement"),
        "headline_identity_id": str(headline) if headline else None,
        "interests": profile.get("interests", []),
        "links": {key: (profile.get("links") or {}).get(key) for key in ("website", "github", "linkedin")},
        "cover_colour": profile.get("cover_colour", "sunrise"),
        "cover_id": str(profile["cover_upload_id"]) if profile.get("cover_upload_id") else None,
        "photo_id": str(user["photo_id"]) if user.get("photo_id") else None,
        "featured_journey_ids": [str(j) for j in profile.get("featured_journey_ids", [])],
        "sections": _sections(profile),
        "visibility": profile.get("visibility", "public"),
        "joined": user["created_at"],
    }


@router.get("/me")
async def get_my_profile(user: CurrentUser, request: Request):
    profile = await request.app.state.db.profiles.find_one({"user_id": user["_id"]}) or {}
    return own_profile(user, profile)


@router.put("/me")
async def save_my_profile(data: ProfileInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    user_changes: dict = {"name": data.name}
    if normalise(data.username) != user.get("username_lower"):
        if await is_taken(db, data.username):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That username is taken. Try another one.")
        user_changes.update(username=data.username, username_lower=normalise(data.username))
    elif data.username != user.get("username"):
        user_changes["username"] = data.username  # Same name, different capitals.

    headline = None
    if data.headline_identity_id:
        headline = object_id(data.headline_identity_id, "identity")
        if not await db.identities.find_one({"_id": headline, "owner_id": user["_id"]}):
            raise HTTPException(status_code=404, detail="We couldn't find that identity.")

    # Only your own public journeys can be featured.
    featured = []
    for raw in dict.fromkeys(data.featured_journey_ids):
        oid = object_id(raw, "journey")
        journey = await db.journeys.find_one({"_id": oid, "owner_id": user["_id"]})
        if not journey:
            raise HTTPException(status_code=404, detail="We couldn't find that journey.")
        if journey.get("visibility", "private") != "public":
            raise HTTPException(status_code=422, detail=f"“{journey['title']}” is private. Make it public to feature it.")
        featured.append(oid)

    cover = await owned_upload(db, data.cover_upload_id, user, "cover")
    old_profile = await db.profiles.find_one({"user_id": user["_id"]}) or {}

    try:
        await db.users.update_one({"_id": user["_id"]}, {"$set": user_changes})
    except DuplicateKeyError:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="That username is taken. Try another one.")
    user.update(user_changes)

    changes = {
        "location": data.location,
        "bio": data.bio,
        "statement": data.statement,
        "headline_identity_id": headline,
        "interests": data.interests,
        "links": data.links.model_dump(),
        "cover_colour": data.cover_colour,
        "cover_upload_id": cover["_id"] if cover else None,
        "featured_journey_ids": featured,
        "sections": {**_sections({}), **data.sections},
        "visibility": data.visibility,
        "updated_at": datetime.now(timezone.utc),
    }
    await db.profiles.update_one({"user_id": user["_id"]}, {"$set": changes, "$setOnInsert": {"user_id": user["_id"]}}, upsert=True)
    if old_profile.get("cover_upload_id") and old_profile["cover_upload_id"] != changes["cover_upload_id"]:
        await remove_upload_id(db, old_profile["cover_upload_id"], user["_id"])  # The old cover goes.
    profile = await db.profiles.find_one({"user_id": user["_id"]}) or {}
    return own_profile(user, profile)


class PhotoInput(BaseModel):
    upload_id: str | None = None


@router.put("/me/photo")
async def set_photo(data: PhotoInput, user: CurrentUser, request: Request):
    """Sets (or with no upload_id, removes) the profile photo. The browser
    crops it to a square before uploading; the old photo is deleted."""
    db = request.app.state.db
    photo = await owned_upload(db, data.upload_id, user, "photo")
    new_id = photo["_id"] if photo else None
    old_id = user.get("photo_id")
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"photo_id": new_id}})
    if old_id and old_id != new_id:
        await remove_upload_id(db, old_id, user["_id"])
    return {"photo_id": str(new_id) if new_id else None}


async def public_view(db, owner: dict, profile: dict, is_owner: bool, viewer_id=None) -> dict:
    sections = _sections(profile)
    headline = None
    if profile.get("headline_identity_id"):
        identity = await db.identities.find_one({"_id": profile["headline_identity_id"], "owner_id": owner["_id"]})
        headline = identity["title"] if identity else None

    journeys = [
        j
        async for j in db.journeys.find({"owner_id": owner["_id"], "visibility": "public"}).sort("created_at", 1)
    ]
    progress = await progress_by_journey(db, owner["_id"], [j["_id"] for j in journeys])
    featured_ids = profile.get("featured_journey_ids", [])
    # Featured journeys first, in the order picked, then the rest.
    journeys.sort(key=lambda j: featured_ids.index(j["_id"]) if j["_id"] in featured_ids else len(featured_ids))
    journey_cards = []
    for j in journeys:
        stops = progress.get(j["_id"], {})
        journey_cards.append(
            {
                "id": str(j["_id"]),
                "title": j["title"],
                "category": j["category"],
                "scene": j.get("scene", "sunrise"),
                "cover_id": str(j["cover_upload_id"]) if j.get("cover_upload_id") else None,
                "status": j.get("status", "active"),
                "featured": j["_id"] in featured_ids,
                "stops_reached": stops.get("stops_reached", 0),
                "stops_total": stops.get("stops_total", 0),
                "current_stop": stops.get("current_stop"),
            }
        )

    titles = {j["_id"]: j["title"] for j in journeys}
    stops_reached = []
    if titles:
        cursor = db.milestones.find(
            {"owner_id": owner["_id"], "journey_id": {"$in": list(titles)}, "completed_on": {"$ne": None}}
        ).sort("completed_on", -1)
        async for m in cursor:
            if m.get("on_timeline", True) is False:
                continue
            # Titles and dates only. The "What did it take?" note stays private.
            stops_reached.append(
                {
                    "id": str(m["_id"]),
                    "title": m["title"],
                    "date": m["completed_on"],
                    "journey_title": titles[m["journey_id"]],
                    "evidence": evidence_out(m),
                }
            )
            if len(stops_reached) >= MAX_STOPS:
                break

    links = {key: value for key, value in (profile.get("links") or {}).items() if value}
    return {
        "name": owner["name"],
        "username": owner.get("username"),
        "headline": headline,
        "bio": profile.get("bio"),
        "location": profile.get("location"),
        "links": links,
        "joined": owner["created_at"],
        "interests": profile.get("interests", []),
        "cover_colour": profile.get("cover_colour", "sunrise"),
        "cover_id": str(profile["cover_upload_id"]) if profile.get("cover_upload_id") else None,
        "photo_id": str(owner["photo_id"]) if owner.get("photo_id") else None,
        "statement": profile.get("statement") if sections["becoming"] and profile.get("statement_public", True) else None,
        "journeys": journey_cards if sections["journeys"] else [],
        "stops_reached": stops_reached if sections["milestones"] else [],
        "sections": sections,
        "visibility": profile.get("visibility", "public"),
        "is_owner": is_owner,
        "followers": await db.follows.count_documents({"followee_id": owner["_id"]}),
        "following_count": await db.follows.count_documents({"follower_id": owner["_id"]}),
        "is_following": bool(viewer_id and await db.follows.find_one({"follower_id": viewer_id, "followee_id": owner["_id"]})),
        "shared_circles": await _shared_circles(db, owner["_id"], viewer_id) if viewer_id and not is_owner else [],
        "badges": await profile_badges(db, owner),
    }


async def _shared_circles(db, owner_id, viewer_id) -> list[dict]:
    """Circles you both belong to ("You both belong to …"). Only circles the
    viewer is in, so nothing private is revealed."""
    live = {"$in": ["active", "muted"]}
    theirs = {m["circle_id"] async for m in db.circle_members.find({"user_id": owner_id, "status": live})}
    if not theirs:
        return []
    both = [m["circle_id"] async for m in db.circle_members.find({"user_id": viewer_id, "status": live, "circle_id": {"$in": list(theirs)}})]
    return [{"id": str(c["_id"]), "name": c["name"]} async for c in db.circles.find({"_id": {"$in": both}})] if both else []


@router.get("/u/{username}")
async def get_public_profile(username: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    owner = await db.users.find_one({"username_lower": normalise(username)})
    if not owner or owner.get("deleted_at"):
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    profile = await db.profiles.find_one({"user_id": owner["_id"]}) or {}
    is_owner = owner["_id"] == user["_id"]
    if not is_owner and await is_blocked(db, owner["_id"], user["_id"]):
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    if not is_owner and not is_public(owner, profile):
        raise HTTPException(status_code=403, detail="This profile is private.")
    return await public_view(db, owner, profile, is_owner, user["_id"])
