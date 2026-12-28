"""Roles and permissions, appointing and role invitations
(AdminRoles.html, AdminAppoint.html, AdminRoleInvite.html).

- Platform roles (super admin, analyst) live on users.admin_role. Super
  admins can switch or revoke them, never their own, and Becoming always
  keeps at least one super admin.
- Community roles are circle roles: owner and admin show as "Community
  admin", moderator as "Moderator". A super admin appoints someone by
  invitation; the role starts only when that person accepts.
- Only verified members who aren't suspended and have no recent warnings
  can be appointed.
- Every grant, change, revocation and invitation is in the audit log.
"""

from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator
from pymongo.errors import DuplicateKeyError

from app.deps import CurrentUser
from app.services import admin_access as access
from app.services import audit
from app.services.circle_access import circle_state, recount_members
from app.services.notify import notify
from app.services.owned import object_id
from app.services.suspension import suspended

router = APIRouter(prefix="/api/admin", tags=["Admin"])
member_router = APIRouter(prefix="/api/role-invites", tags=["Role invitations"])

ROLE_LABELS = {"super_admin": "Super admin", "analyst": "Analyst", "community_admin": "Community admin", "moderator": "Moderator"}
SCOPES = {"super_admin": "All of Becoming", "analyst": "Analytics and AI insights, read-only"}
CIRCLE_ROLE = {"owner": "community_admin", "admin": "community_admin", "moderator": "moderator"}
RANK = ["super_admin", "analyst", "community_admin", "moderator"]
ACTIVE_MEMBER = {"$in": ["active", "muted"]}
WARNING_DAYS = 30
EXPIRY_DAYS = (3, 7, 14)
MAX_COMMUNITIES = 5

# What each role can do (AdminRoles.html "Default permissions by role").
# These are the rules the server already applies; they're shown, not edited.
DEFAULTS = [
    ("See all communities", "yes", "no", "no"),
    ("Manage an assigned community", "yes", "yes", "limited"),
    ("Manage members", "yes", "yes", "limited"),
    ("Appoint moderators", "yes", "yes", "no"),
    ("Moderate content", "yes", "yes", "yes"),
    ("Community analytics", "yes", "theirs", "no"),
    ("Platform analytics and AI insights", "yes", "no", "no"),
    ("Appoint or remove community admins", "yes", "no", "no"),
    ("Suspend accounts platform-wide", "yes", "no", "no"),
]
ROLE_CAN = {
    "admin": [
        "Welcome and approve new members",
        "Keep discussions safe, with moderators you choose",
        "Change the circle's details and rules",
        "See how the community is doing",
    ],
    "moderator": [
        "Review reports and remove posts that break the rules",
        "Warn or mute members for a while",
        "Pass serious problems to the Becoming team",
    ],
}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


# ---------- who has access ----------


@router.get("/roles")
async def roles(request: Request, user: access.Roles):
    db = request.app.state.db
    people: dict = {}
    async for u in db.users.find({"admin_role": {"$in": list(access.ROLES)}}, {"name": 1, "photo_id": 1, "admin_role": 1}):
        people[u["_id"]] = {"user": u, "role": u["admin_role"], "communities": []}
    circles = {c["_id"]: c async for c in db.circles.find({"archived_at": None}, {"name": 1, "archived_at": 1})}
    async for m in db.circle_members.find({"role": {"$in": list(CIRCLE_ROLE)}, "status": ACTIVE_MEMBER}):
        if m["circle_id"] not in circles:
            continue
        entry = people.setdefault(m["user_id"], {"user": None, "role": None, "communities": []})
        entry["communities"].append({"id": str(m["circle_id"]), "name": circles[m["circle_id"]]["name"], "role": CIRCLE_ROLE[m["role"]], "owner": m["role"] == "owner"})
    missing = [uid for uid, e in people.items() if e["user"] is None]
    async for u in db.users.find({"_id": {"$in": missing}}, {"name": 1, "photo_id": 1, "admin_role": 1}):
        people[u["_id"]]["user"] = u

    rows = []
    for uid, e in people.items():
        u = e["user"]
        if not u:
            continue
        last = next(iter([a async for a in db.audit_log.find({"actor_id": uid}).sort("at", -1).limit(1)]), None)
        community_role = "community_admin" if any(c["role"] == "community_admin" for c in e["communities"]) else ("moderator" if e["communities"] else None)
        role = e["role"] or community_role
        rows.append(
            {
                "id": str(uid),
                "name": u.get("name") or "Member",
                "photo_id": str(u["photo_id"]) if u.get("photo_id") else None,
                "role": role,
                "role_label": ROLE_LABELS[role],
                "platform": e["role"],
                "scope": SCOPES.get(e["role"]) or ", ".join(
                    sorted(c["name"] + (" (moderator)" if role == "community_admin" and c["role"] == "moderator" else "") for c in e["communities"])
                ),
                "communities": sorted(e["communities"], key=lambda c: c["name"].lower()),
                "last_action": _aware(last["at"]) if last else None,
                "is_me": uid == user["_id"],
            }
        )
    rows.sort(key=lambda r: (RANK.index(r["role"]), r["name"].lower()))

    invites = []
    async for inv in db.role_invites.find({"status": {"$in": ["pending", "draft"]}}).sort("created_at", -1):
        if inv["status"] == "pending" and _aware(inv["expires_at"]) <= _now():
            continue
        invites.append(await _invite_out(db, inv))
    return {
        "people": rows,
        "invites": invites,
        "defaults": [{"label": d[0], "super_admin": d[1], "community_admin": d[2], "moderator": d[3]} for d in DEFAULTS],
    }


async def _invite_out(db, inv: dict) -> dict:
    person = await db.users.find_one({"_id": inv["user_id"]}, {"name": 1})
    names = [c["name"] async for c in db.circles.find({"_id": {"$in": inv["circle_ids"]}}, {"name": 1})]
    return {
        "id": str(inv["_id"]),
        "person": (person or {}).get("name") or "A former member",
        "user_id": str(inv["user_id"]),
        "role": inv["role"],
        "role_label": "Community admin" if inv["role"] == "admin" else "Moderator",
        "communities": names,
        "status": inv["status"],
        "invited_by": inv.get("invited_by_name"),
        "expires_at": _aware(inv["expires_at"]),
    }


async def _person(db, user_id: str) -> dict:
    person = await db.users.find_one({"_id": object_id(user_id, "member")})
    if not person:
        raise HTTPException(status_code=404, detail="We couldn't find that member.")
    return person


class PlatformRoleInput(BaseModel):
    role: Literal["super_admin", "analyst"]


async def _keeps_a_super_admin(db, person: dict) -> None:
    if person.get("admin_role") == "super_admin" and await db.users.count_documents({"admin_role": "super_admin"}) <= 1:
        raise HTTPException(status_code=422, detail="Becoming needs at least one super admin. Appoint another before changing this one.")


@router.put("/roles/{user_id}/platform")
async def change_platform_role(user_id: str, data: PlatformRoleInput, request: Request, user: access.Roles):
    db = request.app.state.db
    person = await _person(db, user_id)
    if person["_id"] == user["_id"]:
        raise HTTPException(status_code=422, detail="You can't change your own role. Ask another super admin.")
    if person.get("admin_role") not in access.ROLES:
        raise HTTPException(status_code=422, detail="This person has no platform role to change.")
    if person["admin_role"] == data.role:
        return {"role": data.role}
    if data.role != "super_admin":
        await _keeps_a_super_admin(db, person)
    await db.users.update_one({"_id": person["_id"]}, {"$set": {"admin_role": data.role}})
    await audit.record(db, user, user["admin_role"], f"Changed role to {ROLE_LABELS[data.role].lower()}", target_type="member", target_id=person["_id"], target_label=person.get("name"))
    return {"role": data.role}


class RevokeInput(BaseModel):
    scope: Literal["platform", "community"]
    circle_id: str | None = None  # Community: one circle, or all of them.
    reason: str | None = Field(default=None, max_length=300)


@router.post("/roles/{user_id}/revoke")
async def revoke(user_id: str, data: RevokeInput, request: Request, user: access.Roles):
    """Takes effect at once: the admin pass is checked against the role on
    every request, and circle roles are checked on every circle action."""
    db = request.app.state.db
    person = await _person(db, user_id)
    if person["_id"] == user["_id"]:
        raise HTTPException(status_code=422, detail="You can't revoke your own role. Ask another super admin.")
    if data.scope == "platform":
        if person.get("admin_role") not in access.ROLES:
            raise HTTPException(status_code=422, detail="This person has no platform role.")
        await _keeps_a_super_admin(db, person)
        old = person["admin_role"]
        await db.users.update_one({"_id": person["_id"]}, {"$set": {"admin_role": None}})
        await audit.record(db, user, user["admin_role"], "Revoked role", target_type="member", target_id=person["_id"], target_label=f"{person.get('name')}, {ROLE_LABELS[old].lower()}", reason=data.reason)
        return {"revoked": 1}
    flt: dict = {"user_id": person["_id"], "role": {"$in": list(CIRCLE_ROLE)}, "status": ACTIVE_MEMBER}
    if data.circle_id:
        flt["circle_id"] = object_id(data.circle_id, "community")
    done = 0
    async for m in db.circle_members.find(flt):
        circle = await db.circles.find_one({"_id": m["circle_id"]}, {"name": 1})
        await db.circle_members.update_one({"_id": m["_id"]}, {"$set": {"role": "member"}})
        label = ROLE_LABELS[CIRCLE_ROLE[m["role"]]].lower()
        await audit.record(db, user, user["admin_role"], "Revoked role", target_type="member", target_id=person["_id"], target_label=f"{person.get('name')}, {label}, {(circle or {}).get('name')}", community_id=m["circle_id"], community_name=(circle or {}).get("name"), reason=data.reason)
        await notify(db, person["_id"], "role_changed", None, circle_id=m["circle_id"], role="member")
        done += 1
    if not done:
        raise HTTPException(status_code=422, detail="This person has no community role to revoke.")
    return {"revoked": done}


# ---------- appointing ----------


async def eligibility(db, person: dict) -> str | None:
    """Why this member can't be appointed, or None if they can."""
    if not person.get("email_verified"):
        return "Hasn't verified their email yet."
    if suspended(person):
        return "Their account is suspended."
    since = _now() - timedelta(days=WARNING_DAYS)
    if person.get("team_warned_at") and _aware(person["team_warned_at"]) >= since:
        return "Was warned by the Becoming team in the last 30 days."
    if await db.moderation_actions.find_one({"target_user_id": person["_id"], "action": {"$in": ["warn", "mute", "ban"]}, "created_at": {"$gte": since}}):
        return "Had a warning or mute in a circle in the last 30 days."
    return None


@router.get("/appoint/people")
async def find_people(request: Request, user: access.Roles, q: str = Query(default="", max_length=60), id: str | None = None):
    import re

    db = request.app.state.db
    if id:
        flt: dict = {"_id": object_id(id, "member")}
    elif len(q.strip()) >= 2:
        pattern = {"$regex": re.escape(q.strip()), "$options": "i"}
        flt = {"$or": [{"name": pattern}, {"username": pattern}]}
    else:
        return []
    found = [u async for u in db.users.find(flt).limit(8)]
    out = []
    for u in found:
        profile = await db.profiles.find_one({"user_id": u["_id"]}, {"statement": 1, "location": 1}) or {}
        circles = await db.circle_members.count_documents({"user_id": u["_id"], "status": ACTIVE_MEMBER})
        manages = await db.circle_members.count_documents({"user_id": u["_id"], "role": {"$in": ["owner", "admin"]}, "status": ACTIVE_MEMBER})
        created = _aware(u.get("created_at"))
        out.append(
            {
                "id": str(u["_id"]),
                "name": u.get("name") or "Member",
                "username": u.get("username"),
                "photo_id": str(u["photo_id"]) if u.get("photo_id") else None,
                "headline": profile.get("statement"),
                "location": profile.get("location"),
                "since": created,
                "circles": circles,
                "manages": manages,
                "blocked": await eligibility(db, u),
            }
        )
    return out


@router.get("/appoint/communities")
async def find_communities(request: Request, user: access.Roles, q: str = Query(default="", max_length=60), id: str | None = None):
    import re

    db = request.app.state.db
    flt: dict = {"archived_at": None}
    if id:
        flt["_id"] = object_id(id, "community")
    elif q.strip():
        flt["name"] = {"$regex": re.escape(q.strip()), "$options": "i"}
    out = []
    async for c in db.circles.find(flt).sort("name", 1).limit(20):
        admins = await db.circle_members.count_documents({"circle_id": c["_id"], "role": {"$in": ["owner", "admin"]}, "status": ACTIVE_MEMBER})
        out.append({"id": str(c["_id"]), "name": c["name"], "colour": c.get("colour", "blue"), "members": c.get("member_count", 0), "has_admin": bool(admins), "state": circle_state(c)})
    return out


class InviteInput(BaseModel):
    user_id: str
    circle_ids: list[str] = Field(min_length=1, max_length=MAX_COMMUNITIES)
    role: Literal["admin", "moderator"]
    message: str = Field(min_length=1, max_length=800)
    expires_days: Literal[3, 7, 14] = 7
    send: bool = True

    @field_validator("message")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Write a short message to the person you're inviting.")
        return value


@router.post("/invites", status_code=201)
async def create_invite(data: InviteInput, request: Request, user: access.Roles):
    db = request.app.state.db
    person = await _person(db, data.user_id)
    reason = await eligibility(db, person)
    if reason:
        raise HTTPException(status_code=422, detail=f"{person.get('name')} can't be appointed right now. {reason}")
    ids = list(dict.fromkeys(object_id(c, "community") for c in data.circle_ids))
    circles = [c async for c in db.circles.find({"_id": {"$in": ids}})]
    if len(circles) != len(ids):
        raise HTTPException(status_code=404, detail="We couldn't find one of those communities.")
    for c in circles:
        if circle_state(c) == "archived":
            raise HTTPException(status_code=422, detail=f"{c['name']} is archived.")
        member = await db.circle_members.find_one({"circle_id": c["_id"], "user_id": person["_id"]})
        if member and member.get("status") == "banned":
            raise HTTPException(status_code=422, detail=f"{person.get('name')} is banned from {c['name']}.")
    now = _now()
    doc = {
        "user_id": person["_id"],
        "circle_ids": ids,
        "role": data.role,
        "message": data.message,
        "status": "pending" if data.send else "draft",
        "invited_by": user["_id"],
        "invited_by_name": user.get("name"),
        "expires_days": data.expires_days,
        "created_at": now,
        "expires_at": now + timedelta(days=data.expires_days),
    }
    result = await db.role_invites.insert_one(doc)
    doc["_id"] = result.inserted_id
    names = ", ".join(c["name"] for c in circles)
    label = "community admin" if data.role == "admin" else "moderator"
    await audit.record(db, user, user["admin_role"], f"Invited {label}" if data.send else f"Saved {label} invitation", target_type="member", target_id=person["_id"], target_label=f"{person.get('name')} → {names}", community_id=ids[0], community_name=names)
    if data.send:
        await _deliver(db, doc, circles)
    return await _invite_out(db, doc)


async def _deliver(db, inv: dict, circles: list) -> None:
    await notify(db, inv["user_id"], "role_invite", None, circle_id=circles[0]["_id"], invite_id=str(inv["_id"]), role=inv["role"], link=f"/invitations/{inv['_id']}")


async def _invite(db, invite_id: str) -> dict:
    inv = await db.role_invites.find_one({"_id": object_id(invite_id, "invitation")})
    if not inv:
        raise HTTPException(status_code=404, detail="We couldn't find that invitation.")
    return inv


@router.post("/invites/{invite_id}/send")
async def send_invite(invite_id: str, request: Request, user: access.Roles):
    db = request.app.state.db
    inv = await _invite(db, invite_id)
    if inv["status"] != "draft":
        raise HTTPException(status_code=422, detail="This invitation has already been sent.")
    now = _now()
    inv.update({"status": "pending", "expires_at": now + timedelta(days=inv.get("expires_days", 7))})
    await db.role_invites.update_one({"_id": inv["_id"]}, {"$set": {"status": "pending", "expires_at": inv["expires_at"], "sent_at": now}})
    circles = [c async for c in db.circles.find({"_id": {"$in": inv["circle_ids"]}})]
    await _deliver(db, inv, circles)
    return await _invite_out(db, inv)


@router.post("/invites/{invite_id}/withdraw")
async def withdraw_invite(invite_id: str, request: Request, user: access.Roles):
    db = request.app.state.db
    inv = await _invite(db, invite_id)
    if inv["status"] not in ("pending", "draft"):
        raise HTTPException(status_code=422, detail="This invitation has already been answered.")
    await db.role_invites.update_one({"_id": inv["_id"]}, {"$set": {"status": "withdrawn", "answered_at": _now()}})
    await db.notifications.delete_many({"user_id": inv["user_id"], "kind": "role_invite", "invite_id": str(inv["_id"])})
    person = await db.users.find_one({"_id": inv["user_id"]}, {"name": 1})
    await audit.record(db, user, user["admin_role"], "Withdrew invitation", target_type="member", target_id=inv["user_id"], target_label=(person or {}).get("name"))
    return {"status": "withdrawn"}


# ---------- the invited member ----------


async def _member_invite(db, invite_id: str, user: dict) -> dict:
    inv = await db.role_invites.find_one({"_id": object_id(invite_id, "invitation"), "user_id": user["_id"]})
    if not inv or inv["status"] == "draft":
        raise HTTPException(status_code=404, detail="We couldn't find that invitation.")
    return inv


async def _member_out(db, inv: dict) -> dict:
    circles = [c async for c in db.circles.find({"_id": {"$in": inv["circle_ids"]}})]
    expired = inv["status"] == "pending" and _aware(inv["expires_at"]) <= _now()
    return {
        "id": str(inv["_id"]),
        "role": inv["role"],
        "role_label": "Community admin" if inv["role"] == "admin" else "Moderator",
        "communities": [{"id": str(c["_id"]), "name": c["name"], "members": c.get("member_count", 0)} for c in circles],
        "message": inv["message"],
        "invited_by": inv.get("invited_by_name") or "The Becoming team",
        "can": ROLE_CAN[inv["role"]],
        "status": "expired" if expired else inv["status"],
        "expires_at": _aware(inv["expires_at"]),
    }


@member_router.get("")
async def my_invites(request: Request, user: CurrentUser):
    """Invitations still waiting for an answer."""
    db = request.app.state.db
    out = []
    async for inv in db.role_invites.find({"user_id": user["_id"], "status": "pending"}).sort("created_at", -1):
        if _aware(inv["expires_at"]) > _now():
            out.append(await _member_out(db, inv))
    return out


@member_router.get("/{invite_id}")
async def one_invite(invite_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    return await _member_out(db, await _member_invite(db, invite_id, user))


@member_router.post("/{invite_id}/accept")
async def accept(invite_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    inv = await _member_invite(db, invite_id, user)
    if inv["status"] != "pending" or _aware(inv["expires_at"]) <= _now():
        raise HTTPException(status_code=422, detail="This invitation is no longer open.")
    now = _now()
    first = None
    async for c in db.circles.find({"_id": {"$in": inv["circle_ids"]}}):
        if circle_state(c) == "archived":
            continue
        member = await db.circle_members.find_one({"circle_id": c["_id"], "user_id": user["_id"]})
        if member and member.get("status") == "banned":
            continue
        if member:
            if member["role"] == "owner" or (member["role"] == "admin" and inv["role"] == "moderator"):
                first = first or c["_id"]
                continue  # Already has this role or a higher one.
            await db.circle_members.update_one({"_id": member["_id"]}, {"$set": {"role": inv["role"], "status": "active", "muted_until": None}})
        else:
            try:
                await db.circle_members.insert_one({"circle_id": c["_id"], "user_id": user["_id"], "role": inv["role"], "status": "active", "joined_at": now})
            except DuplicateKeyError:
                pass
            await recount_members(db, c["_id"])
        first = first or c["_id"]
        await audit.record(db, user, CIRCLE_ROLE[inv["role"]], f"Accepted {'community admin' if inv['role'] == 'admin' else 'moderator'} role", target_type="community", target_id=c["_id"], target_label=c["name"], community_id=c["_id"], community_name=c["name"])
    await db.role_invites.update_one({"_id": inv["_id"]}, {"$set": {"status": "accepted", "answered_at": now}})
    await db.notifications.update_many({"user_id": user["_id"], "kind": "role_invite", "invite_id": str(inv["_id"])}, {"$set": {"read": True}})
    return {"status": "accepted", "circle_id": str(first) if first else None}


@member_router.post("/{invite_id}/decline")
async def decline(invite_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    inv = await _member_invite(db, invite_id, user)
    if inv["status"] != "pending":
        raise HTTPException(status_code=422, detail="This invitation is no longer open.")
    await db.role_invites.update_one({"_id": inv["_id"]}, {"$set": {"status": "declined", "answered_at": _now()}})
    await db.notifications.update_many({"user_id": user["_id"], "kind": "role_invite", "invite_id": str(inv["_id"])}, {"$set": {"read": True}})
    return {"status": "declined"}
