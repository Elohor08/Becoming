"""In-app notifications (Notifications.html).

Each notification stores ids and a short snippet, never the private text of
anything else. Names are looked up when the list is read, so a renamed or
deleted account shows correctly.

Who gets what follows Settings → Notifications ("In app"). Messages about a
moderator's action on you are always delivered: they're about your account.

Encouragements on the same post or reply are grouped while unread:
"Tunde and 3 others encouraged your post".
"""

from datetime import datetime, timezone

from app.services.blocks import is_blocked

# kind → (Settings key that controls it, or None for always; filter tab)
KINDS = {
    "post_encouraged": ("encouragements", "people"),
    "comment_encouraged": ("encouragements", "people"),
    "post_reply": ("comments", "people"),
    "comment_reply": ("comments", "people"),
    "new_follower": ("followers", "people"),
    "join_request": ("circles", "circles"),
    "request_approved": ("circles", "circles"),
    "role_changed": ("circles", "circles"),
    "mod_action": (None, "circles"),
    "content_removed": (None, "circles"),
    "partner_invite": ("accountability", "people"),
    "partner_accepted": ("accountability", "people"),
    "partner_checkin": ("accountability", "people"),
}
GROUPED = {"post_encouraged", "comment_encouraged", "join_request", "partner_checkin"}
MAX_ACTORS = 5
SNIPPET = 90


def snippet(text: str | None) -> str | None:
    text = " ".join((text or "").split())
    if not text:
        return None
    return text if len(text) <= SNIPPET else text[: SNIPPET - 1].rstrip() + "…"


async def _wants(db, user_id, kind: str) -> bool:
    setting = KINDS[kind][0]
    if setting is None:
        return True
    saved = await db.user_settings.find_one({"user_id": user_id}) or {}
    return ((saved.get("notifications") or {}).get(setting) or {}).get("in_app", True)


async def notify(db, user_id, kind: str, actor_id=None, *, group=None, **data) -> None:
    """Tells user_id something happened. Never notifies you about yourself,
    or about someone either of you blocked."""
    if actor_id is not None and actor_id == user_id:
        return
    if actor_id is not None and await is_blocked(db, user_id, actor_id):
        return
    if not await _wants(db, user_id, kind):
        return
    now = datetime.now(timezone.utc)
    if kind in GROUPED and group is not None:
        existing = await db.notifications.find_one({"user_id": user_id, "kind": kind, "group": group, "read": False})
        if existing:
            actors = [a for a in existing.get("actor_ids", []) if a != actor_id]
            actors = ([actor_id] + actors)[:MAX_ACTORS] if actor_id is not None else actors
            others = existing.get("count", 1) + (0 if actor_id in existing.get("actor_ids", []) else 1)
            await db.notifications.update_one(
                {"_id": existing["_id"]}, {"$set": {"actor_ids": actors, "count": others, "created_at": now, **data}}
            )
            return
    await db.notifications.insert_one(
        {
            "user_id": user_id,
            "kind": kind,
            "tab": KINDS[kind][1],
            "group": group,
            "actor_ids": [actor_id] if actor_id is not None else [],
            "count": 1,
            "read": False,
            "created_at": now,
            **data,
        }
    )


async def take_back(db, user_id, kind: str, actor_id, group) -> None:
    """Un-encouraging soon after: the person drops out of an unread group."""
    existing = await db.notifications.find_one({"user_id": user_id, "kind": kind, "group": group, "read": False})
    if not existing or actor_id not in existing.get("actor_ids", []):
        return
    actors = [a for a in existing["actor_ids"] if a != actor_id]
    if not actors:
        await db.notifications.delete_many({"_id": existing["_id"]})
    else:
        await db.notifications.update_one({"_id": existing["_id"]}, {"$set": {"actor_ids": actors, "count": max(existing.get("count", 1) - 1, len(actors))}})
