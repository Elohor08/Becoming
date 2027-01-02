"""Notifications.html: the list, the unread count for the bell, and marking
them read. Kept for 90 days."""

from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response, status

from app.deps import CurrentUser
from app.routers.posts import _utc
from app.services.blocks import blocked_ids
from app.services.owned import object_id
from app.services.people import person_cards

router = APIRouter(prefix="/api/notifications", tags=["Notifications"])

MAX_LIST = 100
KEEP = timedelta(days=90)


def _link(n: dict, actor: dict | None) -> str | None:
    kind = n["kind"]
    if n.get("link"):
        return n["link"]
    circle = str(n["circle_id"]) if n.get("circle_id") else None
    if n.get("post_id") and kind in ("post_encouraged", "post_reposted", "comment_encouraged", "post_reply", "comment_reply"):
        return f"/community/posts/{n['post_id']}"
    if kind == "partner_invite":
        return "/community/connections"
    if kind in ("partner_accepted", "partner_checkin", "partner_nudge", "partner_might_need") and n.get("partnership_id"):
        return f"/community/connections/partners/{n['partnership_id']}"
    if kind in ("new_follower", "invite_joined"):
        return f"/u/{actor['username']}" if actor and actor.get("username") else None
    if kind == "role_invite" and n.get("invite_id"):
        return f"/invitations/{n['invite_id']}"
    if kind == "report_returned" and circle:
        return f"/community/circles/{circle}/manage/moderation"
    if kind == "join_request" and circle:
        return f"/community/circles/{circle}/manage/requests"
    if circle and not (kind == "mod_action" and n.get("action") in ("remove", "ban")):
        return f"/community/circles/{circle}"
    return None


@router.get("")
async def list_notifications(request: Request, user: CurrentUser, tab: Literal["all", "circles", "people"] = "all"):
    db = request.app.state.db
    since = datetime.now(timezone.utc) - KEEP
    flt: dict = {"user_id": user["_id"], "created_at": {"$gte": since}}
    if tab != "all":
        flt["tab"] = tab
    items = [n async for n in db.notifications.find(flt).sort("created_at", -1).limit(MAX_LIST)]
    blocked = await blocked_ids(db, user["_id"])
    actor_ids = [a for n in items for a in n.get("actor_ids", []) if a not in blocked]
    circle_ids = list({n["circle_id"] for n in items if n.get("circle_id")})
    cards = await person_cards(db, actor_ids, user["_id"])
    circles = {c["_id"]: c["name"] async for c in db.circles.find({"_id": {"$in": circle_ids}})} if circle_ids else {}
    partnership_ids = list({n["partnership_id"] for n in items if n.get("partnership_id")})
    partnerships = {p["_id"]: p["status"] async for p in db.partnerships.find({"_id": {"$in": partnership_ids}})} if partnership_ids else {}

    out = []
    for n in items:
        actors = [cards[a] for a in n.get("actor_ids", []) if a in cards]
        if n.get("actor_ids") and not actors:
            continue  # Everyone involved has left or is blocked.
        actor = actors[0] if actors else None
        out.append(
            {
                "id": str(n["_id"]),
                "kind": n["kind"],
                "tab": n.get("tab"),
                "read": n.get("read", False),
                "actor": {k: actor[k] for k in ("name", "username", "photo_id")} if actor else None,
                "others": max(n.get("count", 1) - 1, 0) if actor else 0,
                "circle": {"id": str(n["circle_id"]), "name": circles[n["circle_id"]]} if n.get("circle_id") in circles else None,
                "snippet": n.get("snippet"),
                "action": n.get("action"),
                "days": n.get("days"),
                "reason": n.get("reason"),
                "note": n.get("note"),
                "role": n.get("role"),
                "removed": n.get("removed"),
                "extra": n.get("extra") or {},
                "link": _link(n, actor),
                "partnership": {"id": str(n["partnership_id"]), "status": partnerships.get(n["partnership_id"], "ended")} if n.get("partnership_id") else None,
                "created_at": _utc(n["created_at"]),
            }
        )
    return out


@router.get("/unread-count")
async def unread_count(request: Request, user: CurrentUser):
    db = request.app.state.db
    since = datetime.now(timezone.utc) - KEEP
    count = await db.notifications.count_documents({"user_id": user["_id"], "read": False, "created_at": {"$gte": since}})
    return {"count": count}


@router.post("/read-all", status_code=status.HTTP_204_NO_CONTENT)
async def read_all(request: Request, user: CurrentUser):
    db = request.app.state.db
    await db.notifications.update_many({"user_id": user["_id"], "read": False}, {"$set": {"read": True}})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/{notification_id}/read", status_code=status.HTTP_204_NO_CONTENT)
async def read_one(notification_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    result = await db.notifications.update_one(
        {"_id": object_id(notification_id, "notification"), "user_id": user["_id"]}, {"$set": {"read": True}}
    )
    if not result.matched_count:
        raise HTTPException(status_code=404, detail="We couldn't find that notification.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
