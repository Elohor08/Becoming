"""Blocking (PRD 21, Settings → Blocked users).

A block works both ways: neither person sees the other's profile, posts or
replies, they can't follow each other, and neither can notify the other.
The blocked person isn't told. Circle membership isn't changed, but inside a
circle they still don't see each other's posts or replies.
"""


async def blocked_ids(db, user_id) -> set:
    """Everyone this member blocked, or who blocked them."""
    out = set()
    async for b in db.blocks.find({"$or": [{"blocker_id": user_id}, {"blocked_id": user_id}]}):
        out.add(b["blocked_id"] if b["blocker_id"] == user_id else b["blocker_id"])
    return out


async def is_blocked(db, a, b) -> bool:
    if a == b:
        return False
    return bool(
        await db.blocks.find_one({"$or": [{"blocker_id": a, "blocked_id": b}, {"blocker_id": b, "blocked_id": a}]})
    )
