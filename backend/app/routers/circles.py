"""Growth Circles (PRD 19): the directory, creating a circle, its page,
joining and leaving, join requests, members, and the circle's posts.

The rules for who sees and does what live in services/circle_access.py.
"""

import asyncio
import math
import re
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field, field_validator
from pymongo.errors import DuplicateKeyError

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.services import audit
from app.routers.posts import posts_out, remove_post
from app.services.blocks import blocked_ids
from app.services.notify import notify
from app.services.circle_access import (
    MANAGERS,
    MODERATORS,
    banned_circle_ids,
    circle_state,
    inside,
    is_member,
    is_muted,
    load_circle,
    my_circle_ids,
    recount_members,
    require_open,
    require_role,
)
from app.services.days import Today, iso
from app.services.owned import object_id
from app.services.people import person_cards
from app.topics import TOPIC_KEYS, TOPICS, topics_of

router = APIRouter(prefix="/api/circles", tags=["Growth Circles"])

COLOURS = ("blue", "amber", "sky", "green", "lavender")
MAX_OWNED = 10
MAX_LIST = 60
MAX_POSTS = 50


class CircleInput(BaseModel):
    name: str = Field(min_length=3, max_length=60)
    purpose: str = Field(min_length=10, max_length=300)
    category: str
    based_on: Literal["journey", "interest"] = "interest"
    topic: str | None = Field(default=None, max_length=80)
    colour: Literal["blue", "amber", "sky", "green", "lavender"] = "blue"
    rules: str | None = Field(default=None, max_length=1500)
    rules_required: bool = False
    visibility: Literal["public", "private"] = "public"
    join_question: str | None = Field(default=None, max_length=200)
    weekly_checkins: bool = False

    @field_validator("name")
    @classmethod
    def tidy_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 3:
            raise ValueError("Give your circle a name of at least 3 characters.")
        if "<" in value or ">" in value:
            raise ValueError("Use letters, numbers and simple punctuation in the name.")
        return value

    @field_validator("purpose", "rules", "topic", "join_question")
    @classmethod
    def tidy_text(cls, value: str | None) -> str | None:
        return (value or "").strip() or None

    @field_validator("category")
    @classmethod
    def known_category(cls, value: str) -> str:
        if value not in CATEGORIES:
            raise ValueError("Choose a development category.")
        return value


def _rules_list(rules: str | None) -> list[str]:
    """Rules are written one per line; leading numbers or bullets are dropped."""
    lines = [re.sub(r"^\s*(\d+[.)]|[-*•])\s*", "", line).strip() for line in (rules or "").splitlines()]
    return [line for line in lines if line]


async def _activity(db, circle_ids: list) -> dict:
    """{circle_id: members who posted or replied in the last 7 days}."""
    if not circle_ids:
        return {}
    since = datetime.now(timezone.utc) - timedelta(days=7)
    flt = {"circle_id": {"$in": circle_ids}, "created_at": {"$gte": since}}
    posts, comments = await asyncio.gather(
        _all(db.posts.find(flt)),
        _all(db.comments.find(flt)),
    )
    active: dict = {}
    for doc in posts + comments:
        active.setdefault(doc["circle_id"], set()).add(doc["author_id"])
    return {cid: len(ids) for cid, ids in active.items()}


async def _all(cursor) -> list:
    return [d async for d in cursor]


async def _pending_ids(db, user_id) -> set:
    return {r["circle_id"] async for r in db.join_requests.find({"user_id": user_id, "status": "pending"})}


def card_out(circle: dict, active: dict, mine: set, pending: set) -> dict:
    return {
        "id": str(circle["_id"]),
        "name": circle["name"],
        "purpose": circle["purpose"],
        "category": circle["category"],
        "topic": circle.get("topic"),
        "colour": circle.get("colour", "blue"),
        "visibility": circle["visibility"],
        "weekly_checkins": circle.get("weekly_checkins", False),
        "member_count": circle.get("member_count", 0),
        "active_this_week": active.get(circle["_id"], 0),
        "membership": "member" if circle["_id"] in mine else "pending" if circle["_id"] in pending else "none",
    }


@router.get("")
async def directory(
    request: Request,
    user: CurrentUser,
    tab: Literal["suggested", "mine", "all"] = "suggested",
    q: str | None = Query(default=None, max_length=60),
    category: str | None = Query(default=None),
    topic: str | None = Query(default=None),
):
    """CirclesDirectory.html. Suggestions match your interests and journeys,
    not only the biggest circles."""
    db = request.app.state.db
    if category and category not in CATEGORIES:
        raise HTTPException(status_code=422, detail="Unknown category.")
    if topic and topic not in TOPIC_KEYS:
        raise HTTPException(status_code=422, detail="Unknown journey topic.")
    mine, banned, pending = await asyncio.gather(my_circle_ids(db, user["_id"]), banned_circle_ids(db, user["_id"]), _pending_ids(db, user["_id"]))

    flt: dict = {}
    if tab == "mine":
        flt["_id"] = {"$in": list(mine)}
    else:
        flt["archived_at"] = None  # Archived circles leave the directory.
    q = " ".join((q or "").split())
    if q:
        flt["name"] = {"$regex": re.escape(q), "$options": "i"}
    if category:
        flt["category"] = category
    if topic:
        flt["topic_keys"] = topic
    circles = [c async for c in db.circles.find(flt).limit(500) if c["_id"] not in banned]

    if tab == "suggested":
        profile = await db.profiles.find_one({"user_id": user["_id"]}) or {}
        interests = set(profile.get("interests", []))
        journeys = [j async for j in db.journeys.find({"owner_id": user["_id"]})]
        interests |= {j["category"] for j in journeys}
        my_topics = {key for j in journeys for key in topics_of(j["title"])}

        def score(circle: dict) -> float:
            points = 0.0
            if circle["category"] in interests:
                points += 2
            points += 3 * len(my_topics & set(circle.get("topic_keys", [])))
            # A little weight for size, so it never decides on its own.
            return points + math.log10(circle.get("member_count", 0) + 1) * 0.3

        circles = [c for c in circles if c["_id"] not in mine]
        circles.sort(key=lambda c: (-score(c), c["name"].lower()))
    elif tab == "mine":
        circles.sort(key=lambda c: c["name"].lower())
    else:
        circles.sort(key=lambda c: c["name"].lower())
    circles = circles[:MAX_LIST]
    active = await _activity(db, [c["_id"] for c in circles])
    return {
        "circles": [card_out(c, active, mine, pending) for c in circles],
        "my_count": len(mine),
        "topic_label": next((t["label"] for t in TOPICS if t["key"] == topic), None),
    }


async def _unique_name(db, name: str, ignore=None) -> None:
    existing = await db.circles.find_one({"name_lower": name.lower()})
    if existing and existing["_id"] != ignore:
        raise HTTPException(status_code=409, detail="There's already a circle with that name. Try another one.")


def _fields(data: CircleInput) -> dict:
    return {
        "name": data.name,
        "name_lower": data.name.lower(),
        "purpose": data.purpose,
        "category": data.category,
        "based_on": data.based_on,
        "topic": data.topic if data.based_on == "journey" else None,
        "topic_keys": topics_of(f"{data.topic or ''} {data.name}"),
        "colour": data.colour,
        "rules": data.rules,
        "rules_required": data.rules_required and bool(data.rules),
        "visibility": data.visibility,
        "join_question": data.join_question if data.visibility == "private" else None,
        "weekly_checkins": data.weekly_checkins,
    }


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_circle(data: CircleInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    if await db.circles.count_documents({"owner_id": user["_id"]}) >= MAX_OWNED:
        raise HTTPException(status_code=422, detail=f"You can own up to {MAX_OWNED} circles.")
    await _unique_name(db, data.name)
    now = datetime.now(timezone.utc)
    doc = {**_fields(data), "owner_id": user["_id"], "member_count": 1, "created_at": now, "updated_at": now}
    try:
        doc["_id"] = (await db.circles.insert_one(doc)).inserted_id
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="There's already a circle with that name. Try another one.")
    # The creator becomes the owner (PRD 19.4).
    await db.circle_members.insert_one({"circle_id": doc["_id"], "user_id": user["_id"], "role": "owner", "status": "active", "joined_at": now})
    return await details_out(db, doc, user)


async def details_out(db, circle: dict, user: dict) -> dict:
    member = await db.circle_members.find_one({"circle_id": circle["_id"], "user_id": user["_id"]})
    joined = is_member(member)
    pending = bool(not joined and await db.join_requests.find_one({"circle_id": circle["_id"], "user_id": user["_id"], "status": "pending"}))
    role = member["role"] if joined else None
    open_overview = circle["visibility"] == "public" or joined
    active = (await _activity(db, [circle["_id"]])).get(circle["_id"], 0)
    state = circle_state(circle)

    out = {
        "id": str(circle["_id"]),
        "name": circle["name"],
        "purpose": circle["purpose"],
        "category": circle["category"],
        "based_on": circle.get("based_on", "interest"),
        "topic": circle.get("topic"),
        "colour": circle.get("colour", "blue"),
        "visibility": circle["visibility"],
        "member_count": circle.get("member_count", 0),
        "active_this_week": active,
        "weekly_checkins": circle.get("weekly_checkins", False),
        "checkin_day": circle.get("checkin_day", 5),
        "checkin_prompt": circle.get("checkin_prompt"),
        "mods_announce": bool(circle.get("mods_announce")),
        "can_announce": role in MANAGERS or (role == "moderator" and bool(circle.get("mods_announce"))),
        "rules_required": circle.get("rules_required", False),
        "join_question": circle.get("join_question"),
        "membership": "member" if joined else "pending" if pending else "none",
        "role": role,
        "muted": is_muted(member) if joined else False,
        "state": state,
        "state_reason": circle.get("suspended_reason") if state == "suspended" else None,
        "state_until": circle.get("suspended_until") if state == "suspended" else None,
        "state_since": circle.get("suspended_at") if state == "suspended" else None,
        "can_manage": role in MANAGERS,
        "can_moderate": role in MODERATORS,
        "created_at": circle["created_at"],
        # Rules are shown to anyone who can see the overview, and to anyone
        # who must agree to them before joining.
        "rules": _rules_list(circle.get("rules")) if open_overview or circle.get("rules_required") else [],
        "rules_text": circle.get("rules") if role in MANAGERS else None,
        "member_preview": [],
        "moderators": [],
        "resource_count": 0,
        "pending_requests": 0,
        "open_reports": 0,
    }
    if open_overview:
        preview_ids = [m["user_id"] async for m in db.circle_members.find({"circle_id": circle["_id"], "status": {"$in": ["active", "muted"]}}).limit(3)]
        mods = [m["user_id"] async for m in db.circle_members.find({"circle_id": circle["_id"], "role": {"$in": list(MODERATORS)}, "status": {"$ne": "banned"}})]
        cards = await person_cards(db, preview_ids + mods, user["_id"])
        out["member_preview"] = [cards[i] for i in preview_ids if i in cards]
        out["moderators"] = [cards[i]["name"] for i in mods if i in cards]
    if joined:
        out["resource_count"] = await db.posts.count_documents({"circle_id": circle["_id"], "$or": [{"type": "resource"}, {"link": {"$ne": None}}]})
    out["role_ended"] = None
    if joined and role not in MODERATORS:
        # A moderator or admin whose role was taken away (RoleExperiences.html).
        last = [a async for a in db.moderation_actions.find({"circle_id": circle["_id"], "target_user_id": user["_id"], "action": "role"}).sort("created_at", -1).limit(1)]
        if last and last[0].get("previous") in MODERATORS:
            by = await db.users.find_one({"_id": last[0]["moderator_id"]})
            out["role_ended"] = {"by": (by or {}).get("name"), "at": last[0]["created_at"], "role": last[0]["previous"]}
    if role in MODERATORS:
        out["pending_requests"] = await db.join_requests.count_documents({"circle_id": circle["_id"], "status": "pending"})
        reported = {(r["target_type"], r["target_id"]) async for r in db.reports.find({"circle_id": circle["_id"], "status": "open"})}
        out["open_reports"] = len(reported)
    return out


@router.get("/managing")
async def managing(user: CurrentUser, request: Request):
    """The circles you run or moderate, for the switcher (CommSwitcher.html)."""
    from app.services.circle_stats import waiting

    db = request.app.state.db
    rows = [m async for m in db.circle_members.find({"user_id": user["_id"], "role": {"$in": list(MODERATORS)}, "status": {"$ne": "banned"}})]
    circles = {c["_id"]: c async for c in db.circles.find({"_id": {"$in": [m["circle_id"] for m in rows]}})}
    out = []
    for m in rows:
        c = circles.get(m["circle_id"])
        if not c:
            continue
        out.append({"id": str(c["_id"]), "name": c["name"], "colour": c.get("colour", "blue"), "role": m["role"], "state": circle_state(c), "waiting": await waiting(db, c["_id"])})
    out.sort(key=lambda c: (RANK_ORDER.get(c["role"], 9), c["name"].lower()))
    return out


RANK_ORDER = {"owner": 0, "admin": 1, "moderator": 2}

SETTING_LABELS = {
    "name": "Name",
    "purpose": "Description",
    "category": "Category",
    "colour": "Colour",
    "rules": "Rules",
    "rules_required": "Agreeing to the rules",
    "join_question": "Join question",
}


def _changes(before: dict, after: dict) -> list[str]:
    """Plain words for what an admin changed, for the activity log."""
    out = [label for key, label in SETTING_LABELS.items() if (before.get(key) or None) != (after.get(key) or None)]
    if before.get("visibility") != after.get("visibility"):
        out.append("New members need approval" if after.get("visibility") == "private" else "Anyone can join")
    if bool(before.get("weekly_checkins")) != bool(after.get("weekly_checkins")):
        out.append("Weekly check-ins turned " + ("on" if after.get("weekly_checkins") else "off"))
    return out


@router.get("/{circle_id}")
async def get_circle(circle_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    circle, _ = await load_circle(db, circle_id, user)
    return await details_out(db, circle, user)


@router.put("/{circle_id}")
async def update_circle(circle_id: str, data: CircleInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    circle, member = await load_circle(db, circle_id, user)
    require_role(member, MANAGERS, "change the circle's settings")
    await _unique_name(db, data.name, ignore=circle["_id"])
    changes = {**_fields(data), "updated_at": datetime.now(timezone.utc)}
    changed = _changes(circle, changes)
    await db.circles.update_one({"_id": circle["_id"]}, {"$set": changes})
    circle.update(changes)
    if changed:
        await db.moderation_actions.insert_one(
            {"circle_id": circle["_id"], "moderator_id": user["_id"], "target_user_id": None, "action": "settings", "actor_role": member["role"], "changed": " · ".join(changed), "created_at": changes["updated_at"]}
        )
    await audit.from_circle(db, circle, user["_id"], "settings")
    return await details_out(db, circle, user)


async def remove_circle(db, circle: dict) -> None:
    """Deletes a circle with its posts, replies, members and requests."""
    async for post in db.posts.find({"circle_id": circle["_id"]}):
        await remove_post(db, post)
    await db.circle_members.delete_many({"circle_id": circle["_id"]})
    await db.join_requests.delete_many({"circle_id": circle["_id"]})
    await db.notifications.delete_many({"circle_id": circle["_id"]})
    await db.reports.delete_many({"circle_id": circle["_id"]})
    await db.moderation_actions.delete_many({"circle_id": circle["_id"]})
    await db.circles.delete_many({"_id": circle["_id"]})


@router.delete("/{circle_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_circle(circle_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    circle, member = await load_circle(db, circle_id, user)
    if not member or member.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Only the circle's owner can delete it.")
    await remove_circle(db, circle)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class JoinInput(BaseModel):
    agree_rules: bool = False
    answer: str | None = Field(default=None, max_length=500)


@router.post("/{circle_id}/join")
async def join(circle_id: str, data: JoinInput, user: CurrentUser, request: Request):
    """Joins a public circle, or asks to join a private one."""
    db = request.app.state.db
    circle, member = await load_circle(db, circle_id, user)
    if is_member(member):
        return await details_out(db, circle, user)
    require_open(circle)
    if circle.get("rules_required") and not data.agree_rules:
        raise HTTPException(status_code=422, detail="Agree to the circle rules to join.")
    now = datetime.now(timezone.utc)
    if circle["visibility"] == "public":
        try:
            await db.circle_members.insert_one({"circle_id": circle["_id"], "user_id": user["_id"], "role": "member", "status": "active", "joined_at": now})
        except DuplicateKeyError:
            pass
        await recount_members(db, circle["_id"])
        circle = await db.circles.find_one({"_id": circle["_id"]})
    else:
        answer = (data.answer or "").strip() or None
        if circle.get("join_question") and not answer:
            raise HTTPException(status_code=422, detail="Answer the circle's question to ask to join.")
        if not await db.join_requests.find_one({"circle_id": circle["_id"], "user_id": user["_id"], "status": "pending"}):
            await db.join_requests.insert_one({"circle_id": circle["_id"], "user_id": user["_id"], "answer": answer, "status": "pending", "created_at": now})
            async for mod in db.circle_members.find({"circle_id": circle["_id"], "role": {"$in": list(MODERATORS)}, "status": {"$ne": "banned"}}):
                await notify(db, mod["user_id"], "join_request", user["_id"], group=circle["_id"], circle_id=circle["_id"])
    return await details_out(db, circle, user)


@router.delete("/{circle_id}/join")
async def leave(circle_id: str, user: CurrentUser, request: Request):
    """Leaves a circle, or withdraws a request to join."""
    db = request.app.state.db
    circle, member = await load_circle(db, circle_id, user)
    if member and member.get("role") == "owner":
        raise HTTPException(status_code=422, detail="You own this circle. Hand it to another admin before leaving, or delete the circle.")
    await db.join_requests.delete_many({"circle_id": circle["_id"], "user_id": user["_id"], "status": "pending"})
    if member:
        await db.circle_members.delete_many({"_id": member["_id"]})
        await recount_members(db, circle["_id"])
        circle = await db.circles.find_one({"_id": circle["_id"]})
    return await details_out(db, circle, user)


@router.get("/{circle_id}/requests")
async def join_requests(circle_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    circle, member = await load_circle(db, circle_id, user)
    require_role(member, MODERATORS, "see join requests")
    pending = [r async for r in db.join_requests.find({"circle_id": circle["_id"], "status": "pending"}).sort("created_at", 1)]
    cards = await person_cards(db, [r["user_id"] for r in pending], user["_id"])
    return [
        {"id": str(r["_id"]), "person": cards.get(r["user_id"]), "answer": r.get("answer"), "created_at": r["created_at"]}
        for r in pending
        if r["user_id"] in cards
    ]


class Decision(BaseModel):
    decision: Literal["approve", "decline"]


@router.post("/{circle_id}/requests/{request_id}")
async def decide_request(circle_id: str, request_id: str, data: Decision, user: CurrentUser, request: Request):
    db = request.app.state.db
    circle, member = await load_circle(db, circle_id, user)
    require_role(member, MODERATORS, "answer join requests")
    asked = await db.join_requests.find_one({"_id": object_id(request_id, "request"), "circle_id": circle["_id"], "status": "pending"})
    if not asked:
        raise HTTPException(status_code=404, detail="That request has already been answered.")
    now = datetime.now(timezone.utc)
    approved = data.decision == "approve"
    if approved:
        existing = await db.circle_members.find_one({"circle_id": circle["_id"], "user_id": asked["user_id"]})
        if existing and existing.get("status") == "banned":
            raise HTTPException(status_code=422, detail="This person is banned from the circle.")
        if not existing:
            await db.circle_members.insert_one({"circle_id": circle["_id"], "user_id": asked["user_id"], "role": "member", "status": "active", "joined_at": now})
    await db.join_requests.update_one(
        {"_id": asked["_id"]}, {"$set": {"status": "approved" if approved else "declined", "decided_at": now, "decided_by": user["_id"]}}
    )
    if approved:
        await notify(db, asked["user_id"], "request_approved", None, circle_id=circle["_id"])
    count = await recount_members(db, circle["_id"])
    return {"status": "approved" if approved else "declined", "member_count": count}


ROLE_ORDER = {"owner": 0, "admin": 1, "moderator": 2, "member": 3}


@router.get("/{circle_id}/members")
async def members(circle_id: str, user: CurrentUser, request: Request):
    """Public circles show their members to anyone signed in; private
    circles only to members."""
    db = request.app.state.db
    circle, member = await load_circle(db, circle_id, user)
    if circle["visibility"] == "private" and not is_member(member):
        raise HTTPException(status_code=403, detail="This circle is private. Only approved members can see inside.")
    rows = [m async for m in db.circle_members.find({"circle_id": circle["_id"], "status": {"$in": ["active", "muted"]}}).limit(500)]
    rows.sort(key=lambda m: (ROLE_ORDER.get(m["role"], 9), m["joined_at"]))
    cards = await person_cards(db, [m["user_id"] for m in rows], user["_id"])
    return [{"person": cards[m["user_id"]], "role": m["role"], "joined_at": m["joined_at"]} for m in rows if m["user_id"] in cards]


@router.get("/{circle_id}/posts")
async def circle_posts(
    circle_id: str,
    request: Request,
    user: CurrentUser,
    tab: Literal["discussions", "checkins", "resources"] = "discussions",
    sort: Literal["helpful", "newest"] = "newest",
):
    db = request.app.state.db
    circle, _ = await inside(db, circle_id, user)
    flt: dict = {"circle_id": circle["_id"]}
    if tab == "checkins":
        flt["checkin_week"] = {"$ne": None}
    elif tab == "resources":
        flt["$or"] = [{"type": "resource"}, {"link": {"$ne": None}}]
    blocked = await blocked_ids(db, user["_id"])
    posts = [p async for p in db.posts.find(flt).sort("created_at", -1).limit(200) if p["author_id"] not in blocked]
    if sort == "helpful":
        now = datetime.now(timezone.utc)

        def helpful(post: dict) -> float:
            created = post["created_at"] if post["created_at"].tzinfo else post["created_at"].replace(tzinfo=timezone.utc)
            days = max((now - created).total_seconds() / 86400, 0)
            # Encouragement and replies count, and fade with age so old posts don't stick.
            return (1 + post.get("encourage_count", 0) + 2 * post.get("reply_count", 0)) / math.pow(days + 1, 0.8)

        posts.sort(key=helpful, reverse=True)
    if tab == "discussions":
        # Pinned posts first: the announcement, then pinned discussions.
        pinned = [p async for p in db.posts.find({"circle_id": circle["_id"], "pinned_at": {"$ne": None}}) if p["author_id"] not in blocked]
        pinned.sort(key=lambda p: (p.get("kind") != "announcement", -_ts(p["pinned_at"])))
        posts = pinned + [p for p in posts if not p.get("pinned_at")][: MAX_POSTS - len(pinned)]
        # "Seen by": members who opened the circle while it was pinned.
        for p in pinned:
            if p.get("kind") == "announcement":
                await db.post_views.update_one({"post_id": p["_id"], "user_id": user["_id"]}, {"$setOnInsert": {"seen_at": datetime.now(timezone.utc)}}, upsert=True)
    return await posts_out(db, posts[:MAX_POSTS], user, top_replies=True)


def _ts(value: datetime) -> float:
    return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).timestamp()


@router.get("/{circle_id}/checkin")
async def checkin_summary(circle_id: str, user: CurrentUser, today: Today, request: Request):
    """This week's check-in prompt and how last week went."""
    db = request.app.state.db
    circle, _ = await inside(db, circle_id, user)
    monday = today - timedelta(days=today.weekday())
    last_monday = monday - timedelta(days=7)
    last_week = [p async for p in db.posts.find({"circle_id": circle["_id"], "checkin_week": iso(last_monday)})]
    start = datetime(last_monday.year, last_monday.month, last_monday.day, tzinfo=timezone.utc)
    end = start + timedelta(days=7)
    flt = {"circle_id": circle["_id"], "created_at": {"$gte": start, "$lt": end}}
    active = {d["author_id"] async for d in db.posts.find(flt)} | {d["author_id"] async for d in db.comments.find(flt)}
    checked = {p["author_id"] for p in last_week}
    mine = await db.posts.find_one({"circle_id": circle["_id"], "checkin_week": iso(monday), "author_id": user["_id"]})
    day = monday + timedelta(days=circle.get("checkin_day", 5))
    return {
        "enabled": circle.get("weekly_checkins", False),
        "week_start": iso(monday),
        # The day the group checks in (Saturday unless the admins chose another).
        "saturday": iso(day),
        "day": iso(day),
        "prompt": circle.get("checkin_prompt"),
        "checked_in_last_week": len(checked),
        "active_last_week": len(active | checked),
        "done_this_week": bool(mine),
    }
