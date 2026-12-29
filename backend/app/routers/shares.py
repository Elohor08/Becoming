"""Sharing a milestone outside Becoming (design/screens/04 MilestoneShare,
MilestonePublic and ShareImage*).

A share is the member's explicit choice to make one reached milestone
visible to anyone with its link, even someone without an account and even
when the journey itself is private. They choose what shows: their name,
the journey's name, a link to their profile and their evidence. The private
note ("What did it take?") is never shared. Turning a share off makes the
link stop working and removes its picture.

The share picture is drawn in the browser and stored as a *public*
Cloudinary file, so link previews (WhatsApp, X, LinkedIn...) can show it.
"""

import secrets
from datetime import date, datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.routers.uploads import evidence_out
from app.services import media
from app.services.notify import notify
from app.services.owned import get_owned, object_id
from app.services.progress import stops_for
from app.services.suspension import suspended

router = APIRouter(prefix="/api/shares", tags=["Shares"])

MAX_IMAGE = 5 * 1024 * 1024


class ShareInput(BaseModel):
    show_name: bool = True
    show_journey: bool = True
    show_profile: bool = True
    show_evidence: bool = False
    caption: str | None = Field(default=None, max_length=600)

    @field_validator("caption")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


def _initials(name: str) -> str:
    parts = [p for p in name.split() if p]
    return "".join(p[0] for p in parts[:2]).upper() or "B"


def _long_date(iso: str | None) -> str | None:
    if not iso:
        return None
    d = date.fromisoformat(iso)
    return f"{d.day} {d.strftime('%B')} {d.year}"


async def _facts(db, milestone: dict, owner: dict) -> dict:
    """What a share card can say about this milestone."""
    journey = await db.journeys.find_one({"_id": milestone["journey_id"]}) or {}
    goals = [g async for g in db.goals.find({"journey_id": milestone["journey_id"]})]
    milestones = [m async for m in db.milestones.find({"journey_id": milestone["journey_id"]})]
    stops = stops_for(goals, milestones)
    number = next((i + 1 for i, s in enumerate(stops) if s["_id"] == milestone["_id"]), None)
    profile = await db.profiles.find_one({"user_id": owner["_id"]}) or {}
    identity = None
    if profile.get("headline_identity_id"):
        found = await db.identities.find_one({"_id": profile["headline_identity_id"]})
        identity = f"Becoming {found['title']}" if found else None
    return {
        "milestone_title": milestone["title"],
        "completed_on": milestone.get("completed_on"),
        "date_label": _long_date(milestone.get("completed_on")),
        "stop": number,
        "stops_total": len(stops),
        "journey_title": journey.get("title"),
        "name": owner["name"],
        "initials": _initials(owner["name"]),
        "identity": identity,
        "username": owner.get("username"),
        "profile_public": profile.get("visibility", "public") == "public",
        "evidence": evidence_out(milestone),
    }


def _stop_line(facts: dict, show_journey: bool) -> str:
    where = f"\u201c{facts['journey_title']}\u201d" if show_journey and facts.get("journey_title") else "my journey"
    if facts.get("stop") and facts.get("stops_total"):
        return f"Stop {facts['stop']} of {facts['stops_total']} on {where}"
    return f"A milestone on {where}"


def _suggested_caption(facts: dict) -> str:
    stop = f"Stop {facts['stop']} of {facts['stops_total']}: " if facts.get("stop") else ""
    return f"{stop}{facts['milestone_title'].rstrip('.')}. #Becoming"


def _share_out(share: dict | None, facts: dict) -> dict:
    s = share or {}
    return {
        "id": s.get("slug"),
        "active": bool(s.get("active")),
        "show_name": s.get("show_name", True),
        "show_journey": s.get("show_journey", True),
        "show_profile": s.get("show_profile", True),
        "show_evidence": s.get("show_evidence", False),
        "caption": s.get("caption") or _suggested_caption(facts),
        "image_url": s.get("image_url") if s.get("active") else None,
        "cheers": len(s.get("cheer_ids", [])),
        "facts": facts,
    }


async def _own_milestone(db, milestone_id: str, user: dict) -> dict:
    milestone = await get_owned(db.milestones, milestone_id, user, "milestone")
    if not milestone.get("completed_on"):
        raise HTTPException(status_code=422, detail="Reach this milestone before you share it.")
    return milestone


@router.get("/milestone/{milestone_id}")
async def get_share(milestone_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    milestone = await _own_milestone(db, milestone_id, user)
    share = await db.milestone_shares.find_one({"milestone_id": milestone["_id"]})
    return _share_out(share, await _facts(db, milestone, user))


@router.put("/milestone/{milestone_id}")
async def save_share(milestone_id: str, data: ShareInput, user: CurrentUser, request: Request):
    """Makes (or updates) the public link for this milestone."""
    db = request.app.state.db
    milestone = await _own_milestone(db, milestone_id, user)
    facts = await _facts(db, milestone, user)
    share = await db.milestone_shares.find_one({"milestone_id": milestone["_id"]})
    changes = {**data.model_dump(), "active": True, "updated_at": datetime.now(timezone.utc)}
    if share:
        await db.milestone_shares.update_one({"_id": share["_id"]}, {"$set": changes})
        share.update(changes)
    else:
        share = {
            "slug": secrets.token_urlsafe(8),
            "owner_id": user["_id"],
            "milestone_id": milestone["_id"],
            "journey_id": milestone["journey_id"],
            "cheer_ids": [],
            "image_url": None,
            "image_public_id": None,
            "created_at": datetime.now(timezone.utc),
            **changes,
        }
        share["_id"] = (await db.milestone_shares.insert_one(share)).inserted_id
    return _share_out(share, facts)


async def _own_share(db, slug: str, user: dict) -> dict:
    share = await db.milestone_shares.find_one({"slug": slug, "owner_id": user["_id"]})
    if not share:
        raise HTTPException(status_code=404, detail="We couldn't find that share.")
    return share


@router.post("/{slug}/image")
async def save_image(slug: str, user: CurrentUser, request: Request):
    """The request body is the PNG the browser drew. It replaces the old one."""
    db = request.app.state.db
    share = await _own_share(db, slug, user)
    data = await request.body()
    if not data.startswith(b"\x89PNG"):
        raise HTTPException(status_code=422, detail="That isn't a share picture.")
    if len(data) > MAX_IMAGE:
        raise HTTPException(status_code=413, detail="That picture is too big.")
    result = await media.upload_public(data, f"share/{user['_id']}")
    if share.get("image_public_id"):
        await media.destroy(share["image_public_id"], kind="upload")
    changes = {"image_url": result["secure_url"], "image_public_id": result["public_id"]}
    await db.milestone_shares.update_one({"_id": share["_id"]}, {"$set": changes})
    return {"image_url": changes["image_url"]}


@router.delete("/{slug}", status_code=status.HTTP_204_NO_CONTENT)
async def stop_sharing(slug: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    share = await _own_share(db, slug, user)
    if share.get("image_public_id"):
        await media.destroy(share["image_public_id"], kind="upload")
    await db.milestone_shares.update_one({"_id": share["_id"]}, {"$set": {"active": False, "image_url": None, "image_public_id": None}})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _public(db, slug: str) -> tuple[dict, dict, dict]:
    """The share, its milestone and its owner, if the link still works."""
    share = await db.milestone_shares.find_one({"slug": slug, "active": True})
    milestone = await db.milestones.find_one({"_id": share["milestone_id"]}) if share else None
    owner = await db.users.find_one({"_id": share["owner_id"]}) if share else None
    if not milestone or not milestone.get("completed_on") or not owner or owner.get("deleted_at") or suspended(owner):
        raise HTTPException(status_code=404, detail="This link isn't shared any more.")
    return share, milestone, owner


@router.get("/public/{slug}")
async def public_share(slug: str, request: Request):
    """What anyone with the link sees. No account needed."""
    db = request.app.state.db
    share, milestone, owner = await _public(db, slug)
    facts = await _facts(db, milestone, owner)
    name = facts["name"] if share.get("show_name", True) else None
    first = name.split()[0] if name else None
    profile = facts["username"] if share.get("show_profile", True) and name and facts["profile_public"] else None
    title = milestone["title"].rstrip(".")
    return {
        "id": share["slug"],
        "milestone_title": milestone["title"],
        "date_label": facts["date_label"],
        "completed_on": facts["completed_on"],
        "stop_line": _stop_line(facts, share.get("show_journey", True)),
        "name": name,
        "first_name": first,
        "initials": facts["initials"] if name else None,
        "identity": facts["identity"] if name else None,
        "username": profile,
        "caption": share.get("caption"),
        "image_url": share.get("image_url"),
        "cheers": len(share.get("cheer_ids", [])),
        "evidence": [{"id": e["id"], "name": e.get("name"), "kind": e.get("kind")} for e in facts["evidence"]] if share.get("show_evidence") else [],
        "preview": {
            "title": f"{first} reached a milestone: {title}" if first else f"A milestone reached: {title}",
            "description": _stop_line(facts, share.get("show_journey", True)),
        },
    }


@router.post("/public/{slug}/cheer")
async def cheer(slug: str, user: CurrentUser, request: Request):
    """One cheer per member. The owner hears about it."""
    db = request.app.state.db
    share, milestone, owner = await _public(db, slug)
    ids = share.get("cheer_ids", [])
    if user["_id"] not in ids and user["_id"] != owner["_id"]:
        ids = [*ids, user["_id"]]
        await db.milestone_shares.update_one({"_id": share["_id"]}, {"$set": {"cheer_ids": ids}})
        await notify(
            db, owner["_id"], "milestone_cheer", user["_id"], group=str(share["_id"]),
            snippet=milestone["title"], link=f"/m/{share['slug']}", extra={"title": milestone["title"]},
        )
    return {"cheers": len(ids), "cheered": True}


@router.get("/public/{slug}/evidence/{upload_id}")
async def public_evidence(slug: str, upload_id: str, request: Request, size: Literal["thumb", "full"] = "full"):
    """Evidence the member chose to show with this share."""
    db = request.app.state.db
    share, milestone, _ = await _public(db, slug)
    wanted = object_id(upload_id, "file")
    if not share.get("show_evidence") or wanted not in milestone.get("evidence_ids", []):
        raise HTTPException(status_code=404, detail="We couldn't find that file.")
    doc = await db.uploads.find_one({"_id": wanted})
    if not doc:
        raise HTTPException(status_code=404, detail="We couldn't find that file.")
    if doc.get("resource") == "raw":
        data, content_type = await media.fetch_document(doc["public_id"])
    else:
        data, content_type = await media.fetch(doc["public_id"], size)
    return Response(content=data, media_type=content_type, headers={"Cache-Control": "public, max-age=600", "X-Content-Type-Options": "nosniff"})
