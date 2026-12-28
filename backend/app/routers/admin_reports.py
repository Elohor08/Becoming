"""Reports and escalations (AdminEscalations.html).

The Becoming team's queue holds two kinds of case:
- reports a circle's moderators passed up ("escalated"), with their note;
- reports about things outside any circle (profiles, public posts, replies,
  messages, whole circles), which only the team can review.

A case is everything reported about one post, reply, member, conversation or
circle. Decisions: suspend the account platform-wide, warn, send the case
back to the community's moderators, or no action needed. Each needs a
reason, which the member is told (for a warning or suspension) and which is
recorded in the audit log. Reporters are never named.
"""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.routers.reports import REASONS
from app.services import admin_access as access
from app.services import audit
from app.services.notify import notify, snippet
from app.services.owned import object_id
from app.services.suspension import suspended, suspension_out

router = APIRouter(prefix="/api/admin", tags=["Admin"])

TEAM_REASONS = {
    "scam": "Scam or fraud",
    "harassment": "Harassment or bullying",
    "hate": "Hate or discrimination",
    "risk": "Content that puts someone at risk",
    "spam": "Spam or a fake account",
    "repeated": "Repeated breaks of the community guidelines",
    "no_breach": "Doesn't break the guidelines",
    "community": "Best handled by the community's moderators",
    "other": "Something else (see the note)",
}
HIGH = {"harassment", "hate", "self_harm"}
TYPE_LABELS = {"post": "post", "comment": "reply", "member": "member", "circle": "community", "conversation": "messages"}
CASE_LIMIT = 100


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _queue(status: str) -> dict:
    if status == "open":
        return {"$or": [{"status": "escalated"}, {"status": "open", "circle_id": None}]}
    return {"team_decided_at": {"$ne": None}}


def _priority(reports: list) -> str:
    reasons = {r["reason"] for r in reports}
    reporters = {r.get("reporter_id") for r in reports}
    # A community passing a case up means its own moderators judged it serious.
    escalated = any(r["status"] == "escalated" for r in reports)
    return "high" if reasons & HIGH or len(reporters) >= 3 or escalated else "medium"


async def _content(db, target_type: str, target_id, reports: list) -> dict | None:
    """The reported thing itself, so the team can judge it. Messages are only
    the ones the reporter chose to share."""
    if target_type in ("post", "comment"):
        coll = db.posts if target_type == "post" else db.comments
        doc = await coll.find_one({"_id": target_id})
        if not doc:
            return {"text": None, "gone": True}
        where = None
        if doc.get("circle_id"):
            circle = await db.circles.find_one({"_id": doc["circle_id"]}, {"name": 1})
            where = (circle or {}).get("name")
        return {"text": snippet(doc.get("body")) if doc.get("body") else None, "removed": bool(doc.get("deleted") or doc.get("removed")), "where": where, "public": not doc.get("circle_id")}
    if target_type == "conversation":
        picked = [m for r in reports for m in r.get("messages", [])]
        return {"messages": [{"text": snippet(m.get("body")) if m.get("body") else "A photo", "sent_at": _aware(m.get("sent_at"))} for m in picked[:5]]}
    if target_type == "circle":
        circle = await db.circles.find_one({"_id": target_id}, {"name": 1, "purpose": 1})
        return {"text": snippet((circle or {}).get("purpose")), "where": (circle or {}).get("name")}
    return None


async def _all(cursor) -> list:
    return [doc async for doc in cursor]


async def _person(db, user_id) -> dict | None:
    """What the team needs to know about the member involved: dates and
    counts only."""
    if not user_id:
        return None
    u, reports, circle_warnings = await asyncio.gather(
        db.users.find_one({"_id": user_id}),
        _all(db.reports.find({"target_user_id": user_id}, {"circle_id": 1})),
        db.moderation_actions.count_documents({"target_user_id": user_id, "action": "warn"}),
    )
    if not u:
        return None
    circles = {r["circle_id"] for r in reports if r.get("circle_id")}
    created = _aware(u.get("created_at"))
    return {
        "id": str(u["_id"]),
        "name": u.get("name") or "Member",
        "username": u.get("username"),
        "joined_days": (_now() - created).days if created else None,
        "reports": len(reports),
        "communities": len(circles),
        "warnings": circle_warnings + u.get("team_warnings", 0),
        "suspended": suspension_out(u),
        "admin": bool(u.get("admin_role")),
    }


async def _cases(db, status: str) -> list:
    reports = [r async for r in db.reports.find(_queue(status)).sort("created_at", -1).limit(1000)]
    groups: dict = {}
    for r in reports:
        groups.setdefault((r["target_type"], r["target_id"]), []).append(r)
    circle_ids = list({r["circle_id"] for r in reports if r.get("circle_id")})
    staff_ids = list({r["escalated_by"] for r in reports if r.get("escalated_by")})
    circle_docs, staff_docs = await asyncio.gather(
        _all(db.circles.find({"_id": {"$in": circle_ids}}, {"name": 1})),
        _all(db.users.find({"_id": {"$in": staff_ids}}, {"name": 1})),
    )
    circles = {c["_id"]: c["name"] for c in circle_docs}
    staff = {u["_id"]: u.get("name") for u in staff_docs}

    out = []
    for (target_type, target_id), group in groups.items():
        group.sort(key=lambda r: r["created_at"])
        escalation = next((r for r in group if r.get("escalated_by")), None)
        counts: dict = {}
        for r in group:
            counts[r["reason"]] = counts.get(r["reason"], 0) + 1
        top = max(counts.items(), key=lambda kv: kv[1])[0]
        details = [r["details"] for r in group if r.get("details")]
        when = _aware(escalation["escalated_at"]) if escalation else _aware(group[-1]["created_at"])
        decided = next((r for r in group if r.get("team_decided_at")), None)
        out.append(
            {
                "id": f"{target_type}:{target_id}",
                "target_type": target_type,
                "type_label": TYPE_LABELS.get(target_type, target_type),
                "target_id": str(target_id),
                "priority": _priority(group),
                "community": {"id": str(group[0]["circle_id"]), "name": circles.get(group[0]["circle_id"], "A former circle")} if group[0].get("circle_id") else None,
                "at": when,
                "title": details[0] if details else REASONS.get(top, top),
                "reason_label": REASONS.get(top, top),
                "reasons": [{"label": REASONS.get(k, k), "count": v} for k, v in sorted(counts.items(), key=lambda kv: -kv[1])],
                "count": len(group),
                "details": details[:3],
                "escalated_by": {"name": staff.get(escalation["escalated_by"], "A former moderator"), "role": "community admin" if escalation.get("escalated_role") in ("owner", "admin") else "moderator"} if escalation else None,
                "note": escalation.get("escalation_note") if escalation else None,
                "target_user_id": group[0].get("target_user_id"),
                "decision": decided.get("team_decision") if decided else None,
                "decision_reason": decided.get("team_reason") if decided else None,
                "decided_at": _aware(decided["team_decided_at"]) if decided else None,
            }
        )
    if status == "open":
        out.sort(key=lambda c: (c["priority"] != "high", c["escalated_by"] is None, -(c["at"].timestamp() if c["at"] else 0)))
    else:
        out.sort(key=lambda c: -(c["decided_at"].timestamp() if c["decided_at"] else 0))
    return out[:CASE_LIMIT]


@router.get("/reports")
async def reports_queue(request: Request, user: access.Reports, status: Literal["open", "closed"] = "open"):
    db = request.app.state.db
    cases = await _cases(db, status)

    async def fill(case: dict) -> None:
        uid = case.pop("target_user_id")
        tid = object_id(case["target_id"], "report")
        if case["target_type"] == "conversation":
            raw = [r async for r in db.reports.find({"target_type": "conversation", "target_id": tid})]
            content = _content(db, "conversation", None, raw)
        elif case["target_type"] == "member":
            content = asyncio.sleep(0, None)
        else:
            content = _content(db, case["target_type"], tid, [])
        case["person"], case["content"] = await asyncio.gather(_person(db, uid), content)

    async def same(value):
        return value

    since = _now() - timedelta(days=30)
    _, open_cases, decided_by_circles, escalated_recent, resolved, suspended_count = await asyncio.gather(
        asyncio.gather(*(fill(c) for c in cases)),
        same(cases) if status == "open" else _cases(db, "open"),
        db.reports.count_documents({"circle_id": {"$ne": None}, "decided_at": {"$gte": since}, "escalated_at": None}),
        db.reports.count_documents({"circle_id": {"$ne": None}, "escalated_at": {"$gte": since}}),
        _all(db.reports.find({"team_decided_at": {"$gte": since}}, {"team_decided_at": 1, "created_at": 1, "escalated_at": 1})),
        db.audit_log.count_documents({"action": "Suspended account (platform)", "at": {"$gte": since}}),
    )
    handled = decided_by_circles + escalated_recent
    hours = [(_aware(r["team_decided_at"]) - _aware(r.get("escalated_at") or r["created_at"])).total_seconds() / 3600 for r in resolved]
    return {
        "cards": {
            "open": {"value": len(open_cases), "high": sum(1 for c in open_cases if c["priority"] == "high")},
            "handled": {"value": round(decided_by_circles / handled * 100) if handled else None},
            "resolve_hours": {"value": round(sum(hours) / len(hours), 1) if hours else None},
            "suspended": {"value": suspended_count},
        },
        "cases": cases,
        "reasons": [{"key": k, "label": v} for k, v in TEAM_REASONS.items()],
    }


class DecisionInput(BaseModel):
    target_type: Literal["post", "comment", "member", "circle", "conversation"]
    target_id: str
    decision: Literal["suspend", "warn", "send_back", "no_action"]
    reason: Literal["scam", "harassment", "hate", "risk", "spam", "repeated", "no_breach", "community", "other"]
    note: str | None = Field(default=None, max_length=500)
    days: Literal[7, 30] | None = None  # For a suspension; None: until lifted.

    @field_validator("note")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


@router.post("/reports/decide")
async def decide(data: DecisionInput, request: Request, user: access.Reports):
    db = request.app.state.db
    target_id = object_id(data.target_id, "report")
    flt = {"target_type": data.target_type, "target_id": target_id, **_queue("open")}
    group = [r async for r in db.reports.find(flt)]
    if not group:
        raise HTTPException(status_code=404, detail="This case has already been handled.")
    if data.reason == "other" and not data.note:
        raise HTTPException(status_code=422, detail="Add a note explaining the reason.")
    reason = TEAM_REASONS[data.reason]
    now = _now()
    person_id = group[0].get("target_user_id")
    person = await db.users.find_one({"_id": person_id}) if person_id else None
    circle = await db.circles.find_one({"_id": group[0]["circle_id"]}) if group[0].get("circle_id") else None
    label = (person or {}).get("name") or "A member"
    where = {"community_id": circle["_id"], "community_name": circle["name"]} if circle else {}

    if data.decision in ("suspend", "warn") and not person:
        raise HTTPException(status_code=422, detail="There's no member account to act on for this case.")
    if data.decision == "suspend":
        if person["_id"] == user["_id"]:
            raise HTTPException(status_code=422, detail="You can't suspend your own account.")
        if person.get("admin_role"):
            raise HTTPException(status_code=422, detail="Revoke this person's admin role before suspending their account.")
        until = now + timedelta(days=data.days) if data.days else None
        await db.users.update_one(
            {"_id": person["_id"]},
            {"$set": {"suspended_at": now, "suspended_until": until, "suspended_reason": reason, "suspended_by": user["_id"]}},
        )
        await audit.record(db, user, user["admin_role"], "Suspended account (platform)", target_type="member", target_id=person["_id"], target_label=label, reason=reason, **where)
    elif data.decision == "warn":
        await db.users.update_one({"_id": person["_id"]}, {"$set": {"team_warned_at": now}, "$inc": {"team_warnings": 1}})
        await notify(db, person["_id"], "team_warning", None, reason=reason, note=data.note)
        await audit.record(db, user, user["admin_role"], "Warned member (platform)", target_type="member", target_id=person["_id"], target_label=label, reason=reason, **where)
    elif data.decision == "send_back":
        if not circle or not any(r["status"] == "escalated" for r in group):
            raise HTTPException(status_code=422, detail="Only cases passed up by a community can be sent back.")
        await db.reports.update_many(
            {"_id": {"$in": [r["_id"] for r in group]}},
            {"$set": {"status": "open", "returned_at": now, "returned_note": data.note or reason, "escalated_by": None, "escalated_at": None}},
        )
        escalated_by = next((r.get("escalated_by") for r in group if r.get("escalated_by")), None)
        await db.moderation_actions.insert_one({"circle_id": circle["_id"], "moderator_id": user["_id"], "target_user_id": person_id, "action": "returned", "reason": reason, "note": data.note, "created_at": now})
        if escalated_by:
            await notify(db, escalated_by, "report_returned", None, circle_id=circle["_id"], reason=reason, note=data.note)
        await audit.record(db, user, user["admin_role"], "Sent back to community", target_type=TYPE_LABELS.get(data.target_type), target_id=target_id, target_label=f"{label} in {circle['name']}", reason=reason, **where)
        return {"status": "sent_back"}
    else:
        await audit.record(db, user, user["admin_role"], "Closed report, no action", target_type=TYPE_LABELS.get(data.target_type), target_id=target_id, target_label=label, reason=reason, **where)

    await db.reports.update_many(
        {"_id": {"$in": [r["_id"] for r in group]}},
        {"$set": {"status": "dismissed" if data.decision == "no_action" else "resolved", "team_decision": data.decision, "team_reason": reason, "team_note": data.note, "team_decided_at": now, "decided_by": user["_id"], "decided_at": now}},
    )
    return {"status": data.decision}


@router.post("/members/{member_id}/unsuspend")
async def unsuspend(member_id: str, request: Request, user: access.Reports):
    db = request.app.state.db
    person = await db.users.find_one({"_id": object_id(member_id, "member")})
    if not person:
        raise HTTPException(status_code=404, detail="We couldn't find that member.")
    if not suspended(person):
        raise HTTPException(status_code=422, detail="This account isn't suspended.")
    await db.users.update_one({"_id": person["_id"]}, {"$set": {"suspended_at": None, "suspended_until": None, "suspended_reason": None}})
    await audit.record(db, user, user["admin_role"], "Lifted account suspension", target_type="member", target_id=person["_id"], target_label=person.get("name"))
    return {"suspended": None}
