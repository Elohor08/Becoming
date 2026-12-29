"""Other members as the community sees them.

A member is visible to others when their account exists and their profile is
public (profiles are public unless made private, and a member who never saved
a profile counts as public). "Discoverable" (Settings → Privacy) is separate:
it only decides whether someone is suggested or found in search. People you
already follow stay reachable through their profile either way.
"""

import asyncio

from app.services.blocks import blocked_ids
from app.usernames import normalise


async def _all(cursor) -> list:
    return [doc async for doc in cursor]


async def profiles_of(db, user_ids) -> dict:
    ids = list(dict.fromkeys(user_ids))
    if not ids:
        return {}
    return {p["user_id"]: p async for p in db.profiles.find({"user_id": {"$in": ids}})}


def is_public(user: dict | None, profile: dict | None) -> bool:
    if not user or user.get("deleted_at"):
        return False
    return (profile or {}).get("visibility", "public") != "private"


async def visible_users(db, user_ids, viewer_id=None) -> set:
    """The ids in user_ids whose profiles others may see. The viewer always
    sees themselves, and never sees anyone they blocked or who blocked them."""
    ids = list(dict.fromkeys(user_ids))
    if not ids:
        return set()
    users, profiles, blocked = await asyncio.gather(
        _all(db.users.find({"_id": {"$in": ids}})),
        profiles_of(db, ids),
        blocked_ids(db, viewer_id) if viewer_id is not None else _none(),
    )
    users = {u["_id"]: u for u in users}
    return {uid for uid in ids if uid == viewer_id or (uid not in blocked and is_public(users.get(uid), profiles.get(uid)))}


async def _none() -> set:
    return set()


async def hidden_from_discovery(db, user_ids) -> set:
    """Members who turned off "Let people discover me"."""
    ids = list(dict.fromkeys(user_ids))
    if not ids:
        return set()
    return {
        s["user_id"]
        async for s in db.user_settings.find({"user_id": {"$in": ids}})
        if (s.get("privacy") or {}).get("discoverable", True) is False
    }


async def following_ids(db, viewer_id) -> set:
    return {f["followee_id"] async for f in db.follows.find({"follower_id": viewer_id})}


async def person_cards(db, user_ids, viewer_id) -> dict:
    """{user_id: card} for showing an author or a search result. Only call
    with ids already known to be visible."""
    ids = list(dict.fromkeys(user_ids))
    if not ids:
        return {}
    users, profiles, followed = await asyncio.gather(
        _all(db.users.find({"_id": {"$in": ids}})), profiles_of(db, ids), following_ids(db, viewer_id)
    )
    users = {u["_id"]: u for u in users}
    identity_ids = [p["headline_identity_id"] for p in profiles.values() if p.get("headline_identity_id")]
    identities = {}
    if identity_ids:
        identities = {i["_id"]: i["title"] async for i in db.identities.find({"_id": {"$in": identity_ids}})}
    cards = {}
    for uid in ids:
        user = users.get(uid)
        if not user:
            continue
        profile = profiles.get(uid) or {}
        cards[uid] = {
            "id": str(uid),
            "name": user["name"],
            "username": user.get("username"),
            "photo_id": str(user["photo_id"]) if user.get("photo_id") else None,
            "headline": identities.get(profile.get("headline_identity_id")),
            "bio": profile.get("bio"),
            "location": profile.get("location"),
            "interests": profile.get("interests", []),
            "is_me": uid == viewer_id,
            "following": uid in followed,
        }
    return cards


async def find_member(db, username: str):
    """A member by username, or None. Usernames are matched without regard
    to capitals."""
    user = await db.users.find_one({"username_lower": normalise(username)})
    if not user or user.get("deleted_at"):
        return None
    return user



async def discoverable(db, user_ids, viewer_id) -> list:
    """Of user_ids, the onboarded members others may see who allow discovery,
    leaving out the viewer. Keeps the order given."""
    ids = [i for i in dict.fromkeys(user_ids) if i != viewer_id]
    if not ids:
        return []
    from app.services.age import young_unless_followed  # Avoids an import loop.

    ready = {u["_id"] async for u in db.users.find({"_id": {"$in": ids}, "onboarded_at": {"$ne": None}})}
    shown = await visible_users(db, [i for i in ids if i in ready], viewer_id)
    hidden, young = await asyncio.gather(hidden_from_discovery(db, list(shown)), young_unless_followed(db, list(shown), viewer_id))
    # Under-18s only show up for people they follow (Step 43).
    return [i for i in ids if i in shown and i not in hidden and i not in young]
