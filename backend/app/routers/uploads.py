"""Uploaded files other than vision board pictures (PRD 15.4, 13).

Purposes:
- "photo": the member's profile photo (cropped square in the browser).
- "cover": the member's profile cover.
- "journey_cover": a journey's cover picture.
- "evidence": a picture or document attached to a completed milestone.
- "post": the picture on a community post.
- "message": a picture sent in a private message.
- "challenge": evidence attached to a challenge check-in.

Files are private Cloudinary assets (see services/media.py). The browser
only ever gets them through GET /api/uploads/{id}/file, which checks who is
asking each time:
- the owner always;
- anyone signed in, for a photo or cover on a public profile;
- anyone signed in, for the cover of a public journey;
- anyone signed in, for evidence on a completed milestone of a public
  journey that its owner put on their timeline;
- anyone who can see the post, for a post picture;
- the other person in the conversation, for a message picture.
"""

import re
from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response, status

from app.deps import CurrentUser
from app.services import media
from app.services.owned import object_id

router = APIRouter(prefix="/api/uploads", tags=["Uploads"])

Purpose = Literal["photo", "cover", "journey_cover", "evidence", "post", "message", "challenge"]
MAX_EVIDENCE = 5


def upload_out(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "purpose": doc["purpose"],
        "kind": "document" if doc.get("resource") == "raw" else "image",
        "format": doc.get("format"),
        "name": doc.get("name"),
        "bytes": doc.get("bytes"),
        "created_at": doc["created_at"],
    }


def _clean_name(name: str | None, fallback: str) -> str:
    name = re.sub(r"[\x00-\x1f<>\"\\/]+", "", (name or "").strip())[:120]
    return name or fallback


async def owned_upload(db, raw_id: str | None, user: dict, purpose: str):
    """The member's own upload for that purpose, or a 404."""
    if not raw_id:
        return None
    doc = await db.uploads.find_one({"_id": object_id(raw_id, "file"), "owner_id": user["_id"], "purpose": purpose})
    if not doc:
        raise HTTPException(status_code=404, detail="We couldn't find that file. Upload it again.")
    return doc


async def remove_upload(db, doc: dict | None) -> None:
    """Deletes the record and the file in Cloudinary."""
    if not doc:
        return
    await db.uploads.delete_many({"_id": doc["_id"]})
    await media.destroy(doc["public_id"], doc.get("resource", "image"))


async def remove_upload_id(db, upload_id, owner_id) -> None:
    if upload_id:
        await remove_upload(db, await db.uploads.find_one({"_id": upload_id, "owner_id": owner_id}))


async def remove_evidence_of(db, milestones: list[dict]) -> None:
    """Deletes the evidence files of milestones that are going away."""
    for milestone in milestones:
        for upload_id in milestone.get("evidence_ids", []):
            await remove_upload_id(db, upload_id, milestone["owner_id"])


def evidence_entry(doc: dict) -> dict:
    """What a milestone keeps about each evidence file, so pages can list
    them without looking every file up."""
    return {
        "id": doc["_id"],
        "name": doc.get("name"),
        "kind": "document" if doc.get("resource") == "raw" else "image",
        "format": doc.get("format"),
        "bytes": doc.get("bytes"),
    }


def evidence_out(milestone: dict) -> list[dict]:
    return [{**item, "id": str(item["id"])} for item in milestone.get("evidence", [])]


def without_evidence(milestone: dict, gone: set) -> dict:
    return {
        "evidence_ids": [i for i in milestone.get("evidence_ids", []) if i not in gone],
        "evidence": [e for e in milestone.get("evidence", []) if e["id"] not in gone],
    }


@router.post("", status_code=status.HTTP_201_CREATED)
async def upload_file(
    request: Request,
    user: CurrentUser,
    purpose: Purpose = Query(...),
    name: str | None = Query(default=None, max_length=200),
):
    """The request body is the file itself. Pictures for every purpose;
    PDF and Word documents only as evidence."""
    db = request.app.state.db
    data = await request.body()
    if not data:
        raise HTTPException(status_code=422, detail="Choose a file to upload.")
    if len(data) > media.MAX_BYTES:
        raise HTTPException(status_code=413, detail="That file is over 10 MB. Choose a smaller one.")
    folder = f"{purpose}/{user['_id']}"
    document = media.document_kind(data)
    if document:
        if purpose != "evidence":
            raise HTTPException(status_code=422, detail="Choose a picture: a JPG, PNG or HEIC.")
        result = await media.upload_document(data, folder, document)
        resource, fmt = "raw", document
    else:
        result = await media.upload(data, folder)
        resource, fmt = "image", result.get("format")
    doc = {
        "owner_id": user["_id"],
        "purpose": purpose,
        "resource": resource,
        "public_id": result["public_id"],
        "format": fmt,
        "bytes": result.get("bytes") or len(data),
        "name": _clean_name(name, f"evidence.{fmt}" if resource == "raw" else "picture"),
        "created_at": datetime.now(timezone.utc),
    }
    doc["_id"] = (await db.uploads.insert_one(doc)).inserted_id
    return upload_out(doc)


async def _can_see(db, doc: dict, user: dict) -> bool:
    if doc["owner_id"] == user["_id"]:
        return True
    purpose = doc["purpose"]
    if purpose in ("photo", "cover"):
        owner = await db.users.find_one({"_id": doc["owner_id"]})
        if not owner or owner.get("deleted_at"):
            return False
        profile = await db.profiles.find_one({"user_id": doc["owner_id"]}) or {}
        if profile.get("visibility", "public") != "public":
            return False
        if purpose == "photo":
            return owner.get("photo_id") == doc["_id"]
        return profile.get("cover_upload_id") == doc["_id"]
    if purpose == "journey_cover":
        return bool(await db.journeys.find_one({"cover_upload_id": doc["_id"], "visibility": "public"}))
    if purpose == "evidence":
        milestone = await db.milestones.find_one({"evidence_ids": doc["_id"], "completed_on": {"$ne": None}})
        if not milestone or milestone.get("on_timeline", True) is False:
            return False
        return bool(await db.journeys.find_one({"_id": milestone["journey_id"], "visibility": "public"}))
    if purpose == "post":
        from app.routers.posts import can_see_post, post_with_image  # posts imports this module.

        post = await post_with_image(db, doc["_id"])
        return bool(post) and await can_see_post(db, post, user)
    if purpose == "message":
        message = await db.messages.find_one({"upload_id": doc["_id"]})
        if not message:
            return False
        return bool(await db.conversations.find_one({"_id": message["conversation_id"], "member_ids": user["_id"]}))
    if purpose == "challenge":
        # Shared check-ins are seen by the challenge's other participants.
        checkin = await db.challenge_checkins.find_one({"upload_id": doc["_id"], "shared": True})
        if not checkin:
            return False
        return bool(await db.challenge_participants.find_one({"challenge_id": checkin["challenge_id"], "user_id": user["_id"]}))
    return False


@router.get("/{upload_id}/file")
async def get_file(upload_id: str, request: Request, user: CurrentUser, size: Literal["thumb", "full"] = "full"):
    db = request.app.state.db
    doc = await db.uploads.find_one({"_id": object_id(upload_id, "file")})
    # Someone without access gets the same answer as for a missing file.
    if not doc or not await _can_see(db, doc, user):
        raise HTTPException(status_code=404, detail="We couldn't find that file.")
    if doc.get("resource") == "raw":
        data, content_type = await media.fetch_document(doc["public_id"])
        safe = re.sub(r"[^\w.\- ]+", "", doc.get("name") or "evidence") or "evidence"
        headers = {"Cache-Control": "private, max-age=3600", "Content-Disposition": f'inline; filename="{safe}"', "X-Content-Type-Options": "nosniff"}
        return Response(content=data, media_type=content_type, headers=headers)
    data, content_type = await media.fetch(doc["public_id"], size)
    return Response(content=data, media_type=content_type, headers={"Cache-Control": "private, max-age=3600"})


@router.delete("/{upload_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_file(upload_id: str, request: Request, user: CurrentUser):
    """Deletes a file and takes it off anything that uses it."""
    db = request.app.state.db
    doc = await db.uploads.find_one({"_id": object_id(upload_id, "file"), "owner_id": user["_id"]})
    if not doc:
        raise HTTPException(status_code=404, detail="We couldn't find that file.")
    await db.users.update_one({"_id": user["_id"], "photo_id": doc["_id"]}, {"$set": {"photo_id": None}})
    await db.profiles.update_one({"user_id": user["_id"], "cover_upload_id": doc["_id"]}, {"$set": {"cover_upload_id": None}})
    await db.journeys.update_many({"owner_id": user["_id"], "cover_upload_id": doc["_id"]}, {"$set": {"cover_upload_id": None}})
    async for post in db.posts.find({"author_id": user["_id"], "image_upload_ids": doc["_id"]}):
        left = [i for i in post["image_upload_ids"] if i != doc["_id"]]
        await db.posts.update_one({"_id": post["_id"]}, {"$set": {"image_upload_ids": left, "image_upload_id": left[0] if left else None}})
    await db.posts.update_many({"author_id": user["_id"], "image_upload_id": doc["_id"]}, {"$set": {"image_upload_id": None}})
    async for milestone in db.milestones.find({"owner_id": user["_id"], "evidence_ids": doc["_id"]}):
        await db.milestones.update_one({"_id": milestone["_id"]}, {"$set": without_evidence(milestone, {doc["_id"]})})
    await remove_upload(db, doc)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
