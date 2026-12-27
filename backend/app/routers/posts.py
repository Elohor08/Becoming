"""Community posts (PRD 20): progress, questions, lessons and wins.

Who sees a post:
- Its author, always.
- Anyone signed in, for a public post, while the author's profile is public.
  When an author makes their profile private, their posts disappear from
  the community until they make it public again.
(Posts shared to a Growth Circle arrive with circles in Step 9.)

A post can carry one picture, one link, and a connected journey, which must
be one of the author's public journeys. Sharing a completed milestone makes a
"Celebrating a win" post with the milestone attached. The journey and
milestone cards are worked out each time a post is shown, so they vanish if
the journey is made private or the milestone is un-completed.
"""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator
from pymongo.errors import DuplicateKeyError

from app.deps import CurrentUser
from app.routers.uploads import owned_upload, remove_upload_id
from app.services.owned import object_id
from app.services.people import person_cards, visible_users
from app.services.progress import progress_by_journey

router = APIRouter(prefix="/api/posts", tags=["Posts"])

PostType = Literal["progress", "advice", "lesson", "win", "resource", "question", "new_journey"]
MAX_POSTS_PER_HOUR = 20


class PostInput(BaseModel):
    type: PostType
    body: str = Field(min_length=1, max_length=2000)
    link: str | None = Field(default=None, max_length=300)
    image_upload_id: str | None = None
    journey_id: str | None = None
    milestone_id: str | None = None

    @field_validator("body")
    @classmethod
    def tidy_body(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Write something to post.")
        return value

    @field_validator("link")
    @classmethod
    def check_link(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        if not value:
            return None
        if any(c.isspace() for c in value) or "<" in value or ">" in value or '"' in value:
            raise ValueError("Use a web address without spaces.")
        if not value.lower().startswith(("http://", "https://")):
            if ":" in value.split("/")[0]:
                raise ValueError("Use a normal web address.")
            value = f"https://{value}"
        return value


async def can_see_post(db, post: dict, viewer: dict) -> bool:
    if post["author_id"] == viewer["_id"]:
        return True
    if post.get("visibility") != "public":
        return False
    return post["author_id"] in await visible_users(db, [post["author_id"]])


async def get_visible_post(db, post_id: str, viewer: dict) -> dict:
    post = await db.posts.find_one({"_id": object_id(post_id, "post")})
    if not post or not await can_see_post(db, post, viewer):
        raise HTTPException(status_code=404, detail="We couldn't find that post.")
    return post


async def posts_out(db, posts: list[dict], viewer: dict) -> list[dict]:
    """Posts as pages show them, with a handful of queries however many."""
    if not posts:
        return []
    ids = [p["_id"] for p in posts]
    journey_ids = list({p["journey_id"] for p in posts if p.get("journey_id")})
    milestone_ids = [p["milestone_id"] for p in posts if p.get("milestone_id")]

    async def docs(collection, flt, wanted):
        return [d async for d in collection.find(flt)] if wanted else []

    # Independent lookups run together: each is a trip to the database.
    authors, reactions, saves, journey_docs, milestone_docs = await asyncio.gather(
        person_cards(db, [p["author_id"] for p in posts], viewer["_id"]),
        docs(db.reactions, {"post_id": {"$in": ids}, "user_id": viewer["_id"]}, True),
        docs(db.saved_posts, {"post_id": {"$in": ids}, "user_id": viewer["_id"]}, True),
        docs(db.journeys, {"_id": {"$in": journey_ids}, "visibility": "public"}, journey_ids),
        docs(db.milestones, {"_id": {"$in": milestone_ids}, "completed_on": {"$ne": None}}, milestone_ids),
    )
    encouraged = {r["post_id"] for r in reactions}
    saved = {s["post_id"] for s in saves}
    journeys = {j["_id"]: j for j in journey_docs}
    milestones = {m["_id"]: m for m in milestone_docs}
    by_owner: dict = {}
    for j in journeys.values():
        by_owner.setdefault(j["owner_id"], []).append(j["_id"])
    progress: dict = {}
    for part in await asyncio.gather(*(progress_by_journey(db, owner_id, owned) for owner_id, owned in by_owner.items())):
        progress.update(part)

    out = []
    for post in posts:
        author = authors.get(post["author_id"])
        if not author:
            continue
        journey = journeys.get(post.get("journey_id"))
        journey_card = None
        if journey and journey["owner_id"] == post["author_id"]:
            stops = progress.get(journey["_id"], {})
            journey_card = {
                "title": journey["title"],
                "category": journey["category"],
                "stops_reached": stops.get("stops_reached", 0),
                "stops_total": stops.get("stops_total", 0),
            }
        milestone = milestones.get(post.get("milestone_id"))
        out.append(
            {
                "id": str(post["_id"]),
                "type": post["type"],
                "body": post["body"],
                "link": post.get("link"),
                "image_id": str(post["image_upload_id"]) if post.get("image_upload_id") else None,
                "visibility": post.get("visibility", "public"),
                "category": post.get("category"),
                "author": author,
                "journey": journey_card,
                # Only shown while its journey is public, like the journey card.
                "milestone": {"title": milestone["title"]} if milestone and journey_card else None,
                "encourage_count": post.get("encourage_count", 0),
                "encouraged": post["_id"] in encouraged,
                "saved": post["_id"] in saved,
                "is_mine": post["author_id"] == viewer["_id"],
                # Marked as UTC so browsers show the right local time.
                "created_at": post["created_at"] if post["created_at"].tzinfo else post["created_at"].replace(tzinfo=timezone.utc),
            }
        )
    return out


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_post(data: PostInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    now = datetime.now(timezone.utc)
    recent = await db.posts.count_documents({"author_id": user["_id"], "created_at": {"$gte": now - timedelta(hours=1)}})
    if recent >= MAX_POSTS_PER_HOUR:
        raise HTTPException(status_code=429, detail="You've posted a lot this hour. Take a breather and try again later.")

    milestone = None
    journey_id = data.journey_id
    if data.milestone_id:
        milestone = await db.milestones.find_one({"_id": object_id(data.milestone_id, "milestone"), "owner_id": user["_id"]})
        if not milestone:
            raise HTTPException(status_code=404, detail="We couldn't find that milestone.")
        if not milestone.get("completed_on"):
            raise HTTPException(status_code=422, detail="Complete the milestone before sharing it.")
        journey_id = str(milestone["journey_id"])

    journey = None
    if journey_id:
        journey = await db.journeys.find_one({"_id": object_id(journey_id, "journey"), "owner_id": user["_id"]})
        if not journey:
            raise HTTPException(status_code=404, detail="We couldn't find that journey.")
        if journey.get("visibility", "private") != "public":
            raise HTTPException(status_code=422, detail=f"“{journey['title']}” is private. Make it public to share it.")

    image = await owned_upload(db, data.image_upload_id, user, "post")
    if image and image.get("resource") == "raw":
        raise HTTPException(status_code=422, detail="Choose a picture: a JPG, PNG or HEIC.")
    if image and await db.posts.find_one({"image_upload_id": image["_id"]}):
        raise HTTPException(status_code=422, detail="That picture is already on another post. Upload it again.")

    doc = {
        "author_id": user["_id"],
        "type": data.type,
        "body": data.body,
        "link": data.link,
        "image_upload_id": image["_id"] if image else None,
        "journey_id": journey["_id"] if journey else None,
        "milestone_id": milestone["_id"] if milestone else None,
        "category": journey["category"] if journey else None,
        "visibility": "public",
        "encourage_count": 0,
        "created_at": now,
    }
    doc["_id"] = (await db.posts.insert_one(doc)).inserted_id
    return (await posts_out(db, [doc], user))[0]


@router.get("/saved")
async def saved_posts(user: CurrentUser, request: Request):
    db = request.app.state.db
    saves = [s async for s in db.saved_posts.find({"user_id": user["_id"]}).sort("created_at", -1).limit(100)]
    found = {p["_id"]: p async for p in db.posts.find({"_id": {"$in": [s["post_id"] for s in saves]}})} if saves else {}
    posts = [found[s["post_id"]] for s in saves if s["post_id"] in found]
    shown = await visible_users(db, [p["author_id"] for p in posts], user["_id"])
    return await posts_out(db, [p for p in posts if p["author_id"] in shown and (p.get("visibility") == "public" or p["author_id"] == user["_id"])], user)


@router.get("/{post_id}")
async def get_post(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await get_visible_post(db, post_id, user)
    return (await posts_out(db, [post], user))[0]


async def remove_post(db, post: dict) -> None:
    """Deletes a post with its reactions, saves and picture."""
    await db.reactions.delete_many({"post_id": post["_id"]})
    await db.saved_posts.delete_many({"post_id": post["_id"]})
    await db.posts.delete_many({"_id": post["_id"]})
    await remove_upload_id(db, post.get("image_upload_id"), post["author_id"])


@router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await db.posts.find_one({"_id": object_id(post_id, "post"), "author_id": user["_id"]})
    if not post:
        raise HTTPException(status_code=404, detail="We couldn't find that post.")
    await remove_post(db, post)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _count(db, post_id) -> int:
    return await db.reactions.count_documents({"post_id": post_id})


@router.put("/{post_id}/encourage")
async def encourage(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await get_visible_post(db, post_id, user)
    try:
        await db.reactions.insert_one({"post_id": post["_id"], "user_id": user["_id"], "kind": "encourage", "created_at": datetime.now(timezone.utc)})
    except DuplicateKeyError:
        pass
    count = await _count(db, post["_id"])
    await db.posts.update_one({"_id": post["_id"]}, {"$set": {"encourage_count": count}})
    return {"encouraged": True, "encourage_count": count}


@router.delete("/{post_id}/encourage")
async def unencourage(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await get_visible_post(db, post_id, user)
    await db.reactions.delete_many({"post_id": post["_id"], "user_id": user["_id"]})
    count = await _count(db, post["_id"])
    await db.posts.update_one({"_id": post["_id"]}, {"$set": {"encourage_count": count}})
    return {"encouraged": False, "encourage_count": count}


@router.put("/{post_id}/save")
async def save(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await get_visible_post(db, post_id, user)
    try:
        await db.saved_posts.insert_one({"post_id": post["_id"], "user_id": user["_id"], "created_at": datetime.now(timezone.utc)})
    except DuplicateKeyError:
        pass
    return {"saved": True}


@router.delete("/{post_id}/save")
async def unsave(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post_oid = object_id(post_id, "post")
    # Unsaving works even if the post is no longer visible.
    await db.saved_posts.delete_many({"post_id": post_oid, "user_id": user["_id"]})
    return {"saved": False}
