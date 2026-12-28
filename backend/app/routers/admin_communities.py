"""Communities in the admin tools (AdminCommunities.html, AdminCommunityAction.html).

Every Growth Circle with who runs it and how it's doing. Super admins can
suspend a circle (members can still read, but nobody can post, reply or
join), restore it, archive it (read-only and out of the directory) or bring
it back. Each of these needs a reason, tells the circle's admins, and is
recorded in the audit log.

Only counts and names: nothing anyone wrote in a circle is shown here.
"""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.services import admin_access as access
from app.services import audit
from app.services.circle_access import circle_state
from app.services.notify import notify
from app.services.owned import object_id

router = APIRouter(prefix="/api/admin/communities", tags=["Admin"])

HEALTH = ["thriving", "steady", "quiet", "needs_admin", "suspended", "archived"]
HEALTH_LABELS = {
    "thriving": "Thriving",
    "steady": "Steady",
    "quiet": "Quiet",
    "needs_admin": "Needs an admin",
    "suspended": "Suspended",
    "archived": "Archived",
}
SUSPEND_REASONS = {
    "scams": "Repeated scams or selling, against platform guidelines",
    "harassment": "Harassment or hate that wasn't dealt with",
    "unsafe": "Unsafe or harmful content",
    "purpose": "No longer follows its purpose",
    "inactive": "Inactive for a long time",
    "admin_request": "The community admin asked for it",
    "other": "Something else (see the note)",
}
STAFF = ("owner", "admin", "moderator")
ACTIVE_MEMBER = {"$in": ["active", "muted"]}
WAITING_DAYS = 7


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def health(circle: dict, has_admin: bool, members: int, active: int) -> str:
    """Thriving: a fifth of members posted or replied this week. Steady: at
    least one in twenty. Otherwise quiet."""
    state = circle_state(circle)
    if state != "open":
        return state
    if not has_admin:
        return "needs_admin"
    if members and active / members >= 0.2:
        return "thriving"
    if members and active / members >= 0.05:
        return "steady"
    return "quiet"


async def _week_activity(db) -> dict:
    since = _now() - timedelta(days=7)
    flt = {"circle_id": {"$ne": None}, "created_at": {"$gte": since}}
    found: dict = {}
    for coll in (db.posts, db.comments):
        async for doc in coll.find(flt, {"circle_id": 1, "author_id": 1}):
            found.setdefault(doc["circle_id"], set()).add(doc["author_id"])
    return {cid: len(ids) for cid, ids in found.items()}


async def overview(db) -> dict:
    """Everything the Communities page needs, worked out in one pass."""
    circles, staff, activity, reports, waiting, everyone, in_one = await asyncio.gather(
        _all(db.circles.find({})),
        _all(db.circle_members.find({"role": {"$in": list(STAFF)}, "status": ACTIVE_MEMBER}, {"circle_id": 1, "user_id": 1, "role": 1})),
        _week_activity(db),
        _all(db.reports.find({"circle_id": {"$ne": None}, "status": {"$in": ["open", "escalated"]}}, {"circle_id": 1, "status": 1})),
        _all(db.join_requests.find({"status": "pending", "created_at": {"$lt": _now() - timedelta(days=WAITING_DAYS)}}, {"circle_id": 1})),
        db.users.count_documents({}),
        _all(db.circle_members.find({"status": ACTIVE_MEMBER}, {"user_id": 1})),
    )
    names = {u["_id"]: u.get("name") or "Member" async for u in db.users.find({"_id": {"$in": list({s["user_id"] for s in staff})}}, {"name": 1})}
    admins: dict = {}
    moderators: dict = {}
    for s in staff:
        if s["role"] in ("owner", "admin"):
            admins.setdefault(s["circle_id"], []).append((s["role"] != "owner", names.get(s["user_id"], "Member")))
        else:
            moderators[s["circle_id"]] = moderators.get(s["circle_id"], 0) + 1
    open_reports: dict = {}
    escalated: dict = {}
    for r in reports:
        target = escalated if r["status"] == "escalated" else open_reports
        target[r["circle_id"]] = target.get(r["circle_id"], 0) + 1
    waiting_count: dict = {}
    for w in waiting:
        waiting_count[w["circle_id"]] = waiting_count.get(w["circle_id"], 0) + 1

    rows = []
    for c in circles:
        members = c.get("member_count", 0)
        active = activity.get(c["_id"], 0)
        heads = sorted(admins.get(c["_id"], []))
        state = health(c, bool(heads), members, active)
        rows.append(
            {
                "id": str(c["_id"]),
                "name": c["name"],
                "colour": c.get("colour", "blue"),
                "category": c["category"].title(),
                "visibility": c["visibility"],
                "approval": c["visibility"] == "private",
                "members": members,
                "active": active,
                "admin": heads[0][1] if heads else None,
                "admins": len(heads),
                "moderators": moderators.get(c["_id"], 0),
                "reports": open_reports.get(c["_id"], 0) + escalated.get(c["_id"], 0),
                "health": state,
                "health_label": HEALTH_LABELS[state],
                "suspended_reason": c.get("suspended_reason") if state == "suspended" else None,
                "suspended_by": c.get("suspended_by_name") if state == "suspended" else None,
                "suspended_until": _aware(c.get("suspended_until")) if state == "suspended" else None,
                "created_at": _aware(c.get("created_at")),
            }
        )
    order = {h: i for i, h in enumerate(["needs_admin", "suspended", "thriving", "steady", "quiet", "archived"])}
    rows.sort(key=lambda r: (order[r["health"]], -r["members"], r["name"].lower()))

    live = [r for r in rows if r["health"] != "archived"]
    quarter = _now() - timedelta(days=90)
    attention = []
    for r in live:
        if r["health"] == "needs_admin":
            attention.append({"kind": "needs_admin", "community": r["name"], "id": r["id"], "text": "has no admin."})
    escalating = [c["name"] for c in circles if escalated.get(c["_id"])]
    if escalating:
        total = sum(escalated.values())
        attention.append({"kind": "escalations", "count": total, "communities": escalating[:3], "text": f"{total} {'escalation' if total == 1 else 'escalations'} from {', '.join(escalating[:3])}."})
    for c in circles:
        if waiting_count.get(c["_id"]) and circle_state(c) == "open":
            n = waiting_count[c["_id"]]
            attention.append({"kind": "waiting", "community": c["name"], "id": str(c["_id"]), "text": f"{n} join {'request' if n == 1 else 'requests'} waiting over {WAITING_DAYS} days."})

    counts = {h: sum(1 for r in rows if r["health"] == h) for h in HEALTH}
    admin_ids = {s["user_id"] for s in staff if s["role"] in ("owner", "admin")}
    moderator_ids = {s["user_id"] for s in staff if s["role"] == "moderator"}
    members_in_one = len({m["user_id"] for m in in_one})
    return {
        "cards": {
            "communities": {"value": len(live), "new": sum(1 for r in live if r["created_at"] and r["created_at"] >= quarter)},
            "admins": {"value": len(admin_ids), "need_one": counts["needs_admin"]},
            "moderators": {"value": len(moderator_ids)},
            "members_in_one": {"value": round(members_in_one / everyone * 100) if everyone else 0},
        },
        "counts": {"all": len(rows), **counts},
        "communities": rows,
        "attention": attention,
        "reasons": [{"key": k, "label": v} for k, v in SUSPEND_REASONS.items()],
    }


async def _all(cursor) -> list:
    return [d async for d in cursor]


@router.get("")
async def communities(request: Request, user: access.Communities):
    return await overview(request.app.state.db)


async def _circle(db, circle_id: str) -> dict:
    circle = await db.circles.find_one({"_id": object_id(circle_id, "community")})
    if not circle:
        raise HTTPException(status_code=404, detail="We couldn't find that community.")
    return circle


async def _tell_admins(db, circle: dict, **data) -> None:
    async for m in db.circle_members.find({"circle_id": circle["_id"], "role": {"$in": ["owner", "admin"]}, "status": ACTIVE_MEMBER}):
        await notify(db, m["user_id"], "community_status", None, circle_id=circle["_id"], **data)


class SuspendInput(BaseModel):
    reason: Literal["scams", "harassment", "unsafe", "purpose", "inactive", "admin_request", "other"]
    note: str | None = Field(default=None, max_length=500)
    days: Literal[7, 30] | None = None  # None: until a super admin restores it.

    @field_validator("note")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


@router.post("/{circle_id}/suspend")
async def suspend(circle_id: str, data: SuspendInput, request: Request, user: access.Communities):
    db = request.app.state.db
    circle = await _circle(db, circle_id)
    if circle_state(circle) == "archived":
        raise HTTPException(status_code=422, detail="This community is archived. Bring it back before suspending it.")
    if data.reason == "other" and not data.note:
        raise HTTPException(status_code=422, detail="Add a note to the admin explaining why.")
    now = _now()
    until = now + timedelta(days=data.days) if data.days else None
    reason = SUSPEND_REASONS[data.reason]
    await db.circles.update_one(
        {"_id": circle["_id"]},
        {"$set": {"suspended_at": now, "suspended_until": until, "suspended_reason": reason, "suspended_note": data.note, "suspended_by": user["_id"], "suspended_by_name": user.get("name")}},
    )
    await audit.record(db, user, user["admin_role"], "Suspended community", target_type="community", target_id=circle["_id"], target_label=circle["name"], community_id=circle["_id"], community_name=circle["name"], reason=reason)
    await _tell_admins(db, circle, action="suspended", reason=reason, note=data.note, days=data.days)
    return {"state": "suspended"}


class ReasonInput(BaseModel):
    reason: str | None = Field(default=None, max_length=300)


@router.post("/{circle_id}/restore")
async def restore(circle_id: str, request: Request, user: access.Communities, data: ReasonInput | None = None):
    db = request.app.state.db
    circle = await _circle(db, circle_id)
    if circle_state(circle) != "suspended":
        raise HTTPException(status_code=422, detail="This community isn't suspended.")
    await db.circles.update_one({"_id": circle["_id"]}, {"$set": {"suspended_at": None, "suspended_until": None, "suspended_reason": None, "suspended_note": None}})
    await audit.record(db, user, user["admin_role"], "Restored community", target_type="community", target_id=circle["_id"], target_label=circle["name"], community_id=circle["_id"], community_name=circle["name"], reason=(data.reason if data else None))
    await _tell_admins(db, circle, action="restored")
    return {"state": "open"}


@router.post("/{circle_id}/archive")
async def archive(circle_id: str, data: ReasonInput, request: Request, user: access.Communities):
    db = request.app.state.db
    circle = await _circle(db, circle_id)
    reason = (data.reason or "").strip()
    if not reason:
        raise HTTPException(status_code=422, detail="Say why you're archiving it. The admin sees this and it's recorded in the audit log.")
    if circle_state(circle) == "archived":
        return {"state": "archived"}
    await db.circles.update_one({"_id": circle["_id"]}, {"$set": {"archived_at": _now(), "archived_reason": reason, "archived_by": user["_id"]}})
    await audit.record(db, user, user["admin_role"], "Archived community", target_type="community", target_id=circle["_id"], target_label=circle["name"], community_id=circle["_id"], community_name=circle["name"], reason=reason)
    await _tell_admins(db, circle, action="archived", reason=reason)
    return {"state": "archived"}


@router.post("/{circle_id}/unarchive")
async def unarchive(circle_id: str, request: Request, user: access.Communities):
    db = request.app.state.db
    circle = await _circle(db, circle_id)
    if not circle.get("archived_at"):
        raise HTTPException(status_code=422, detail="This community isn't archived.")
    await db.circles.update_one({"_id": circle["_id"]}, {"$set": {"archived_at": None, "archived_reason": None}})
    await audit.record(db, user, user["admin_role"], "Brought back community", target_type="community", target_id=circle["_id"], target_label=circle["name"], community_id=circle["_id"], community_name=circle["name"])
    await _tell_admins(db, circle, action="unarchived")
    return {"state": circle_state({**circle, "archived_at": None})}
