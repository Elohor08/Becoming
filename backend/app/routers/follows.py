"""Following and finding people (PRD 24).

- Only public profiles can be followed, and only they appear in follower
  lists, search and suggestions. A private profile is hidden from all of it.
- Search and suggestions also leave out anyone who turned off "Let people
  discover me" in Settings.
- Following is one-way and needs no approval, as the design shows.
- Blocking (services/blocks.py) ends follows both ways and hides each person
  from the other.
"""

import re
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from pymongo.errors import DuplicateKeyError

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.services.blocks import is_blocked
from app.services.notify import notify
from app.services.people import discoverable, find_member, following_ids, is_public, person_cards, profiles_of, visible_users
from app.topics import TOPIC_KEYS, topic_pattern

router = APIRouter(prefix="/api/people", tags=["People"])

MAX_RESULTS = 30
MAX_LIST = 200


async def _visible_member(db, username: str, viewer: dict) -> dict:
    member = await find_member(db, username)
    if not member:
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    if member["_id"] != viewer["_id"]:
        if await is_blocked(db, member["_id"], viewer["_id"]):
            raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
        profile = await db.profiles.find_one({"user_id": member["_id"]})
        if not is_public(member, profile):
            raise HTTPException(status_code=403, detail="This profile is private.")
    return member


async def follow_counts(db, user_id) -> dict:
    return {
        "followers": await db.follows.count_documents({"followee_id": user_id}),
        "following_count": await db.follows.count_documents({"follower_id": user_id}),
    }


async def _state(db, member: dict, viewer: dict) -> dict:
    following = bool(await db.follows.find_one({"follower_id": viewer["_id"], "followee_id": member["_id"]}))
    return {"following": following, **await follow_counts(db, member["_id"])}


@router.post("/{username}/follow")
async def follow(username: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    member = await _visible_member(db, username, user)
    if member["_id"] == user["_id"]:
        raise HTTPException(status_code=422, detail="You can't follow yourself.")
    try:
        await db.follows.insert_one({"follower_id": user["_id"], "followee_id": member["_id"], "created_at": datetime.now(timezone.utc)})
        await notify(db, member["_id"], "new_follower", user["_id"])
    except DuplicateKeyError:
        pass  # Already following: nothing to do.
    return await _state(db, member, user)


# Blocking


@router.get("/blocked")
async def blocked_list(user: CurrentUser, request: Request):
    """Settings → Blocked users: the people you blocked."""
    db = request.app.state.db
    rows = [b async for b in db.blocks.find({"blocker_id": user["_id"]}).sort("created_at", -1)]
    users = {u["_id"]: u async for u in db.users.find({"_id": {"$in": [r["blocked_id"] for r in rows]}})}
    return [
        {
            "username": users[r["blocked_id"]].get("username"),
            "name": users[r["blocked_id"]]["name"],
            "photo_id": str(users[r["blocked_id"]]["photo_id"]) if users[r["blocked_id"]].get("photo_id") else None,
            "blocked_at": r["created_at"],
        }
        for r in rows
        if r["blocked_id"] in users and users[r["blocked_id"]].get("username")
    ]


@router.post("/{username}/block", status_code=status.HTTP_204_NO_CONTENT)
async def block(username: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    member = await find_member(db, username)
    if not member:
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    if member["_id"] == user["_id"]:
        raise HTTPException(status_code=422, detail="You can't block yourself.")
    await block_member(db, user, member["_id"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def block_member(db, user: dict, member_id) -> None:
    try:
        await db.blocks.insert_one({"blocker_id": user["_id"], "blocked_id": member_id, "created_at": datetime.now(timezone.utc)})
    except DuplicateKeyError:
        pass
    # Follows end both ways, and their notifications to you go.
    await db.follows.delete_many({"$or": [
        {"follower_id": user["_id"], "followee_id": member_id},
        {"follower_id": member_id, "followee_id": user["_id"]},
    ]})
    await db.notifications.delete_many({"user_id": user["_id"], "actor_ids": member_id})
    from app.routers.live import refresh_presence  # Avoids an import loop.

    await refresh_presence(db, user["_id"])


@router.delete("/{username}/block", status_code=status.HTTP_204_NO_CONTENT)
async def unblock(username: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    member = await find_member(db, username)
    if member:
        await db.blocks.delete_many({"blocker_id": user["_id"], "blocked_id": member["_id"]})
        from app.routers.live import refresh_presence  # Avoids an import loop.

        await refresh_presence(db, user["_id"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{username}/follow")
async def unfollow(username: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    member = await find_member(db, username)
    if not member:
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    # Unfollowing always works, even once a profile has gone private.
    await db.follows.delete_many({"follower_id": user["_id"], "followee_id": member["_id"]})
    return await _state(db, member, user)


async def _people_list(db, ids: list, viewer: dict) -> list:
    shown = await visible_users(db, ids, viewer["_id"])
    cards = await person_cards(db, [i for i in ids if i in shown], viewer["_id"])
    return [cards[i] for i in ids if i in cards]


@router.get("/{username}/followers")
async def followers(username: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    member = await _visible_member(db, username, user)
    ids = [f["follower_id"] async for f in db.follows.find({"followee_id": member["_id"]}).sort("created_at", -1).limit(MAX_LIST)]
    return await _people_list(db, ids, user)


@router.get("/{username}/following")
async def following(username: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    member = await _visible_member(db, username, user)
    ids = [f["followee_id"] async for f in db.follows.find({"follower_id": member["_id"]}).sort("created_at", -1).limit(MAX_LIST)]
    return await _people_list(db, ids, user)


@router.get("")
async def search_people(
    request: Request,
    user: CurrentUser,
    q: str | None = Query(default=None, max_length=80),
    interest: str | None = Query(default=None),
    topic: str | None = Query(default=None),
):
    """People by name or username, development interest, or journey topic."""
    db = request.app.state.db
    if interest and interest not in CATEGORIES:
        raise HTTPException(status_code=422, detail="Unknown category.")
    if topic and topic not in TOPIC_KEYS:
        raise HTTPException(status_code=422, detail="Unknown journey topic.")
    q = " ".join((q or "").split())
    if not (q or interest or topic):
        return await suggested(request, user)

    groups: list[list] = []
    if q:
        pattern = re.escape(q)
        groups.append(
            [u["_id"] async for u in db.users.find({"$or": [{"name": {"$regex": pattern, "$options": "i"}}, {"username_lower": {"$regex": pattern, "$options": "i"}}]}).limit(300)]
        )
    if interest:
        groups.append([p["user_id"] async for p in db.profiles.find({"interests": interest, "visibility": {"$ne": "private"}}).limit(300)])
    if topic:
        groups.append(
            [j["owner_id"] async for j in db.journeys.find({"visibility": "public", "title": {"$regex": topic_pattern(topic), "$options": "i"}}).limit(500)]
        )
    ids = list(dict.fromkeys(groups[0]))
    for group in groups[1:]:
        keep = set(group)
        ids = [i for i in ids if i in keep]
    ids = (await discoverable(db, ids, user["_id"]))[:MAX_RESULTS]
    cards = await person_cards(db, ids, user["_id"])
    return [cards[i] for i in ids if i in cards]


@router.get("/suggested")
async def suggested(request: Request, user: CurrentUser):
    """People to follow: others who share your interests or journey
    categories, not the most popular."""
    db = request.app.state.db
    mine = (await profiles_of(db, [user["_id"]])).get(user["_id"]) or {}
    interests = set(mine.get("interests", []))
    interests |= {j["category"] async for j in db.journeys.find({"owner_id": user["_id"]})}
    already = await following_ids(db, user["_id"])
    candidates: dict = {}
    if interests:
        async for p in db.profiles.find({"interests": {"$in": list(interests)}, "visibility": {"$ne": "private"}}).limit(300):
            candidates[p["user_id"]] = candidates.get(p["user_id"], 0) + len(interests & set(p.get("interests", [])))
        async for j in db.journeys.find({"visibility": "public", "category": {"$in": list(interests)}}).limit(300):
            candidates[j["owner_id"]] = candidates.get(j["owner_id"], 0) + 1
    ids = [i for i in candidates if i not in already]
    ids = await discoverable(db, ids, user["_id"])
    ids.sort(key=lambda i: -candidates[i])
    ids = ids[:6]
    cards = await person_cards(db, ids, user["_id"])
    return [cards[i] for i in ids if i in cards]
