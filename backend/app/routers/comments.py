"""Replies on posts (PRD 19.7, 20.4; DiscussionDetails.html).

Replies are one level deep: a reply to a reply joins the same thread. Anyone
who can see a post can read its replies. Replying needs the same right as
posting there: anyone signed in on a public post, members who aren't muted
in a circle.

Deleting a reply that has replies under it leaves "This reply was deleted"
in its place, so the conversation still makes sense.
"""

import asyncio
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator
from pymongo.errors import DuplicateKeyError

from app.deps import CurrentUser
from app.routers.posts import _utc, get_visible_post
from app.services.blocks import blocked_ids
from app.services.circle_access import membership, require_can_post, require_open
from app.services.notify import notify, snippet, take_back
from app.services.owned import object_id
from app.services.people import person_cards

router = APIRouter(tags=["Replies"])

MAX_REPLIES_SHOWN = 300


class CommentInput(BaseModel):
    body: str = Field(min_length=1, max_length=1000)
    parent_id: str | None = None

    @field_validator("body")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Write a reply first.")
        return value


async def recount_replies(db, post_id) -> int:
    count = await db.comments.count_documents({"post_id": post_id, "deleted": {"$ne": True}})
    await db.posts.update_one({"_id": post_id}, {"$set": {"reply_count": count}})
    return count


def _out(comment: dict, authors: dict, encouraged: set, viewer: dict, post: dict, top_id) -> dict:
    deleted = comment.get("deleted", False)
    return {
        "id": str(comment["_id"]),
        "parent_id": str(comment["parent_id"]) if comment.get("parent_id") else None,
        "body": None if deleted else comment["body"],
        "deleted": deleted,
        "author": None if deleted else authors.get(comment["author_id"]),
        "is_author_of_post": comment["author_id"] == post["author_id"],
        "is_mine": not deleted and comment["author_id"] == viewer["_id"],
        "encourage_count": comment.get("encourage_count", 0),
        "encouraged": comment["_id"] in encouraged,
        "top": comment["_id"] == top_id,
        "created_at": _utc(comment["created_at"]),
        "edited": not deleted and bool(comment.get("edited_at")),
        "replies": [],
    }


@router.get("/api/posts/{post_id}/comments")
async def list_comments(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await get_visible_post(db, post_id, user)
    blocked = await blocked_ids(db, user["_id"])
    # Replies from someone you blocked (or who blocked you) aren't shown, nor the replies under them.
    comments = [
        c async for c in db.comments.find({"post_id": post["_id"]}).sort("created_at", 1).limit(MAX_REPLIES_SHOWN) if c["author_id"] not in blocked
    ]
    ids = [c["_id"] for c in comments]
    authors, mine = await asyncio.gather(
        person_cards(db, [c["author_id"] for c in comments if not c.get("deleted")], user["_id"]),
        _encouraged(db, ids, user),
    )
    # "Top reply": the most encouraged first-level reply, once anyone has encouraged one.
    tops = [c for c in comments if not c.get("parent_id") and not c.get("deleted") and c.get("encourage_count", 0) > 0]
    top_id = max(tops, key=lambda c: c["encourage_count"])["_id"] if tops else None
    threads: dict = {}
    out = []
    for comment in comments:
        item = _out(comment, authors, mine, user, post, top_id)
        if comment.get("parent_id") and comment["parent_id"] in threads:
            threads[comment["parent_id"]]["replies"].append(item)
        elif not comment.get("parent_id"):
            threads[comment["_id"]] = item
            out.append(item)
    # A deleted reply with nothing left under it disappears completely.
    out = [c for c in out if not c["deleted"] or c["replies"]]
    return out


async def _encouraged(db, ids: list, user: dict) -> set:
    if not ids:
        return set()
    return {r["comment_id"] async for r in db.comment_reactions.find({"comment_id": {"$in": ids}, "user_id": user["_id"]})}


@router.post("/api/posts/{post_id}/comments", status_code=status.HTTP_201_CREATED)
async def add_comment(post_id: str, data: CommentInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await get_visible_post(db, post_id, user)
    if post.get("circle_id"):
        require_can_post(await membership(db, post["circle_id"], user["_id"]))
        require_open(await db.circles.find_one({"_id": post["circle_id"]}))
    parent_id = None
    parent = None
    if data.parent_id:
        parent = await db.comments.find_one({"_id": object_id(data.parent_id, "reply"), "post_id": post["_id"]})
        if not parent:
            raise HTTPException(status_code=404, detail="We couldn't find the reply you're answering.")
        parent_id = parent.get("parent_id") or parent["_id"]  # One level deep.
    now = datetime.now(timezone.utc)
    doc = {
        "post_id": post["_id"],
        "circle_id": post.get("circle_id"),
        "author_id": user["_id"],
        "parent_id": parent_id,
        "body": data.body,
        "encourage_count": 0,
        "created_at": now,
    }
    doc["_id"] = (await db.comments.insert_one(doc)).inserted_id
    count = await recount_replies(db, post["_id"])
    await db.posts.update_one({"_id": post["_id"]}, {"$set": {"last_activity_at": now}})
    about = {"post_id": post["_id"], "comment_id": doc["_id"], "circle_id": post.get("circle_id"), "snippet": snippet(data.body)}
    # The person you answered hears about it; the post's author too, once.
    if parent and not parent.get("deleted"):
        await notify(db, parent["author_id"], "comment_reply", user["_id"], **about)
    if not parent or parent["author_id"] != post["author_id"]:
        await notify(db, post["author_id"], "post_reply", user["_id"], **about)
    authors = await person_cards(db, [user["_id"]], user["_id"])
    return {**_out(doc, authors, set(), user, post, None), "reply_count": count}


class CommentEdit(BaseModel):
    body: str = Field(min_length=1, max_length=1000)

    tidy = field_validator("body")(CommentInput.tidy.__func__)


@router.patch("/api/comments/{comment_id}")
async def edit_comment(comment_id: str, data: CommentEdit, user: CurrentUser, request: Request):
    """Your own reply, with the same rights as replying there."""
    db = request.app.state.db
    comment = await db.comments.find_one({"_id": object_id(comment_id, "reply"), "author_id": user["_id"], "deleted": {"$ne": True}})
    if not comment:
        raise HTTPException(status_code=404, detail="We couldn't find that reply.")
    post = await get_visible_post(db, str(comment["post_id"]), user)
    if post.get("circle_id"):
        require_can_post(await membership(db, post["circle_id"], user["_id"]))
        require_open(await db.circles.find_one({"_id": post["circle_id"]}))
    if comment["body"] != data.body:
        now = datetime.now(timezone.utc)
        await db.comments.update_one({"_id": comment["_id"]}, {"$set": {"body": data.body, "edited_at": now}})
        comment.update(body=data.body, edited_at=now)
    authors = await person_cards(db, [user["_id"]], user["_id"])
    encouraged = await _encouraged(db, [comment["_id"]], user)
    return _out(comment, authors, encouraged, user, post, None)


@router.delete("/api/comments/{comment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_comment(comment_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    comment = await db.comments.find_one({"_id": object_id(comment_id, "reply"), "author_id": user["_id"], "deleted": {"$ne": True}})
    if not comment:
        raise HTTPException(status_code=404, detail="We couldn't find that reply.")
    await remove_comment(db, comment)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def remove_comment(db, comment: dict) -> None:
    """Deletes a reply, or blanks it when others replied under it."""
    has_replies = await db.comments.find_one({"parent_id": comment["_id"]})
    await db.comment_reactions.delete_many({"comment_id": comment["_id"]})
    await db.notifications.delete_many({"comment_id": comment["_id"]})
    if has_replies:
        await db.comments.update_one({"_id": comment["_id"]}, {"$set": {"deleted": True, "body": "", "encourage_count": 0}})
    else:
        await db.comments.delete_many({"_id": comment["_id"]})
        parent_id = comment.get("parent_id")
        if parent_id:
            # A blanked parent with no replies left goes too.
            parent = await db.comments.find_one({"_id": parent_id, "deleted": True})
            if parent and not await db.comments.find_one({"parent_id": parent_id}):
                await db.comments.delete_many({"_id": parent_id})
    await recount_replies(db, comment["post_id"])


async def _visible_comment(db, comment_id: str, user: dict) -> dict:
    comment = await db.comments.find_one({"_id": object_id(comment_id, "reply"), "deleted": {"$ne": True}})
    if not comment:
        raise HTTPException(status_code=404, detail="We couldn't find that reply.")
    await get_visible_post(db, str(comment["post_id"]), user)
    return comment


async def _recount(db, comment_id) -> int:
    count = await db.comment_reactions.count_documents({"comment_id": comment_id})
    await db.comments.update_one({"_id": comment_id}, {"$set": {"encourage_count": count}})
    return count


@router.put("/api/comments/{comment_id}/encourage")
async def encourage_comment(comment_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    comment = await _visible_comment(db, comment_id, user)
    try:
        await db.comment_reactions.insert_one({"comment_id": comment["_id"], "user_id": user["_id"], "created_at": datetime.now(timezone.utc)})
        await notify(
            db, comment["author_id"], "comment_encouraged", user["_id"], group=comment["_id"],
            post_id=comment["post_id"], comment_id=comment["_id"], circle_id=comment.get("circle_id"), snippet=snippet(comment["body"]),
        )
    except DuplicateKeyError:
        pass
    return {"encouraged": True, "encourage_count": await _recount(db, comment["_id"])}


@router.delete("/api/comments/{comment_id}/encourage")
async def unencourage_comment(comment_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    comment = await _visible_comment(db, comment_id, user)
    await db.comment_reactions.delete_many({"comment_id": comment["_id"], "user_id": user["_id"]})
    await take_back(db, comment["author_id"], "comment_encouraged", user["_id"], comment["_id"])
    return {"encouraged": False, "encourage_count": await _recount(db, comment["_id"])}
