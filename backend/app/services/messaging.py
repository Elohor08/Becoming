"""Who may message whom, and the limits on messaging (BACKEND.md, Messages).

A conversation is between two members. Each of them has their own row in
`conversation_members` (unread count, archived, muted, pinned, "deleted for
me", and whether it's a request), so one person's choices never change what
the other sees.

Direct messages: people you follow, people who share a circle with you, and
accountability partners go straight to your inbox. Anyone else lands in
Requests, unless your setting ("Who can message me") turns them away.
"""

import re
from datetime import datetime, timedelta, timezone

from app.services.age import is_minor
from app.services.blocks import is_blocked
from app.services.circle_access import is_muted, my_circle_ids

DAILY_MESSAGES = 30
DAILY_NEW_CHATS = 10
REQUEST_MESSAGES = 3  # Before the other person accepts.
NEW_ACCOUNT = timedelta(hours=24)
LINK = re.compile(r"(https?://|www\.|\b[\w-]+\.(com|net|org|io|dev|ng|co|app|me|link|xyz|info)\b)", re.I)

MESSAGES_FROM = ("everyone", "connected", "following")


def utc(value):
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def day_start() -> datetime:
    now = datetime.now(timezone.utc)
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


async def messages_from(db, user_id) -> str:
    saved = await db.user_settings.find_one({"user_id": user_id}) or {}
    value = (saved.get("privacy") or {}).get("messages_from", "everyone")
    return value if value in MESSAGES_FROM else "everyone"


async def are_partners(db, a, b) -> bool:
    return bool(
        await db.partnerships.find_one(
            {"status": "active", "$or": [{"user_ids": [a, b]}, {"user_ids": [b, a]}]}
        )
    )


async def relation(db, me, other) -> dict:
    """How two members know each other, from `me`'s side."""
    i_follow = bool(await db.follows.find_one({"follower_id": me, "followee_id": other}))
    follows_me = bool(await db.follows.find_one({"follower_id": other, "followee_id": me}))
    shared = (await my_circle_ids(db, me)) & (await my_circle_ids(db, other))
    partners = await are_partners(db, me, other)
    if partners:
        label = "Accountability partner"
    elif i_follow and follows_me:
        label = "You follow each other"
    elif shared:
        label = "Same circle"
    elif i_follow:
        label = "You follow them"
    elif follows_me:
        label = "Follows you"
    else:
        label = "Not connected"
    return {"i_follow": i_follow, "follows_me": follows_me, "shared_circles": shared, "partners": partners, "label": label}


async def shared_circle_names(db, circle_ids) -> list[str]:
    if not circle_ids:
        return []
    return [c["name"] async for c in db.circles.find({"_id": {"$in": list(circle_ids)}})]


async def reach(db, sender: dict, recipient: dict) -> dict:
    """Can `sender` start a conversation with `recipient`?

    mode: "direct" (straight to their inbox), "request" (lands in their
    Requests) or "closed" (their setting doesn't allow it). `reason` explains
    a closed or request answer in words the sender sees."""
    if sender["_id"] == recipient["_id"]:
        return {"mode": "closed", "reason": "You can't message yourself."}
    if await is_blocked(db, sender["_id"], recipient["_id"]):
        return {"mode": "closed", "reason": "You can't message this person."}
    # Seen from the recipient's side: do they know the sender?
    rel = await relation(db, recipient["_id"], sender["_id"])
    # Under-18s only hear from people they follow (Step 43).
    setting = "following" if is_minor(recipient) else await messages_from(db, recipient["_id"])
    first = recipient["name"].split(" ")[0]
    if setting == "following":
        if rel["i_follow"] or rel["partners"]:
            return {"mode": "direct", "reason": None}
        return {"mode": "closed", "reason": f"{first} only accepts messages from people they follow. You can still follow them, reply to their posts, or invite them to be accountability partners."}
    connected = rel["i_follow"] or rel["partners"] or bool(rel["shared_circles"])
    if connected:
        return {"mode": "direct", "reason": None}
    if setting == "connected":
        return {"mode": "closed", "reason": f"{first} only accepts messages from people they follow, share a circle with, or partner with."}
    if await limited(db, sender):
        return {"mode": "closed", "reason": "Because of recent warnings from moderators, you can only message people you're connected with for now."}
    return {"mode": "request", "reason": f"You're not connected with {first}, so your message arrives as a request. They can accept, decline or block."}


async def limited(db, user: dict) -> bool:
    """Members a moderator muted, or warned twice or more, can't send
    requests to strangers for now."""
    warnings = 0
    async for m in db.circle_members.find({"user_id": user["_id"]}):
        if is_muted(m):
            return True
        warnings += m.get("warnings", 0)
    return warnings >= 2


async def sent_today(db, user_id) -> int:
    return await db.messages.count_documents({"sender_id": user_id, "created_at": {"$gte": day_start()}})


async def limits(db, user_id) -> dict:
    used = await sent_today(db, user_id)
    return {"cap": DAILY_MESSAGES, "left": max(0, DAILY_MESSAGES - used)}


def new_account(user: dict) -> bool:
    created = utc(user.get("created_at"))
    return bool(created) and datetime.now(timezone.utc) - created < NEW_ACCOUNT


def has_link(text: str | None) -> bool:
    return bool(text and LINK.search(text))
