"""Who can see and do what in a Growth Circle (PRD 19, CircleJoinRoles.html).

Every circle endpoint goes through these checks, so hiding a button in the
browser is never the only protection.

- Banned members can't see the circle at all: it is "not found" for them.
- A public circle's overview (purpose, rules, members) is open to anyone
  signed in. Its posts are for members, as the Create circle page says.
- A private circle shows only its name, purpose, category and size to people
  outside it. Only approved members see anything inside.
- Muted members can read but not post, reply or check in.

Roles: owner, admin, moderator, member. Joining a circle means its members
see your name and what you post there, even if your profile is private.
"""

from datetime import datetime, timezone

from fastapi import HTTPException, status

from app.services.owned import object_id

ROLES = ["owner", "admin", "moderator", "member"]
MANAGERS = {"owner", "admin"}
MODERATORS = {"owner", "admin", "moderator"}


def _not_found() -> HTTPException:
    return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="We couldn't find that circle.")


async def membership(db, circle_id, user_id) -> dict | None:
    return await db.circle_members.find_one({"circle_id": circle_id, "user_id": user_id})


def is_member(member: dict | None) -> bool:
    """In the circle (muted members are still members)."""
    if not member or member.get("status") == "banned":
        return False
    return True


def is_muted(member: dict | None) -> bool:
    if not member or member.get("status") != "muted":
        return False
    until = member.get("muted_until")
    if until and (until if until.tzinfo else until.replace(tzinfo=timezone.utc)) <= datetime.now(timezone.utc):
        return False  # The mute has run out.
    return True


async def load_circle(db, circle_id: str, user: dict) -> tuple[dict, dict | None]:
    """The circle and the viewer's membership; 404 when banned or missing."""
    circle = await db.circles.find_one({"_id": object_id(circle_id, "circle")})
    if not circle:
        raise _not_found()
    member = await membership(db, circle["_id"], user["_id"])
    if member and member.get("status") == "banned":
        raise _not_found()
    return circle, member


async def inside(db, circle_id: str, user: dict) -> tuple[dict, dict]:
    """For anything inside a circle: posts, check-ins. Members only."""
    circle, member = await load_circle(db, circle_id, user)
    if not is_member(member):
        detail = "Join this circle to see its discussions." if circle["visibility"] == "public" else "This circle is private. Only approved members can see inside."
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=detail)
    return circle, member


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def circle_state(circle: dict) -> str:
    """open, suspended (by the Becoming team, for a time or until restored)
    or archived (read-only and out of the directory)."""
    if circle.get("archived_at"):
        return "archived"
    if circle.get("suspended_at"):
        until = circle.get("suspended_until")
        if until is None or _aware(until) > datetime.now(timezone.utc):
            return "suspended"
    return "open"


def require_open(circle: dict | None) -> None:
    """Suspended and archived circles can be read but not added to."""
    state = circle_state(circle) if circle else "open"
    if state == "suspended":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This circle is suspended by the Becoming team for now. You can still read it, but posting, replies and joining are paused.")
    if state == "archived":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="This circle has been archived. You can still read it, but nothing new can be added.")


def require_can_post(member: dict | None) -> None:
    if not is_member(member):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Join this circle to post in it.")
    if is_muted(member):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="You're muted in this circle for now. You can still read and encourage.")


def require_role(member: dict | None, allowed: set, action: str) -> None:
    if not is_member(member) or member.get("role") not in allowed:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=f"Only circle admins can {action}.")


async def my_circle_ids(db, user_id) -> set:
    """Circles the member belongs to (including while muted)."""
    return {m["circle_id"] async for m in db.circle_members.find({"user_id": user_id, "status": {"$in": ["active", "muted"]}})}


async def banned_circle_ids(db, user_id) -> set:
    return {m["circle_id"] async for m in db.circle_members.find({"user_id": user_id, "status": "banned"})}


async def recount_members(db, circle_id) -> int:
    count = await db.circle_members.count_documents({"circle_id": circle_id, "status": {"$in": ["active", "muted"]}})
    await db.circles.update_one({"_id": circle_id}, {"$set": {"member_count": count}})
    return count
