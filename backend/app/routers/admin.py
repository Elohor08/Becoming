"""The admin tools (screens/12-super-admin): Overview, Members, Member
activity and the Audit log. Step 22.

Every endpoint here needs an admin role AND the emailed code (see
services/admin_access.py). Admins see activity metadata only: journals,
private vision boards, private journeys and conversations are never read.
"""

import asyncio
import csv
import html
import io
import re
from datetime import datetime, timedelta, timezone
from typing import Literal

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.routers.onboarding import TOTAL_STEPS
from app.services import admin_access as access
from app.services import audit
from app.services import member_stages as stages
from app.services.progress import stops_for
from app.services.age import is_minor
from app.services.admin_stats import (
    STATE_LABELS,
    STATES,
    active_days,
    change,
    distinct,
    live_challenges,
    mask_email,
    refresh_states,
    state_counts,
    utc,
)
from app.services.days import iso
from app.services.email import send_email
from app.services.prefs import load as load_prefs
from app.services.suspension import suspension_out

router = APIRouter(prefix="/api/admin", tags=["Admin"])

PAGE = 25
EXPORT_MAX = 5000


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _choice(value: int | None, allowed: tuple, optional: bool = False) -> int | None:
    if value is None and optional:
        return None
    if value not in allowed:
        raise HTTPException(status_code=422, detail=f"Choose one of {', '.join(map(str, allowed))} days.")
    return value


# ---------- access ----------


@router.get("/me")
async def admin_me(request: Request, user: CurrentUser):
    """Whether this member may use the admin tools (shows the Admin link)."""
    user = await access.ensure_first_admin(request.app.state.db, user)
    role = user.get("admin_role")
    if role not in access.ROLES:
        return {"admin": False}
    return {
        "admin": True,
        "role": role,
        "role_label": audit.ROLE_LABELS[role],
        "permissions": sorted(access.PERMISSIONS[role]),
        "email_hint": mask_email(user.get("email")),
    }


@router.post("/code")
async def send_code(request: Request, user: CurrentUser):
    """Emails a 6-digit code. One a minute."""
    db = request.app.state.db
    user = await access.ensure_first_admin(db, user)
    if user.get("admin_role") not in access.ROLES:
        raise HTTPException(status_code=403, detail=access.NOT_ADMIN)
    code = await access.new_code(db, user)
    if code is None:
        raise HTTPException(status_code=429, detail="We sent a code less than a minute ago. Check your email, or try again shortly.")
    first = html.escape((user.get("name") or "there").split(" ")[0])
    text = (
        f"Hi {first},\n\nYour code for the Becoming admin tools is {code}. It works for {access.CODE_MINUTES} minutes.\n\n"
        "If you didn't try to open the admin tools, change your password now."
    )
    page = (
        '<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#14213D">'
        '<p style="font-size:20px;font-weight:800">becoming</p>'
        f"<p>Hi {first},</p><p>Your code for the Becoming admin tools is:</p>"
        f'<p style="font-size:32px;font-weight:800;letter-spacing:6px">{code}</p>'
        f"<p>It works for {access.CODE_MINUTES} minutes. If you didn't try to open the admin tools, change your password now.</p></div>"
    )
    sent = await send_email(user["email"], f"Your Becoming admin code: {code}", text, page)
    if not sent:
        raise HTTPException(status_code=503, detail="We couldn't send the email just now. Please try again in a minute.")
    return {"sent": True, "to": mask_email(user.get("email")), "minutes": access.CODE_MINUTES}


class CodeInput(BaseModel):
    code: str = Field(min_length=6, max_length=6, pattern=r"^\d{6}$")


@router.post("/verify")
async def verify_code(data: CodeInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    user = await access.ensure_first_admin(db, user)
    if user.get("admin_role") not in access.ROLES:
        raise HTTPException(status_code=403, detail=access.NOT_ADMIN)
    if not await access.check_code(db, user, data.code):
        raise HTTPException(status_code=400, detail="That code didn't work. Check the latest email, or ask for a new code.")
    token, expires = access.make_pass(user)
    return {"pass": token, "expires_at": expires}


# ---------- overview ----------


async def _username(db, user_id) -> str | None:
    if not user_id:
        return None
    found = await db.users.find_one({"_id": user_id}, {"username": 1})
    return (found or {}).get("username")


@router.get("/overview")
async def overview(request: Request, user: access.Overview, days: int = 30):
    db = request.app.state.db
    days = _choice(days, (7, 30, 90))
    await refresh_states(db)
    now = _now()
    today = now.date()
    start = today - timedelta(days=days - 1)
    before_start = start - timedelta(days=days)
    # Monthly active always needs the last 30 days, even on the 7-day view.
    activity = await active_days(db, min(before_start, today - timedelta(days=29)), today)

    series = []
    signups: dict[str, int] = {}
    invited = 0
    async for u in db.users.find({"created_at": {"$gte": datetime.combine(start, datetime.min.time(), tzinfo=timezone.utc)}}, {"created_at": 1, "invited_by": 1}):
        key = iso(utc(u["created_at"]).date())
        signups[key] = signups.get(key, 0) + 1
        invited += 1 if u.get("invited_by") else 0
    for n in range(days):
        day = start + timedelta(days=n)
        earlier = day - timedelta(days=days)
        series.append(
            {
                "date": iso(day),
                "active": len(activity.get(iso(day), set())),
                "before": len(activity.get(iso(earlier), set())),
                "signups": signups.get(iso(day), 0),
            }
        )

    since = now - timedelta(days=days)
    span = {"$gte": iso(start), "$lte": iso(today)}
    circle_query = {"created_at": {"$gte": since}, "circle_id": {"$ne": None}}

    async def cohort_ids() -> list:
        # 30-day retention: of people who joined 30–60 days ago, how many were
        # active in the last 30 days.
        query = {"created_at": {"$gte": now - timedelta(days=60), "$lt": now - timedelta(days=30)}}
        return [u["_id"] async for u in db.users.find(query, {"_id": 1})]

    async def poster_ids() -> set:
        return {p["author_id"] async for p in db.posts.find(circle_query, {"author_id": 1})}

    (
        total, onboarded, cohort, states, came_back, posters, circle_posts, (live, challengers),
        journeys, journeys_recent, goals, goals_recent, checkins,
    ) = await asyncio.gather(
        db.users.count_documents({}),
        db.users.count_documents({"onboarded_at": {"$ne": None}}),
        cohort_ids(),
        state_counts(db),
        db.users.count_documents({"came_back_at": {"$gte": since}}),
        poster_ids(),
        db.posts.count_documents(circle_query),
        live_challenges(db, today),
        db.journeys.count_documents({}),
        db.journeys.count_documents({"created_at": {"$gte": since}}),
        db.goals.count_documents({}),
        db.goals.count_documents({"created_at": {"$gte": since}}),
        db.habit_logs.count_documents({"date": span}),
    )
    joined = sum(signups.values())
    daily_now = sum(s["active"] for s in series) / days
    daily_before = sum(s["before"] for s in series) / days
    weekly = distinct(activity, today - timedelta(days=6), today)
    weekly_before = distinct(activity, today - timedelta(days=13), today - timedelta(days=7))
    monthly = distinct(activity, today - timedelta(days=29), today)
    retained = len(set(cohort) & monthly) if cohort else 0

    return {
        "days": days,
        "start": iso(start),
        "end": iso(today),
        "cards": {
            "registered": {"value": total, "new": joined, "invited": invited},
            "daily_active": {"value": round(daily_now), "change": change(daily_now, daily_before)},
            "weekly_active": {"value": len(weekly), "change": change(len(weekly), len(weekly_before))},
            "monthly_active": {"value": len(monthly), "share": round(len(monthly) / total * 100) if total else 0},
            "onboarding": {"value": round(onboarded / total * 100) if total else 0},
            "retention": {"value": round(retained / len(cohort) * 100) if cohort else None, "cohort": len(cohort)},
            "inactive": {"value": states["inactive"]},
            "came_back": {"value": came_back},
        },
        "series": series,
        "activity": [
            {"label": "Journeys created", "total": journeys, "recent": journeys_recent},
            {"label": "Goals created", "total": goals, "recent": goals_recent},
            {"label": f"Habit check-ins ({days} days)", "total": checkins, "recent": None},
            {
                "label": "Growth Circle posts and check-ins",
                "total": circle_posts,
                "recent": None,
                "note": f"{round(len(posters) / len(monthly) * 100) if monthly else 0}% of monthly active",
            },
            {
                "label": "Challenge participants",
                "total": challengers,
                "recent": None,
                "note": f"{len(live)} live {'challenge' if len(live) == 1 else 'challenges'}",
            },
        ],
        "states": [{"key": s, "label": STATE_LABELS[s], "count": states[s]} for s in STATES],
        "state_total": sum(states.values()),
        "attention": states["needs_engagement"],
        # How many members reached each step, all time (Step 51).
        "funnel": await stages.funnel(db, now),
    }


# ---------- members ----------


def _member_query(state, q, joined, active, onboarding, circle_ids) -> dict:
    now = _now()
    query: dict = {}
    if state:
        query["engagement_state"] = state
    if q:
        pattern = {"$regex": re.escape(q.strip()[:80]), "$options": "i"}
        query["$or"] = [{"name": pattern}, {"username": pattern}, {"email": pattern}]
    if joined:
        query["created_at"] = {"$gte": now - timedelta(days=joined)}
    if active == "week":
        query["last_active_at"] = {"$gte": now - timedelta(days=7)}
    elif active == "month":
        query["last_active_at"] = {"$gte": now - timedelta(days=30)}
    elif active == "over_month":
        query.setdefault("$and", []).append({"$or": [{"last_active_at": {"$lt": now - timedelta(days=30)}}, {"last_active_at": None}]})
    if onboarding == "done":
        query["onboarded_at"] = {"$ne": None}
    elif onboarding == "not_done":
        query["onboarded_at"] = None
    if circle_ids is not None:
        key = "_id"
        query[key] = {"$in" if circle_ids[0] else "$nin": circle_ids[1]}
    return query


SORTS = {"last_active": [("last_active_at", -1)], "joined": [("created_at", -1)], "name": [("name", 1)]}


async def _members_filter(db, state, q, joined, active, onboarding, circle):
    circle_ids = None
    if circle in ("in", "none"):
        # The database runs in strict mode, which has no "distinct".
        ids = list({m["user_id"] async for m in db.circle_members.find({"status": {"$in": ["active", "muted"]}}, {"user_id": 1})})
        circle_ids = (circle == "in", ids)
    return _member_query(state, q, joined, active, onboarding, circle_ids)


async def _row(db, u: dict, since: str) -> dict:
    uid = u["_id"]
    journeys, goals, checkins, circles, steps = await asyncio.gather(
        db.journeys.count_documents({"owner_id": uid}),
        db.goals.count_documents({"owner_id": uid}),
        db.habit_logs.count_documents({"owner_id": uid, "date": {"$gte": since}}),
        db.circle_members.count_documents({"user_id": uid, "status": {"$in": ["active", "muted"]}}),
        stages.reached(db, u, _now()),
    )
    return {
        "id": str(uid),
        "name": u.get("name") or "Member",
        "username": u.get("username"),
        "photo_id": str(u["photo_id"]) if u.get("photo_id") else None,
        "joined": utc(u.get("created_at")),
        "last_active": utc(u.get("last_active_at")),
        "onboarding": "done" if u.get("onboarded_at") else f"Step {min(u.get('onboarding_step', 1), TOTAL_STEPS)} of {TOTAL_STEPS}",
        "journeys": journeys,
        "goals": goals,
        "checkins": checkins,
        "circles": circles,
        "state": u.get("engagement_state"),
        # Where they got to (Step 51).
        "stage": stages.stage_of(steps),
    }


MemberState = Literal["new", "onboarding_incomplete", "active", "consistent", "needs_engagement", "inactive", "returning"]


@router.get("/members")
async def members(
    request: Request,
    user: access.Members,
    state: MemberState | None = None,
    q: str | None = Query(default=None, max_length=80),
    joined: int | None = None,
    active: Literal["week", "month", "over_month"] | None = None,
    onboarding: Literal["done", "not_done"] | None = None,
    circle: Literal["in", "none"] | None = None,
    sort: Literal["last_active", "joined", "name"] = "last_active",
    page: int = Query(default=1, ge=1, le=10_000),
):
    db = request.app.state.db
    await refresh_states(db)
    query = await _members_filter(db, state, q, _choice(joined, (7, 30, 90), optional=True), active, onboarding, circle)
    since = iso((_now() - timedelta(days=29)).date())
    found = [u async for u in db.users.find(query).sort(SORTS[sort]).skip((page - 1) * PAGE).limit(PAGE)]
    total, counts, everyone, *rows = await asyncio.gather(
        db.users.count_documents(query),
        state_counts(db),
        db.users.count_documents({}),
        *(_row(db, u, since) for u in found),
    )
    return {
        "members": rows,
        "total": total,
        "page": page,
        "pages": max(1, -(-total // PAGE)),
        "per_page": PAGE,
        "states": [{"key": s, "label": STATE_LABELS[s], "count": counts[s]} for s in STATES],
        "all": everyone,
    }


@router.get("/members.csv")
async def members_csv(
    request: Request,
    user: access.Members,
    state: MemberState | None = None,
    q: str | None = Query(default=None, max_length=80),
    joined: int | None = None,
    active: Literal["week", "month", "over_month"] | None = None,
    onboarding: Literal["done", "not_done"] | None = None,
    circle: Literal["in", "none"] | None = None,
    sort: Literal["last_active", "joined", "name"] = "last_active",
):
    """Activity counts only; no email addresses. Recorded in the audit log."""
    db = request.app.state.db
    if not access.can(user, "export"):
        raise HTTPException(status_code=403, detail=access.NOT_ADMIN)
    query = await _members_filter(db, state, q, _choice(joined, (7, 30, 90), optional=True), active, onboarding, circle)
    since = iso((_now() - timedelta(days=29)).date())
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Name", "Username", "Joined", "Last active", "Onboarding", "Got to", "Journeys", "Goals", "Habit check-ins (30 days)", "Circles", "State"])
    n = 0
    async for u in db.users.find(query).sort(SORTS[sort]).limit(EXPORT_MAX):
        r = await _row(db, u, since)
        writer.writerow(
            [
                r["name"], r["username"] or "",
                r["joined"].date().isoformat() if r["joined"] else "",
                r["last_active"].date().isoformat() if r["last_active"] else "",
                "Done" if r["onboarding"] == "done" else r["onboarding"],
                r["stage"]["label"],
                r["journeys"], r["goals"], r["checkins"], r["circles"], STATE_LABELS.get(r["state"], ""),
            ]
        )
        n += 1
    await audit.record(db, user, user["admin_role"], "Exported members", target_type="members", target_label=f"{n} members", reason=None)
    return StreamingResponse(
        iter([out.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="becoming-members-{iso(_now().date())}.csv"'},
    )


def _object_id(value: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise HTTPException(status_code=404, detail="We couldn't find that member.")
    return ObjectId(value)


@router.get("/members/{member_id}")
async def member(member_id: str, request: Request, user: access.Members):
    """Member activity: counts and dates. What they write or keep private is
    never shown."""
    db = request.app.state.db
    m = await db.users.find_one({"_id": _object_id(member_id)})
    if not m:
        raise HTTPException(status_code=404, detail="We couldn't find that member.")
    uid = m["_id"]
    now = _now()
    since = iso((now - timedelta(days=29)).date())
    (
        (notifications, general), (_, my_challenges), journeys, goals, checkins, circles, milestones, recent, messages, steps, paths,
    ) = await asyncio.gather(
        load_prefs(db, uid),
        live_challenges(db, now.date(), uid),
        db.journeys.count_documents({"owner_id": uid}),
        db.goals.count_documents({"owner_id": uid}),
        db.habit_logs.count_documents({"owner_id": uid, "date": {"$gte": since}}),
        db.circle_members.count_documents({"user_id": uid, "status": {"$in": ["active", "muted"]}}),
        db.milestones.count_documents({"owner_id": uid, "completed_on": {"$ne": None}}),
        _recent(db, m),
        _messages(db, uid),
        stages.reached(db, m, now),
        _paths(db, uid),
    )
    becoming = notifications.get("becoming", {})

    summary = [
        {"label": "Journeys started", "value": str(journeys)},
        {"label": "Goals created", "value": str(goals)},
        {"label": "Habit check-ins (30d)", "value": str(checkins)},
        {"label": "Circles", "value": f"{circles} active"},
        {"label": "Milestones", "value": f"{milestones} reached"},
        {
            "label": "Challenges",
            "value": f"{my_challenges} live",
        },
    ]

    return {
        "id": str(uid),
        "name": m.get("name") or "Member",
        "username": m.get("username"),
        "photo_id": str(m["photo_id"]) if m.get("photo_id") else None,
        "email": mask_email(m.get("email")),
        "joined": utc(m.get("created_at")),
        # Handle reports about younger members with extra care (Step 43).
        "under_18": is_minor(m),
        # Invite a friend (Step 44).
        "invited_by": await _username(db, m.get("invited_by")),
        "invited_count": await db.users.count_documents({"invited_by": uid, "email_verified": True}),
        "last_active": utc(m.get("last_active_at")),
        "state": m.get("engagement_state"),
        "state_label": STATE_LABELS.get(m.get("engagement_state"), ""),
        "channels": {
            "email": bool(becoming.get("email")) and not general.get("email_off") and bool(m.get("email_verified")),
            "in_app": bool(becoming.get("in_app")),
        },
        "summary": summary,
        # Where they got to, and each journey's category and stops (Step 51).
        # Journey titles can be private, so they're never shown.
        "stage": stages.stage_of(steps),
        "steps": stages.steps_out(steps),
        "journeys": paths,
        "recent": recent,
        "messages": messages,
        "suspended": suspension_out(m),
        "team_warnings": m.get("team_warnings", 0),
        "admin_role": m.get("admin_role"),
    }


async def _paths(db, uid) -> list[dict]:
    """Each journey as category, status and stops reached. No titles."""
    journeys = [j async for j in db.journeys.find({"owner_id": uid}).sort("created_at", 1)]
    goals = [g async for g in db.goals.find({"owner_id": uid})]
    milestones = [ms async for ms in db.milestones.find({"owner_id": uid})]
    out = []
    for j in journeys:
        mine = [g for g in goals if g["journey_id"] == j["_id"]]
        stops = stops_for(mine, [ms for ms in milestones if ms["journey_id"] == j["_id"]])
        out.append(
            {
                "category": CATEGORIES.get(j.get("category"), "Journey"),
                "status": {"completed": "Completed", "paused": "Paused", "not_started": "Not started"}.get(j.get("status"), "Active"),
                "stops_reached": sum(1 for s in stops if s.get("completed_on")),
                "stops_total": len(stops),
            }
        )
    return out


async def _recent(db, m: dict) -> list[dict]:
    """What happened lately, as plain facts with no private details."""
    uid = m["_id"]
    rows: list[tuple[datetime, str]] = []
    habit_days: dict[str, int] = {}
    async for log in db.habit_logs.find({"owner_id": uid}).sort("date", -1).limit(200):
        habit_days[log["date"]] = habit_days.get(log["date"], 0) + 1
    for day, n in list(habit_days.items())[:6]:
        rows.append((datetime.fromisoformat(day).replace(tzinfo=timezone.utc), f"Completed {n} {'habit' if n == 1 else 'habits'}"))
    async for ev in db.activity_events.find({"owner_id": uid}).sort("created_at", -1).limit(20):
        text = {
            "milestone_completed": "Reached a milestone (private details hidden)",
            "journey_started": "Started a journey",
            "journey_completed": "Finished a journey",
            "goal_created": "Set a goal",
            "goal_completed": "Completed a goal",
        }.get(ev["type"])
        if text:
            rows.append((utc(ev["created_at"]), text))
    circles = {}
    async for post in db.posts.find({"author_id": uid, "circle_id": {"$ne": None}}).sort("created_at", -1).limit(6):
        if post["circle_id"] not in circles:
            c = await db.circles.find_one({"_id": post["circle_id"]}, {"name": 1})
            circles[post["circle_id"]] = (c or {}).get("name") or "a circle"
        verb = "Checked in to" if post.get("checkin_week") else "Posted in"
        rows.append((utc(post["created_at"]), f"{verb} {circles[post['circle_id']]}"))
    if m.get("came_back_at"):
        rows.append((utc(m["came_back_at"]), "Came back after a break"))
    if m.get("onboarded_at"):
        rows.append((utc(m["onboarded_at"]), "Finished onboarding"))
    if m.get("created_at"):
        rows.append((utc(m["created_at"]), "Joined Becoming"))
    rows.sort(key=lambda r: r[0], reverse=True)
    return [{"date": at, "text": text} for at, text in rows[:8]]


async def _messages(db, uid) -> list[dict]:
    """Messages from Becoming this member got (titles only), and whether they
    opened them in the app."""
    out = []
    async for n in db.notifications.find({"user_id": uid, "kind": "becoming"}).sort("created_at", -1).limit(6):
        extra = n.get("extra") or {}
        emailed = await db.email_outbox.find_one({"user_id": uid, "key": "becoming", "created_at": {"$gte": utc(n["created_at"]) - timedelta(minutes=1), "$lte": utc(n["created_at"]) + timedelta(minutes=1)}})
        out.append(
            {
                "title": extra.get("title") or "A message from Becoming",
                "source": "Automation",
                "channels": "Email + in-app" if emailed else "In-app",
                "date": utc(n["created_at"]),
                "status": "Opened" if n.get("read") else "Delivered",
            }
        )
    return out


# ---------- audit log ----------


def _audit_query(actor, role, action, community, days) -> dict:
    query: dict = {}
    if actor and ObjectId.is_valid(actor):
        query["actor_id"] = ObjectId(actor)
    if role:
        query["actor_role"] = role
    if action:
        query["action"] = action
    if community and ObjectId.is_valid(community):
        query["community_id"] = ObjectId(community)
    if days:
        query["at"] = {"$gte": _now() - timedelta(days=days)}
    return query


def _audit_out(e: dict) -> dict:
    return {
        "id": str(e["_id"]),
        "at": utc(e["at"]),
        "actor": e.get("actor_name") or "Becoming",
        "actor_id": str(e["actor_id"]) if e.get("actor_id") else None,
        "role": e.get("actor_role"),
        "role_label": audit.ROLE_LABELS.get(e.get("actor_role"), e.get("actor_role") or ""),
        "action": e["action"],
        "affected": e.get("target_label") or e.get("community_name") or "",
        "community": e.get("community_name"),
        "reason": e.get("reason"),
    }


AuditRole = Literal["super_admin", "analyst", "community_admin", "moderator", "system"]


@router.get("/audit")
async def audit_log(
    request: Request,
    user: access.Audit,
    actor: str | None = None,
    role: AuditRole | None = None,
    action: str | None = Query(default=None, max_length=80),
    community: str | None = None,
    days: int | None = 7,
    page: int = Query(default=1, ge=1, le=10_000),
):
    db = request.app.state.db
    query = _audit_query(actor, role, action, community, _choice(days, (7, 30, 90, 365), optional=True))
    total = await db.audit_log.count_documents(query)
    rows = [_audit_out(e) async for e in db.audit_log.find(query).sort("at", -1).skip((page - 1) * PAGE).limit(PAGE)]
    actors = {}
    async for e in db.audit_log.find({"actor_id": {"$ne": None}}, {"actor_id": 1, "actor_name": 1}).sort("at", -1).limit(2000):
        actors.setdefault(str(e["actor_id"]), e.get("actor_name") or "Admin")
    communities = {}
    async for e in db.audit_log.find({"community_id": {"$ne": None}}, {"community_id": 1, "community_name": 1}).sort("at", -1).limit(2000):
        communities.setdefault(str(e["community_id"]), e.get("community_name") or "Community")
    return {
        "entries": rows,
        "total": total,
        "page": page,
        "pages": max(1, -(-total // PAGE)),
        "filters": {
            "actors": [{"id": k, "name": v} for k, v in actors.items()],
            "roles": [{"key": k, "label": v} for k, v in audit.ROLE_LABELS.items()],
            "actions": sorted({e["action"] async for e in db.audit_log.find({}, {"action": 1}).sort("at", -1).limit(5000)}),
            "communities": [{"id": k, "name": v} for k, v in communities.items()],
        },
    }


@router.get("/audit.csv")
async def audit_csv(
    request: Request,
    user: access.Audit,
    actor: str | None = None,
    role: AuditRole | None = None,
    action: str | None = Query(default=None, max_length=80),
    community: str | None = None,
    days: int | None = 7,
):
    db = request.app.state.db
    query = _audit_query(actor, role, action, community, _choice(days, (7, 30, 90, 365), optional=True))
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["When (UTC)", "Who", "Role", "Action", "Affected", "Reason"])
    async for e in db.audit_log.find(query).sort("at", -1).limit(EXPORT_MAX):
        r = _audit_out(e)
        writer.writerow([r["at"].strftime("%Y-%m-%d %H:%M"), r["actor"], r["role_label"], r["action"], r["affected"], r["reason"] or ""])
    return StreamingResponse(
        iter([out.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="becoming-audit-{iso(_now().date())}.csv"'},
    )
