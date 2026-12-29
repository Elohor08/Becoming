"""Running a Growth Circle: members and roles, join requests, reports and the
activity log (CircleMembers.html, CircleJoinRoles.html, Moderation.html,
MemberActionDialog.html).

Who can do what (the Roles and permissions table):
- Moderators, admins and the owner: see the member list, approve join
  requests, warn and mute members, remove posts and replies, handle reports.
- Admins and the owner: also remove and ban members, and change roles.
- Only the owner makes or removes admins. Nobody can act on someone of the
  same or a higher role, and nobody can act on themselves.

Members are told what was done and why, never who reported them. Every
action is written to the circle's activity log.
"""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.routers.comments import remove_comment
from app.routers.posts import _utc, remove_post
from app.routers.reports import REASONS
from app.services.circle_access import MANAGERS, MODERATORS, load_circle, recount_members, require_role
from app.services import audit, circle_stats
from app.services.days import Today
from app.services.notify import notify, snippet
from app.services.owned import object_id
from app.services.people import person_cards

router = APIRouter(prefix="/api/circles/{circle_id}/manage", tags=["Circle management"])

RANK = {"owner": 0, "admin": 1, "moderator": 2, "member": 3}
MAX_LIST = 500
RECENT = 3


async def _staff(db, circle_id: str, user: dict, allowed=MODERATORS, action="manage this circle"):
    circle, member = await load_circle(db, circle_id, user)
    require_role(member, allowed, action)
    return circle, member


async def log(db, circle, moderator_id, action: str, target_user_id=None, **extra) -> None:
    mine = await db.circle_members.find_one({"circle_id": circle["_id"], "user_id": moderator_id}) if moderator_id else None
    await db.moderation_actions.insert_one(
        {
            "circle_id": circle["_id"],
            "moderator_id": moderator_id,
            "target_user_id": target_user_id,
            "action": action,
            # The role they had when they did it, for the activity log.
            "actor_role": (mine or {}).get("role"),
            "created_at": datetime.now(timezone.utc),
            **extra,
        }
    )
    await audit.from_circle(db, circle, moderator_id, action, target_user_id, reason=extra.get("reason"), role=extra.get("role"))


def _status(member: dict, now: datetime) -> str:
    if member.get("status") == "banned":
        return "banned"
    until = member.get("muted_until")
    if member.get("status") == "muted" and (not until or _utc(until) > now):
        return "muted"
    return "active"


# Members


@router.get("/members")
async def manage_members(
    circle_id: str,
    request: Request,
    user: CurrentUser,
    q: str | None = Query(default=None, max_length=60),
    role: Literal["owner", "admin", "moderator", "member"] | None = None,
    status: Literal["active", "muted", "banned", "warned", "new"] | None = None,
):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, action="see the member list")
    now = datetime.now(timezone.utc)
    rows = [m async for m in db.circle_members.find({"circle_id": circle["_id"]}).limit(MAX_LIST)]
    ids = [m["user_id"] for m in rows]
    cards, posts, comments, reports = await asyncio.gather(
        person_cards(db, ids, user["_id"]),
        _all(db.posts.find({"circle_id": circle["_id"]})),
        _all(db.comments.find({"circle_id": circle["_id"], "deleted": {"$ne": True}})),
        _all(db.reports.find({"circle_id": circle["_id"], "status": "open"})),
    )
    activity: dict = {}
    for doc in posts + comments:
        a = activity.setdefault(doc["author_id"], {"count": 0, "last": None})
        a["count"] += 1
        created = _utc(doc["created_at"])
        a["last"] = max(a["last"], created) if a["last"] else created
    reported: dict = {}
    for r in reports:
        reported[r["target_user_id"]] = reported.get(r["target_user_id"], 0) + 1

    out = []
    for m in rows:
        person = cards.get(m["user_id"])
        if not person:
            continue
        state = _status(m, now)
        joined = _utc(m["joined_at"])
        row = {
            "person": person,
            "role": m["role"],
            "status": state,
            "muted_until": _utc(m["muted_until"]) if state == "muted" and m.get("muted_until") else None,
            "warnings": m.get("warnings", 0),
            "is_new": now - joined < timedelta(days=7),
            "joined_at": joined,
            "last_active": activity.get(m["user_id"], {}).get("last"),
            "post_count": activity.get(m["user_id"], {}).get("count", 0),
            "open_reports": reported.get(m["user_id"], 0),
        }
        out.append(row)

    words = " ".join((q or "").split()).lower()
    if words:
        out = [r for r in out if words in r["person"]["name"].lower() or words in (r["person"]["username"] or "").lower()]
    if role:
        out = [r for r in out if r["role"] == role]
    if status == "warned":
        out = [r for r in out if r["warnings"] and r["status"] == "active"]
    elif status == "new":
        out = [r for r in out if r["is_new"] and r["status"] != "banned"]
    elif status:
        out = [r for r in out if r["status"] == status]
    elif not status:
        out = [r for r in out if r["status"] != "banned"]
    out.sort(key=lambda r: (r["status"] == "banned", RANK.get(r["role"], 9), r["joined_at"]))
    return {"members": out, "total": len(out)}


async def _all(cursor) -> list:
    return [d async for d in cursor]


async def _target(db, circle, user_id: str) -> dict:
    target = await db.circle_members.find_one({"circle_id": circle["_id"], "user_id": object_id(user_id, "member")})
    if not target:
        raise HTTPException(status_code=404, detail="That person isn't in this circle.")
    return target


def _outranks(me: dict, target: dict) -> None:
    if me["user_id"] == target["user_id"]:
        raise HTTPException(status_code=422, detail="You can't do that to yourself.")
    if RANK[me["role"]] >= RANK[target["role"]]:
        raise HTTPException(status_code=403, detail="You can only do this to people with a lower role than yours.")


class RoleInput(BaseModel):
    role: Literal["admin", "moderator", "member"]


@router.put("/members/{user_id}/role")
async def change_role(circle_id: str, user_id: str, data: RoleInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, me = await _staff(db, circle_id, user, MANAGERS, "change roles")
    target = await _target(db, circle, user_id)
    if target.get("status") == "banned":
        raise HTTPException(status_code=422, detail="Unban this person before giving them a role.")
    _outranks(me, target)
    if data.role == "admin" and me["role"] != "owner":
        raise HTTPException(status_code=403, detail="Only the circle's owner can make someone an admin.")
    if target["role"] == data.role:
        return {"role": data.role}
    await db.circle_members.update_one({"_id": target["_id"]}, {"$set": {"role": data.role}})
    await log(db, circle, user["_id"], "role", target["user_id"], role=data.role, previous=target["role"])
    await notify(db, target["user_id"], "role_changed", None, circle_id=circle["_id"], role=data.role)
    return {"role": data.role}


class ActionInput(BaseModel):
    action: Literal["warn", "mute", "unmute", "remove", "ban", "unban"]
    days: Literal[1, 7, 30] | None = None
    reason: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=500)
    remove_recent: bool = False

    @field_validator("reason", "note")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


async def remove_recent(db, circle, moderator_id, author_id, reason=None) -> int:
    """Takes down the member's last few posts and replies in the circle."""
    posts = [p async for p in db.posts.find({"circle_id": circle["_id"], "author_id": author_id}).sort("created_at", -1).limit(RECENT)]
    comments = [c async for c in db.comments.find({"circle_id": circle["_id"], "author_id": author_id, "deleted": {"$ne": True}}).sort("created_at", -1).limit(RECENT)]
    for post in posts:
        await take_down(db, circle, moderator_id, "post", post, reason, notify_author=False)
    for comment in comments:
        await take_down(db, circle, moderator_id, "comment", comment, reason, notify_author=False)
    return len(posts) + len(comments)


async def take_down(db, circle, moderator_id, kind: str, doc: dict, reason=None, note=None, notify_author=True) -> None:
    """Removes a post or reply, keeping a copy of its words in the log
    (Removed content), and tells the author."""
    await log(
        db, circle, moderator_id, "remove_content", doc["author_id"],
        content={"type": kind, "body": doc.get("body", "")}, reason=reason, note=note,
    )
    if kind == "post":
        await remove_post(db, doc)
    else:
        await remove_comment(db, doc)
    await db.reports.update_many(
        {"target_type": kind, "target_id": doc["_id"], "status": "open"},
        {"$set": {"status": "resolved", "decided_by": moderator_id, "decided_at": datetime.now(timezone.utc)}},
    )
    if notify_author:
        await notify(
            db, doc["author_id"], "content_removed", None,
            circle_id=circle["_id"], removed=kind, snippet=snippet(doc.get("body")), reason=reason, note=note,
        )


@router.post("/members/{user_id}/action")
async def member_action(circle_id: str, user_id: str, data: ActionInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    needed = MODERATORS if data.action in ("warn", "mute", "unmute") else MANAGERS
    circle, me = await _staff(db, circle_id, user, needed, "do that")
    target = await _target(db, circle, user_id)
    _outranks(me, target)
    now = datetime.now(timezone.utc)
    banned = target.get("status") == "banned"
    if banned and data.action != "unban":
        raise HTTPException(status_code=422, detail="This person is banned. Unban them first.")
    if data.action == "unban" and not banned:
        raise HTTPException(status_code=422, detail="This person isn't banned.")

    if data.action == "warn":
        await db.circle_members.update_one({"_id": target["_id"]}, {"$inc": {"warnings": 1}})
    elif data.action == "mute":
        days = data.days or 7
        await db.circle_members.update_one({"_id": target["_id"]}, {"$set": {"status": "muted", "muted_until": now + timedelta(days=days)}})
    elif data.action == "unmute":
        await db.circle_members.update_one({"_id": target["_id"]}, {"$set": {"status": "active", "muted_until": None}})
    elif data.action == "remove":
        await db.circle_members.delete_many({"_id": target["_id"]})
    elif data.action == "ban":
        # The row stays, marked banned, so they can't find or rejoin the circle.
        await db.circle_members.update_one({"_id": target["_id"]}, {"$set": {"status": "banned", "role": "member", "muted_until": None, "banned_at": now}})
        await db.join_requests.delete_many({"circle_id": circle["_id"], "user_id": target["user_id"], "status": "pending"})
    elif data.action == "unban":
        await db.circle_members.delete_many({"_id": target["_id"]})  # They may ask to join again.

    removed = 0
    if data.remove_recent and data.action in ("warn", "mute", "remove", "ban"):
        removed = await remove_recent(db, circle, user["_id"], target["user_id"], data.reason)
    await log(
        db, circle, user["_id"], data.action, target["user_id"],
        days=data.days if data.action == "mute" else None, reason=data.reason, note=data.note, removed=removed or None,
    )
    if data.action != "unban":
        await notify(
            db, target["user_id"], "mod_action", None, circle_id=circle["_id"], action=data.action,
            days=(data.days or 7) if data.action == "mute" else None, reason=data.reason, note=data.note,
        )
    count = await recount_members(db, circle["_id"])
    return {"action": data.action, "member_count": count, "removed": removed}


# Join requests


@router.post("/requests/approve-all")
async def approve_all(circle_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, action="answer join requests")
    now = datetime.now(timezone.utc)
    approved = 0
    async for asked in db.join_requests.find({"circle_id": circle["_id"], "status": "pending"}):
        existing = await db.circle_members.find_one({"circle_id": circle["_id"], "user_id": asked["user_id"]})
        if existing and existing.get("status") == "banned":
            continue
        if not existing:
            await db.circle_members.insert_one({"circle_id": circle["_id"], "user_id": asked["user_id"], "role": "member", "status": "active", "joined_at": now})
        await db.join_requests.update_one({"_id": asked["_id"]}, {"$set": {"status": "approved", "decided_at": now, "decided_by": user["_id"]}})
        await notify(db, asked["user_id"], "request_approved", None, circle_id=circle["_id"])
        approved += 1
    count = await recount_members(db, circle["_id"])
    return {"approved": approved, "member_count": count}


# Reports


async def _reported_content(db, target_type: str, target_id) -> dict | None:
    if target_type == "post":
        return await db.posts.find_one({"_id": target_id})
    if target_type == "comment":
        return await db.comments.find_one({"_id": target_id, "deleted": {"$ne": True}})
    return None


@router.get("/reports")
async def circle_reports(circle_id: str, request: Request, user: CurrentUser, status: Literal["open", "closed"] = "open"):
    """Reports about posts, replies and members of this circle, one row per
    thing reported. Reporters' names are never included."""
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, action="see reports")
    flt = {"circle_id": circle["_id"], "status": "open" if status == "open" else {"$in": ["resolved", "dismissed"]}}
    reports = [r async for r in db.reports.find(flt).sort("created_at", -1).limit(MAX_LIST)]
    groups: dict = {}
    for r in reports:
        key = (r["target_type"], r["target_id"])
        g = groups.setdefault(key, {"target_type": r["target_type"], "target_id": r["target_id"], "user_id": r["target_user_id"], "reasons": {}, "count": 0, "details": [], "latest": r["created_at"], "status": r["status"]})
        g["count"] += 1
        g["reasons"][r["reason"]] = g["reasons"].get(r["reason"], 0) + 1
        if r.get("returned_note"):
            g["returned_note"] = r["returned_note"]
        if r.get("details") and len(g["details"]) < 3:
            g["details"].append(r["details"])
    cards = await person_cards(db, list({g["user_id"] for g in groups.values()}), user["_id"])
    out = []
    for g in groups.values():
        doc = await _reported_content(db, g["target_type"], g["target_id"])
        if g["target_type"] in ("post", "comment") and not doc and status == "open":
            continue  # Already gone.
        top = max(g["reasons"].items(), key=lambda kv: kv[1])[0]
        out.append(
            {
                "target_type": g["target_type"],
                "target_id": str(g["target_id"]),
                "person": cards.get(g["user_id"]),
                "content": snippet(doc.get("body")) if doc else None,
                "post_id": str(doc.get("post_id") or doc["_id"]) if doc else None,
                "posted_at": _utc(doc["created_at"]) if doc else None,
                "reason": top,
                "reason_label": REASONS[top],
                "reasons": [{"reason": k, "label": REASONS[k], "count": v} for k, v in sorted(g["reasons"].items(), key=lambda kv: -kv[1])],
                "count": g["count"],
                "details": g["details"],
                "status": g["status"],
                "latest": _utc(g["latest"]),
                "returned_note": g.get("returned_note"),
            }
        )
    out.sort(key=lambda r: r["latest"], reverse=True)
    return out


class Decision(BaseModel):
    target_type: Literal["post", "comment", "member"]
    target_id: str
    decision: Literal["remove", "remove_and_member", "dismiss", "escalate", "warn"]
    note: str | None = Field(default=None, max_length=500)

    @field_validator("note")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


@router.post("/reports/decide")
async def decide_report(circle_id: str, data: Decision, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, me = await _staff(db, circle_id, user, action="handle reports")
    target_id = object_id(data.target_id, "report")
    open_reports = [r async for r in db.reports.find({"circle_id": circle["_id"], "target_type": data.target_type, "target_id": target_id, "status": "open"})]
    if not open_reports:
        raise HTTPException(status_code=404, detail="Those reports have already been handled.")
    author_id = open_reports[0]["target_user_id"]
    reason_key = max({r["reason"] for r in open_reports}, key=lambda k: sum(1 for r in open_reports if r["reason"] == k))
    reason = REASONS[reason_key]
    now = datetime.now(timezone.utc)

    if data.decision == "escalate":
        # Passed up to the Becoming team (AdminEscalations.html). The
        # moderator's note goes with it; the reports leave this queue until
        # the team decides or sends them back.
        if not data.note:
            raise HTTPException(status_code=422, detail="Add a note for the Becoming team: what happened and what you've done so far.")
        await db.reports.update_many(
            {"circle_id": circle["_id"], "target_type": data.target_type, "target_id": target_id, "status": "open"},
            {"$set": {"status": "escalated", "escalated_by": user["_id"], "escalated_role": me["role"], "escalated_at": now, "escalation_note": data.note}},
        )
        await log(db, circle, user["_id"], "escalate", author_id, reason=reason, note=data.note, target_type=data.target_type)
        return {"status": "escalated"}

    if data.decision == "dismiss":
        await db.reports.update_many(
            {"circle_id": circle["_id"], "target_type": data.target_type, "target_id": target_id, "status": "open"},
            {"$set": {"status": "dismissed", "decided_by": user["_id"], "decided_at": now}},
        )
        await log(db, circle, user["_id"], "dismiss_report", author_id, reason=reason, note=data.note, target_type=data.target_type)
        return {"status": "dismissed"}

    if data.decision == "warn":
        # Warns the person who was reported and closes the reports
        # (ModeratorHome.html). Their post stays up.
        target = await db.circle_members.find_one({"circle_id": circle["_id"], "user_id": author_id})
        if not target or target.get("status") == "banned":
            raise HTTPException(status_code=422, detail="That person isn't in this circle any more.")
        _outranks(me, target)
        await db.circle_members.update_one({"_id": target["_id"]}, {"$inc": {"warnings": 1}})
        await log(db, circle, user["_id"], "warn", author_id, reason=reason, note=data.note)
        await notify(db, author_id, "mod_action", None, circle_id=circle["_id"], action="warn", reason=reason, note=data.note)
        await db.reports.update_many(
            {"circle_id": circle["_id"], "target_type": data.target_type, "target_id": target_id, "status": "open"},
            {"$set": {"status": "resolved", "decided_by": user["_id"], "decided_at": now}},
        )
        return {"status": "resolved"}

    removes_member = data.target_type == "member" or data.decision == "remove_and_member"
    if removes_member and me["role"] not in MANAGERS:
        raise HTTPException(status_code=403, detail="Only circle admins can remove members.")
    if data.target_type in ("post", "comment"):
        doc = await _reported_content(db, data.target_type, target_id)
        if doc:
            await take_down(db, circle, user["_id"], data.target_type, doc, reason, data.note)
    if removes_member:
        target = await db.circle_members.find_one({"circle_id": circle["_id"], "user_id": author_id})
        if target and target.get("status") != "banned":
            _outranks(me, target)
            await db.circle_members.delete_many({"_id": target["_id"]})
            await log(db, circle, user["_id"], "remove", author_id, reason=reason, note=data.note)
            await notify(db, author_id, "mod_action", None, circle_id=circle["_id"], action="remove", reason=reason, note=data.note)
            await recount_members(db, circle["_id"])
    await db.reports.update_many(
        {"circle_id": circle["_id"], "target_type": data.target_type, "target_id": target_id, "status": "open"},
        {"$set": {"status": "resolved", "decided_by": user["_id"], "decided_at": now}},
    )
    return {"status": "resolved"}


class RemoveInput(BaseModel):
    target_type: Literal["post", "comment"]
    target_id: str
    reason: str | None = Field(default=None, max_length=200)
    note: str | None = Field(default=None, max_length=500)


@router.post("/content/remove")
async def remove_content(circle_id: str, data: RemoveInput, request: Request, user: CurrentUser):
    """A moderator takes down a post or reply in the circle."""
    db = request.app.state.db
    circle, me = await _staff(db, circle_id, user, action="remove posts")
    doc = await _reported_content(db, data.target_type, object_id(data.target_id, data.target_type))
    if not doc or doc.get("circle_id") != circle["_id"]:
        raise HTTPException(status_code=404, detail="We couldn't find that in this circle.")
    author = await db.circle_members.find_one({"circle_id": circle["_id"], "user_id": doc["author_id"]})
    if author and author["user_id"] != user["_id"] and RANK[me["role"]] >= RANK.get(author["role"], 3):
        raise HTTPException(status_code=403, detail="You can only remove posts from people with a lower role than yours.")
    await take_down(db, circle, user["_id"], data.target_type, doc, (data.reason or "").strip() or None, (data.note or "").strip() or None, notify_author=doc["author_id"] != user["_id"])
    return {"removed": True}


# Activity log and removed content


ACTION_LABELS = {
    "warn": "warned",
    "mute": "muted",
    "unmute": "unmuted",
    "remove": "removed from the circle",
    "ban": "banned",
    "unban": "unbanned",
    "role": "changed the role of",
    "remove_content": "removed a post or reply by",
    "dismiss_report": "dismissed a report about",
    "escalate": "passed to the Becoming team a report about",
    "returned": "got back from the Becoming team a report about",
}


GROUPS = {
    "content": {"remove_content"},
    "members": {"warn", "mute", "unmute", "remove", "ban", "unban"},
    "roles": {"role"},
    "reports": {"dismiss_report", "escalate", "returned"},
    "settings": {"settings"},
    "activities": {"activity", "pin", "unpin", "event", "event_cancelled", "event_message"},
}


def title(a: dict) -> str:
    """What happened, in a few words (CommLog.html)."""
    action = a["action"]
    if action == "mute":
        days = a.get("days") or 7
        return f"Muted member for {days} {'day' if days == 1 else 'days'}"
    if action == "role":
        if a.get("role") == "moderator":
            return "Appointed moderator" if a.get("previous") != "admin" else "Changed admin to moderator"
        if a.get("role") == "admin":
            return "Made admin"
        return {"moderator": "Ended moderator role", "admin": "Ended admin role"}.get(a.get("previous"), "Changed role")
    if action == "remove_content":
        return "Removed reply" if (a.get("content") or {}).get("type") == "comment" else "Removed post"
    return {
        "warn": "Warned member",
        "unmute": "Unmuted member",
        "remove": "Removed member",
        "ban": "Banned member",
        "unban": "Unbanned member",
        "dismiss_report": "Dismissed report",
        "escalate": "Escalated to Becoming team",
        "returned": "Returned by Becoming team",
        "settings": "Changed settings",
        "activity": "Posted announcement" if a.get("what") == "announcement" else "Started introductions" if a.get("what") == "introductions" else "Pinned discussion",
        "pin": "Pinned post",
        "unpin": "Unpinned post",
        "event": "Planned event",
        "event_cancelled": "Cancelled event",
        "event_message": "Messaged registrants",
    }.get(action, action)


@router.get("/log")
async def activity_log(
    circle_id: str,
    request: Request,
    user: CurrentUser,
    removed_only: bool = False,
    actor: str | None = None,
    kind: Literal["content", "members", "roles", "reports", "settings", "activities"] | None = None,
    days: int = 0,
):
    """The circle's activity log (CommLog.html). Entries can't be edited or
    deleted. Filters: who did it, the kind of action and how far back."""
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, action="see the activity log")
    if days not in (0, 7, 30, 90, 365):
        raise HTTPException(status_code=422, detail="Choose 7, 30, 90 or 365 days.")
    flt: dict = {"circle_id": circle["_id"]}
    if removed_only:
        flt["action"] = "remove_content"
    elif kind:
        flt["action"] = {"$in": list(GROUPS[kind])}
    if actor:
        flt["moderator_id"] = object_id(actor, "person")
    if days:
        flt["created_at"] = {"$gte": datetime.now(timezone.utc) - timedelta(days=days)}
    rows = [a async for a in db.moderation_actions.find(flt).sort("created_at", -1).limit(200)]
    ids = [a["moderator_id"] for a in rows] + [a["target_user_id"] for a in rows if a.get("target_user_id")]
    people = {u["_id"]: u async for u in db.users.find({"_id": {"$in": ids}})}
    users = {k: u["name"] for k, u in people.items()}
    roles = {m["user_id"]: m["role"] async for m in db.circle_members.find({"circle_id": circle["_id"], "user_id": {"$in": [a["moderator_id"] for a in rows]}})}

    def actor_role(a: dict) -> str:
        if a["action"] == "returned" or (not a.get("actor_role") and (people.get(a["moderator_id"]) or {}).get("admin_role")):
            return "team"
        return a.get("actor_role") or roles.get(a["moderator_id"]) or "moderator"

    return [
        {
            "id": str(a["_id"]),
            "action": a["action"],
            "title": title(a),
            "label": ACTION_LABELS.get(a["action"], a["action"]),
            "moderator": users.get(a["moderator_id"], "A former moderator"),
            "moderator_id": str(a["moderator_id"]) if a.get("moderator_id") else None,
            "moderator_role": actor_role(a),
            "changed": a.get("changed"),
            "target": users.get(a.get("target_user_id"), "a former member") if a.get("target_user_id") else None,
            "role": a.get("role"),
            "days": a.get("days"),
            "reason": a.get("reason"),
            "note": a.get("note"),
            "content": a.get("content"),
            "created_at": _utc(a["created_at"]),
        }
        for a in rows
    ]


@router.get("/log/people")
async def log_people(circle_id: str, request: Request, user: CurrentUser):
    """Everyone who appears as "who" in the log, for its filter."""
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, action="see the activity log")
    ids = list({a["moderator_id"] async for a in db.moderation_actions.find({"circle_id": circle["_id"]}).limit(2000) if a.get("moderator_id")})
    people = [{"id": str(u["_id"]), "name": u["name"]} async for u in db.users.find({"_id": {"$in": ids}})]
    return sorted(people, key=lambda p: p["name"].lower())


# The admin console: overview and analytics (CommOverview.html,
# CommAnalytics.html), and the moderator's own home (ModeratorHome.html).


@router.get("/overview")
async def overview(circle_id: str, request: Request, user: CurrentUser, today: Today):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, MANAGERS, "see the overview")
    return await circle_stats.overview(db, circle, user["_id"], today)


@router.get("/analytics")
async def analytics(circle_id: str, request: Request, user: CurrentUser, today: Today, months: int = 0):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, MANAGERS, "see this circle's analytics")
    if months not in (0, 3, 6):
        raise HTTPException(status_code=422, detail="Choose 3 or 6 months, or since the circle started.")
    return await circle_stats.analytics(db, circle, months, today)


@router.get("/home")
async def moderator_home(circle_id: str, request: Request, user: CurrentUser, today: Today):
    db = request.app.state.db
    circle, me = await _staff(db, circle_id, user, action="see the moderator dashboard")
    return await circle_stats.moderator_home(db, circle, me, user, today)
