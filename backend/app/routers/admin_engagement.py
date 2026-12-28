"""Engagement and follow-up in the admin tools (AdminEngagement.html).

Groups of members who may need a nudge, a welcome back or a thank you, and
who's in each. "What we know" is built from dates, counts and settings
only. Journey titles are shown only when the member made the journey public.
"""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request

from app.services import admin_access as access
from app.services import audiences
from app.services import rules as platform
from app.services.admin_stats import refresh_states

router = APIRouter(prefix="/api/admin/engagement", tags=["Admin"])

PAGE = 50
EVENT_LABELS = {
    "milestone_completed": "Last finished a milestone",
    "goal_completed": "Last finished a goal",
    "journey_completed": "Finished a journey",
    "journey_started": "Last started a journey",
    "goal_created": "Last set a goal",
}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def _all(cursor) -> list:
    return [doc async for doc in cursor]


async def _facts(db, users: list[dict], reachable: dict) -> dict:
    """{user_id: (main journey label, what we know, tone)} for a page of members."""
    ids = [u["_id"] for u in users]
    journeys, goals, habits, events = await asyncio.gather(
        _all(db.journeys.find({"owner_id": {"$in": ids}}, {"owner_id": 1, "title": 1, "visibility": 1, "status": 1, "created_at": 1})),
        _all(db.goals.find({"owner_id": {"$in": ids}}, {"owner_id": 1, "journey_id": 1})),
        _all(db.habits.find({"owner_id": {"$in": ids}, "archived": False}, {"owner_id": 1})),
        _all(db.activity_events.find({"owner_id": {"$in": ids}}, {"owner_id": 1, "type": 1, "created_at": 1}).sort("created_at", -1).limit(1000)),
    )
    floor = datetime.min.replace(tzinfo=timezone.utc)
    main: dict = {}
    for j in sorted(journeys, key=lambda j: _aware(j.get("created_at")) or floor, reverse=True):
        if j.get("status", "active") in ("active", "not_started"):
            main.setdefault(j["owner_id"], j)
    with_goals = {g["journey_id"] for g in goals}
    has_habits = {h["owner_id"] for h in habits}
    last_event: dict = {}
    for e in events:
        if e.get("type") in EVENT_LABELS:
            last_event.setdefault(e["owner_id"], e["type"])
    any_journey = {j["owner_id"] for j in journeys}

    out = {}
    for u in users:
        uid, r = u["_id"], reachable[u["_id"]]
        j = main.get(uid)
        journey = (j["title"] if j.get("visibility") == "public" else "Private journey") if j else None
        if r["opted_out"]:
            fact, tone = "Opted out of follow-ups", "danger"
        elif not u.get("onboarded_at"):
            fact, tone = "Didn't finish setting up", None
        elif uid not in any_journey:
            fact, tone = "No journey yet", None
        elif j and j["_id"] not in with_goals:
            fact, tone = "Journey created, no goals yet", None
        elif uid not in has_habits:
            fact, tone = "No habits yet", None
        elif r["email_off"]:
            fact, tone = "Email off: in-app only", None
        elif uid in last_event:
            fact, tone = EVENT_LABELS[last_event[uid]], None
        else:
            fact, tone = "Has a journey, goals and habits", None
        if r["recent"] and not r["opted_out"]:
            fact = f"{fact} · messaged in the last 3 days"
        out[uid] = (journey, fact, tone)
    return out


@router.get("/count")
async def attention_count(request: Request, user: access.Engagement):
    """For the badge on the menu: members who have gone quiet."""
    return {"gone_quiet": await request.app.state.db.users.count_documents({"engagement_state": "needs_engagement", "deleted": {"$ne": True}})}


@router.get("")
async def engagement(
    request: Request,
    user: access.Engagement,
    group: str = "gone_quiet",
    sort: Literal["quiet", "name"] = "quiet",
    offset: int = 0,
):
    if group not in audiences.FOLLOW_UPS:
        raise HTTPException(status_code=404, detail="We couldn't find that group.")
    db = request.app.state.db
    now = _now()
    await refresh_states(db, limit=300, now=now)
    counts, people, last_campaign, scheduled = await asyncio.gather(
        audiences.counts(db, now),
        audiences.members(db, group, None, now),
        _all(db.campaigns.find({"kind": "campaign", "status": "done"}).sort("finished_at", -1).limit(1)),
        _all(db.campaigns.find({"status": {"$in": ["scheduled", "sending"]}}).sort("created_at", 1).limit(5)),
    )
    if sort == "name":
        people.sort(key=lambda u: (u.get("name") or "").lower())
    else:
        floor = datetime.min.replace(tzinfo=timezone.utc)
        people.sort(key=lambda u: _aware(u.get("last_active_at")) or _aware(u.get("created_at")) or floor)
    reachable = await audiences.reach(db, people, now)
    page = people[max(offset, 0): max(offset, 0) + PAGE]
    facts = await _facts(db, page, reachable)

    rows = []
    for u in page:
        last = _aware(u.get("last_active_at")) or _aware(u.get("created_at"))
        journey, fact, tone = facts[u["_id"]]
        rows.append(
            {
                "id": str(u["_id"]),
                "name": u.get("name") or "Member",
                "username": u.get("username"),
                "avatar_url": u.get("avatar_url"),
                "last_active": last,
                "quiet_days": (now - last).days if last else None,
                "journey": journey,
                "fact": fact,
                "fact_tone": tone,
                "opted_out": reachable[u["_id"]]["opted_out"],
            }
        )

    inactive_recent = 0
    if group == "inactive":
        inactive_recent = sum(1 for u in people if (last := _aware(u.get("last_active_at"))) and (now - last).days <= 30)

    follow_up = None
    if last_campaign:
        c = last_campaign[0]
        sent, back = await asyncio.gather(
            db.campaign_deliveries.count_documents({"campaign_id": c["_id"], "status": "sent"}),
            db.campaign_deliveries.count_documents({"campaign_id": c["_id"], "status": "sent", "came_back_at": {"$ne": None}}),
        )
        follow_up = {
            "id": str(c["_id"]),
            "name": c.get("name"),
            "audience": c.get("audience", {}).get("label"),
            "sent": sent,
            "at": _aware(c.get("started_at") or c.get("finished_at")),
            "came_back": round(back / sent * 100) if sent else None,
        }

    described = audiences.described((await platform.load(db))["rules"])
    return {
        "cards": [
            {"key": k, "count": counts[k], **{f: v for f, v in info.items() if f in ("label", "hint", "tone")}}
            for k, info in described.items()
        ],
        "inactive_recent": inactive_recent,
        "group": {"key": group, **described[group]},
        "summary": audiences.summary(people, reachable),
        "rows": rows,
        "offset": offset,
        "total": len(people),
        "last_follow_up": follow_up,
        "scheduled": [
            {
                "id": str(c["_id"]),
                "name": c.get("name"),
                "status": c["status"],
                "send_mode": c.get("send_mode"),
                "send_date": c.get("send_date"),
                "send_time": c.get("send_time"),
            }
            for c in scheduled
        ],
    }
