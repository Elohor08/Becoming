"""Invite a friend (Step 44).

Every member's invite link is /join/<username>. The page it opens only shows
the inviter's first name: never anything else from their profile, and not
even that for private profiles or under-18s. Sign-up remembers who invited
the new member; once they confirm their email (auth.confirm_verification
calls `welcome`), the two follow each other and the inviter is told.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Request
from pymongo.errors import DuplicateKeyError

from app.deps import CurrentUser
from app.services.age import is_minor
from app.services.blocks import is_blocked
from app.services.notify import notify
from app.services.people import find_member, is_public, profiles_of
from app.services.rate_limit import rate_limit

router = APIRouter(prefix="/api/invites", tags=["Invites"])


async def joined_count(db, user_id) -> int:
    return await db.users.count_documents({"invited_by": user_id, "email_verified": True})


@router.get("/me")
async def my_invite(user: CurrentUser, request: Request):
    return {"path": f"/join/{user['username']}", "joined": await joined_count(request.app.state.db, user["_id"])}


@router.get("/{username}", dependencies=[Depends(rate_limit("invite-view", 60, 60))])
async def invite_page(username: str, request: Request):
    """Public: what the invite page may say about the inviter."""
    db = request.app.state.db
    member = await find_member(db, username)
    if not member:
        return {"username": None, "first_name": None}
    profile = (await profiles_of(db, [member["_id"]])).get(member["_id"])
    if not is_public(member, profile) or is_minor(member):
        # The link still works; it just doesn't say who sent it.
        return {"username": member["username"], "first_name": None}
    return {"username": member["username"], "first_name": member["name"].split(" ")[0]}


async def inviter_for(db, username: str | None):
    """The member a sign-up's invite link came from, or None."""
    if not username:
        return None
    member = await find_member(db, username)
    return member if member and not member.get("suspended_at") else None


async def _follow(db, follower, followee) -> None:
    try:
        await db.follows.insert_one({"follower_id": follower, "followee_id": followee, "created_at": datetime.now(timezone.utc)})
    except DuplicateKeyError:
        pass


async def welcome(db, user: dict) -> None:
    """After an invited member confirms their email: follow each other and
    tell the inviter. Runs once."""
    inviter_id = user.get("invited_by")
    if not inviter_id or user.get("invite_welcomed"):
        return
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"invite_welcomed": True}})
    inviter = await db.users.find_one({"_id": inviter_id})
    if not inviter or inviter.get("deleted_at") or await is_blocked(db, inviter_id, user["_id"]):
        return
    await _follow(db, user["_id"], inviter_id)
    await _follow(db, inviter_id, user["_id"])
    await notify(db, inviter_id, "invite_joined", user["_id"])
