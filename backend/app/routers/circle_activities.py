"""Activities and events in a Growth Circle (CommActivities.html).

Admins (and owners) plan the circle's activities: announcements pinned at the
top, events with registration, the weekly group check-in, pinned discussions
and an introductions thread. Challenges for the circle are made with the
usual challenge form. Admins can let moderators post announcements.

Members see upcoming events on the circle page and register there. Every
change is written to the circle's activity log.
"""

import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator, model_validator

from app.deps import CurrentUser
from app.routers.circle_admin import _staff, log
from app.services import events as ev_service
from app.services.circle_access import MANAGERS, MODERATORS, inside, is_member, require_open
from app.services.days import iso, parse_day
from app.services.notify import notify, snippet
from app.services.outbox import queue_email
from app.services.owned import object_id
from app.services.people import person_cards

router = APIRouter(prefix="/api/circles/{circle_id}/manage", tags=["Circle activities"])
members_router = APIRouter(prefix="/api/circles/{circle_id}", tags=["Circle activities"])

DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]
MAX_PINNED = 3
MAX_NOTIFY = 500
DEFAULT_PROMPT = "What did you work on this week, and what's next?"


def _now() -> datetime:
    return datetime.now(timezone.utc)


def can_announce(circle: dict, member: dict | None) -> bool:
    role = (member or {}).get("role")
    return role in MANAGERS or (role == "moderator" and bool(circle.get("mods_announce")))


async def _members(db, circle, but=None) -> list:
    ids = [m["user_id"] async for m in db.circle_members.find({"circle_id": circle["_id"], "status": {"$in": ["active", "muted"]}}).limit(MAX_NOTIFY)]
    return [i for i in ids if i != but]


# The activities page


@router.get("/activities")
async def activities(circle_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, me = await _staff(db, circle_id, user, action="see this circle's activities")
    now = _now()
    cid = circle["_id"]
    rows: list[dict] = []

    evs = [e async for e in db.circle_events.find({"circle_id": cid}).sort("starts_at", -1).limit(50)]
    numbers = await ev_service.counts(db, [e["_id"] for e in evs])
    for e in evs:
        reg, _ = numbers.get(e["_id"], (0, 0))
        rows.append(
            {
                "type": "event", "id": str(e["_id"]), "title": e["title"], "date": ev_service.utc(e["starts_at"]),
                "mode": e["mode"], "registered": reg, "spots": e.get("spots"), "status": ev_service.status(e, now),
            }
        )

    if circle.get("weekly_checkins"):
        since = now - timedelta(days=28)
        checked = {p["author_id"] async for p in db.posts.find({"circle_id": cid, "checkin_week": {"$ne": None}, "created_at": {"$gte": since}})}
        active = {p["author_id"] async for p in db.posts.find({"circle_id": cid, "created_at": {"$gte": since}})}
        active |= {c["author_id"] async for c in db.comments.find({"circle_id": cid, "created_at": {"$gte": since}})}
        rows.append(
            {
                "type": "checkin", "id": "checkin", "title": f"{DAYS[circle.get('checkin_day', 5)]} check-in",
                "day": circle.get("checkin_day", 5), "prompt": circle.get("checkin_prompt") or DEFAULT_PROMPT,
                "checked": len(checked), "active": len(active | checked), "status": "recurring",
            }
        )

    async for ch in db.challenges.find({"circle_id": cid}):
        start = parse_day(ch["start_date"]) if ch.get("start_date") else None
        if not start:
            continue
        joined = await db.challenge_participants.count_documents({"challenge_id": ch["_id"]})
        today = now.date()
        state = "scheduled" if today < start else "live" if today <= start + timedelta(days=ch["days"] - 1) else "finished"
        rows.append({"type": "challenge", "id": str(ch["_id"]), "title": ch["title"], "date": iso(start), "days": ch["days"], "joined": joined, "status": state})

    async for p in db.posts.find({"circle_id": cid, "kind": {"$in": ["announcement", "introductions", "discussion"]}}):
        title = f"Welcome thread: {ev_service.utc(p['created_at']):%B}" if p["kind"] == "introductions" else _headline(p.get("body"))
        base = {"id": str(p["_id"]), "title": title, "date": ev_service.utc(p["created_at"]), "pinned": bool(p.get("pinned_at"))}
        if p["kind"] == "announcement":
            seen = await db.post_views.count_documents({"post_id": p["_id"]})
            rows.append({**base, "type": "announcement", "seen": seen, "status": "live" if p.get("pinned_at") else "unpinned"})
        elif p["kind"] == "introductions":
            start = ev_service.utc(p["created_at"])
            joined = [m["user_id"] async for m in db.circle_members.find({"circle_id": cid, "role": "member", "joined_at": {"$gte": start}})]
            said = {c["author_id"] async for c in db.comments.find({"post_id": p["_id"], "author_id": {"$in": joined}})}
            rows.append({**base, "type": "introductions", "introduced": len(said), "new_members": len(joined), "status": "live" if p.get("pinned_at") else "unpinned"})
        elif p.get("pinned_at"):
            rows.append({**base, "type": "discussion", "replies": p.get("reply_count", 0), "status": "pinned"})

    rows.sort(key=_rank)
    return {
        "rows": rows,
        "participation": await _participation(db, circle, now),
        "can_manage": me["role"] in MANAGERS,
        "can_announce": can_announce(circle, me),
        "mods_announce": bool(circle.get("mods_announce")),
        "checkin": {"enabled": bool(circle.get("weekly_checkins")), "day": circle.get("checkin_day", 5), "prompt": circle.get("checkin_prompt") or DEFAULT_PROMPT},
    }


GROUP = {"event": 0, "checkin": 1, "challenge": 2, "announcement": 3, "introductions": 4, "discussion": 5}


def _rank(r: dict) -> tuple:
    """Upcoming events first, soonest first; then the rest by type, newest
    first; finished, cancelled and unpinned things last."""
    done = r["status"] in ("finished", "cancelled", "unpinned")
    stamp = _stamp(r.get("date"))
    return (done, GROUP.get(r["type"], 9), stamp if r["type"] == "event" and not done else -stamp)


def _headline(body: str | None, limit: int = 48) -> str:
    """A short title from a post: its first sentence, cut at a word."""
    text = " ".join((body or "").split())
    for mark in (". ", "? ", "! ", ": "):
        if mark in text[: limit + 1]:
            text = text[: text.index(mark) + 1].rstrip(":")
            break
    if len(text) <= limit:
        return text
    return text[:limit].rsplit(" ", 1)[0].rstrip(",;") + "…"


def _stamp(value) -> float:
    if value is None:
        return 0
    if isinstance(value, str):
        value = datetime.fromisoformat(value).replace(tzinfo=timezone.utc)
    return value.timestamp()


async def _participation(db, circle, now) -> dict:
    """The last 30 days, in this circle only."""
    cid = circle["_id"]
    since = now - timedelta(days=30)
    posts = [p async for p in db.posts.find({"circle_id": cid, "created_at": {"$gte": since}})]
    comments = [c async for c in db.comments.find({"circle_id": cid, "created_at": {"$gte": since}})]
    active = {p["author_id"] for p in posts} | {c["author_id"] for c in comments}
    checked = {p["author_id"] for p in posts if p.get("checkin_week")}
    new = [m["user_id"] async for m in db.circle_members.find({"circle_id": cid, "role": "member", "joined_at": {"$gte": since}})]
    spoke = {p["author_id"] for p in posts} | {c["author_id"] for c in comments}
    events = [e["_id"] async for e in db.circle_events.find({"circle_id": cid})]
    registrations = await db.event_registrations.count_documents({"event_id": {"$in": events}, "created_at": {"$gte": since}}) if events else 0
    return {
        "checkins_pct": round(len(checked) / len(active) * 100) if active and circle.get("weekly_checkins") else None,
        "replies": len(comments),
        "introductions_pct": round(len([u for u in new if u in spoke]) / len(new) * 100) if new else None,
        "registrations": registrations,
    }


# Announcements, pinned discussions and the introductions thread


class PostInput(BaseModel):
    kind: Literal["announcement", "discussion", "introductions"]
    body: str = Field(min_length=3, max_length=2000)

    @field_validator("body")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 3:
            raise ValueError("Write at least a few words.")
        return value


@router.post("/posts", status_code=201)
async def create_pinned(circle_id: str, data: PostInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, me = await _staff(db, circle_id, user, action="post here")
    require_open(circle)
    if data.kind == "announcement" and not can_announce(circle, me):
        raise HTTPException(status_code=403, detail="Only the circle's admins can post announcements here.")
    if data.kind != "announcement" and me["role"] not in MANAGERS:
        raise HTTPException(status_code=403, detail="Only the circle's admins can pin discussions.")
    now = _now()
    if data.kind == "announcement":
        # One announcement shows at the top at a time.
        await db.posts.update_many({"circle_id": circle["_id"], "kind": "announcement", "pinned_at": {"$ne": None}}, {"$set": {"pinned_at": None}})
    elif await db.posts.count_documents({"circle_id": circle["_id"], "kind": {"$ne": "announcement"}, "pinned_at": {"$ne": None}}) >= MAX_PINNED:
        raise HTTPException(status_code=422, detail=f"Up to {MAX_PINNED} posts can be pinned. Unpin one first.")
    doc = {
        "author_id": user["_id"],
        "type": {"announcement": "announcement", "introductions": "introductions"}.get(data.kind, "question"),
        "kind": data.kind,
        "body": data.body,
        "link": None,
        "image_upload_id": None,
        "journey_id": None,
        "milestone_id": None,
        "category": circle["category"],
        "visibility": "circle",
        "circle_id": circle["_id"],
        "checkin_week": None,
        "encourage_count": 0,
        "reply_count": 0,
        "pinned_at": now,
        "created_at": now,
        "last_activity_at": now,
    }
    doc["_id"] = (await db.posts.insert_one(doc)).inserted_id
    await log(db, circle, user["_id"], "activity", None, changed=f"{data.kind.capitalize()}: {snippet(data.body)}", what=data.kind)
    if data.kind == "announcement":
        for uid in await _members(db, circle, but=user["_id"]):
            await notify(db, uid, "circle_announcement", user["_id"], circle_id=circle["_id"], post_id=doc["_id"], snippet=snippet(data.body))
    return {"id": str(doc["_id"])}


class PinInput(BaseModel):
    pinned: bool


@router.put("/posts/{post_id}/pin")
async def pin(circle_id: str, post_id: str, data: PinInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, me = await _staff(db, circle_id, user, action="pin posts")
    post = await db.posts.find_one({"_id": object_id(post_id, "post"), "circle_id": circle["_id"]})
    if not post:
        raise HTTPException(status_code=404, detail="We couldn't find that post in this circle.")
    announcement = post.get("kind") == "announcement"
    if not (can_announce(circle, me) if announcement else me["role"] in MANAGERS):
        raise HTTPException(status_code=403, detail="Only the circle's admins can pin posts.")
    if data.pinned and not post.get("pinned_at"):
        if announcement:
            await db.posts.update_many({"circle_id": circle["_id"], "kind": "announcement", "pinned_at": {"$ne": None}}, {"$set": {"pinned_at": None}})
        elif await db.posts.count_documents({"circle_id": circle["_id"], "kind": {"$ne": "announcement"}, "pinned_at": {"$ne": None}}) >= MAX_PINNED:
            raise HTTPException(status_code=422, detail=f"Up to {MAX_PINNED} posts can be pinned. Unpin one first.")
    await db.posts.update_one({"_id": post["_id"]}, {"$set": {"pinned_at": _now() if data.pinned else None}})
    await log(db, circle, user["_id"], "pin" if data.pinned else "unpin", post["author_id"], content={"type": "post", "body": snippet(post.get("body"))})
    return {"pinned": data.pinned}


# The weekly group check-in, and what moderators may do


class CheckinInput(BaseModel):
    enabled: bool
    day: int = Field(default=5, ge=0, le=6)
    prompt: str | None = Field(default=None, max_length=140)


@router.put("/checkin")
async def set_checkin(circle_id: str, data: CheckinInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, me = await _staff(db, circle_id, user, MANAGERS, "change the group check-in")
    prompt = (data.prompt or "").strip() or None
    await db.circles.update_one({"_id": circle["_id"]}, {"$set": {"weekly_checkins": data.enabled, "checkin_day": data.day, "checkin_prompt": prompt}})
    changed = f"Weekly check-ins on {DAYS[data.day]}s" if data.enabled else "Weekly check-ins turned off"
    await log(db, circle, user["_id"], "settings", None, changed=changed)
    return {"enabled": data.enabled, "day": data.day, "prompt": prompt or DEFAULT_PROMPT}


class SwitchInput(BaseModel):
    on: bool


@router.put("/mods-announce")
async def set_mods_announce(circle_id: str, data: SwitchInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, MANAGERS, "change what moderators can do")
    await db.circles.update_one({"_id": circle["_id"]}, {"$set": {"mods_announce": data.on}})
    await log(db, circle, user["_id"], "settings", None, changed="Moderators can post announcements" if data.on else "Only admins post announcements")
    return {"on": data.on}


# Events


class EventInput(BaseModel):
    title: str = Field(min_length=3, max_length=80)
    description: str | None = Field(default=None, max_length=600)
    mode: Literal["online", "in_person"]
    starts_at: datetime
    ends_at: datetime | None = None
    place: str | None = Field(default=None, max_length=200)
    link: str | None = Field(default=None, max_length=300)
    spots: int | None = Field(default=None, ge=1, le=5000)
    hosts: list[str] = Field(default_factory=list, max_length=4)
    question: str | None = Field(default=None, max_length=120)

    @field_validator("title", "description", "place", "question")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return " ".join((value or "").split()) or None

    @field_validator("link")
    @classmethod
    def check_link(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        if not value:
            return None
        if any(c.isspace() for c in value) or any(c in value for c in "<>\""):
            raise ValueError("Use a web address without spaces.")
        return value if value.lower().startswith(("http://", "https://")) else f"https://{value}"

    @model_validator(mode="after")
    def check_times(self):
        start = ev_service.utc(self.starts_at)
        end = ev_service.utc(self.ends_at)
        if end and not start < end <= start + timedelta(hours=12):
            raise ValueError("The end time must be after the start, and on the same day or night.")
        if self.mode == "in_person" and not self.place:
            raise ValueError("Add where it happens.")
        return self


async def _event(db, circle, event_id: str) -> dict:
    ev = await db.circle_events.find_one({"_id": object_id(event_id, "event"), "circle_id": circle["_id"]})
    if not ev:
        raise HTTPException(status_code=404, detail="We couldn't find that event.")
    return ev


async def _hosts(db, circle, ids: list[str]) -> list:
    out = []
    for raw in ids:
        uid = object_id(raw, "host")
        member = await db.circle_members.find_one({"circle_id": circle["_id"], "user_id": uid})
        if not is_member(member):
            raise HTTPException(status_code=422, detail="Hosts must be members of this circle.")
        out.append(uid)
    return out


def _fields(data: EventInput) -> dict:
    return {
        "title": data.title,
        "description": data.description,
        "mode": data.mode,
        "starts_at": ev_service.utc(data.starts_at).astimezone(timezone.utc),
        "ends_at": ev_service.utc(data.ends_at).astimezone(timezone.utc) if data.ends_at else None,
        "place": data.place,
        "link": data.link,
        "spots": data.spots,
        "question": data.question,
    }


@router.post("/events", status_code=201)
async def create_event(circle_id: str, data: EventInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, MANAGERS, "plan events")
    require_open(circle)
    now = _now()
    if ev_service.utc(data.starts_at) <= now:
        raise HTTPException(status_code=422, detail="Choose a time in the future.")
    doc = {**_fields(data), "circle_id": circle["_id"], "hosts": await _hosts(db, circle, data.hosts) or [user["_id"]], "created_by": user["_id"], "created_at": now, "cancelled_at": None}
    doc["_id"] = (await db.circle_events.insert_one(doc)).inserted_id
    await log(db, circle, user["_id"], "event", None, changed=data.title)
    for uid in await _members(db, circle, but=user["_id"]):
        await notify(db, uid, "event_new", user["_id"], circle_id=circle["_id"], event_id=doc["_id"], snippet=data.title, extra={"starts_at": ev_service.utc(doc["starts_at"]).isoformat()})
    return await _detail(db, circle, doc, user)


async def _detail(db, circle, ev, user) -> dict:
    regs = [r async for r in db.event_registrations.find({"event_id": ev["_id"]}).sort("created_at", 1)]
    cards = await person_cards(db, [r["user_id"] for r in regs], user["_id"])
    hosts = await ev_service.host_names(db, [ev])
    yes = sum(1 for r in regs if r.get("answer") is True)
    return {
        **ev_service.out(ev, _now(), len(regs), yes, hosts, staff=True),
        "registrants": [{"person": cards[r["user_id"]], "answer": r.get("answer"), "registered_at": ev_service.utc(r["created_at"])} for r in regs if r["user_id"] in cards],
    }


@router.get("/events/{event_id}")
async def event_detail(circle_id: str, event_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, action="see this event")
    return await _detail(db, circle, await _event(db, circle, event_id), user)


@router.put("/events/{event_id}")
async def edit_event(circle_id: str, event_id: str, data: EventInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, MANAGERS, "change events")
    ev = await _event(db, circle, event_id)
    if ev.get("cancelled_at"):
        raise HTTPException(status_code=422, detail="This event was cancelled.")
    changes = {**_fields(data), "hosts": await _hosts(db, circle, data.hosts) or ev.get("hosts", [])}
    if data.spots and data.spots < await db.event_registrations.count_documents({"event_id": ev["_id"]}):
        raise HTTPException(status_code=422, detail="More people have registered than that. Choose more spots.")
    moved = ev_service.utc(ev["starts_at"]) != changes["starts_at"]
    await db.circle_events.update_one({"_id": ev["_id"]}, {"$set": changes})
    ev.update(changes)
    if moved:
        # A new time: reminders go out again for the new one.
        await db.event_registrations.update_many({"event_id": ev["_id"]}, {"$set": {"reminded_day": None, "reminded_hour": None}})
    return await _detail(db, circle, ev, user)


@router.post("/events/{event_id}/cancel")
async def cancel_event(circle_id: str, event_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, MANAGERS, "cancel events")
    ev = await _event(db, circle, event_id)
    if ev.get("cancelled_at"):
        return {"status": "cancelled"}
    await db.circle_events.update_one({"_id": ev["_id"]}, {"$set": {"cancelled_at": _now(), "cancelled_by": user["_id"]}})
    await log(db, circle, user["_id"], "event_cancelled", None, changed=ev["title"])
    async for r in db.event_registrations.find({"event_id": ev["_id"]}):
        await notify(db, r["user_id"], "event_cancelled", user["_id"], circle_id=circle["_id"], event_id=ev["_id"], snippet=ev["title"])
        await queue_email(db, r["user_id"], "events", f"Cancelled: {ev['title']}", f"\u201c{ev['title']}\u201d in {circle['name']} has been cancelled.", f"/community/circles/{circle['_id']}")
    return {"status": "cancelled"}


class MessageInput(BaseModel):
    body: str = Field(min_length=2, max_length=600)


@router.post("/events/{event_id}/message")
async def message_registrants(circle_id: str, event_id: str, data: MessageInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, MANAGERS, "message registrants")
    ev = await _event(db, circle, event_id)
    body = data.body.strip()
    sent = 0
    async for r in db.event_registrations.find({"event_id": ev["_id"]}):
        if r["user_id"] == user["_id"]:
            continue
        await notify(db, r["user_id"], "event_message", user["_id"], circle_id=circle["_id"], event_id=ev["_id"], snippet=snippet(body), extra={"title": ev["title"]})
        await queue_email(db, r["user_id"], "events", f"About {ev['title']}", f"{user.get('name')} wrote about \u201c{ev['title']}\u201d: {body}", f"/community/circles/{circle['_id']}")
        sent += 1
    await log(db, circle, user["_id"], "event_message", None, changed=ev["title"], note=snippet(body))
    return {"sent": sent}


@router.get("/events/{event_id}/registrations.csv")
async def registrations_csv(circle_id: str, event_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, _ = await _staff(db, circle_id, user, MANAGERS, "export the list")
    ev = await _event(db, circle, event_id)
    detail = await _detail(db, circle, ev, user)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Name", "Username", "Registered", ev.get("question") or "Answer"])
    for r in detail["registrants"]:
        answer = "" if r["answer"] is None else "Yes" if r["answer"] else "No"
        writer.writerow([r["person"]["name"], r["person"]["username"] or "", r["registered_at"].strftime("%Y-%m-%d %H:%M"), answer])
    name = "".join(c if c.isalnum() else "-" for c in ev["title"].lower()).strip("-")[:40] or "event"
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{name}-registrations.csv"'})


# For members: upcoming events and registering


@members_router.get("/events")
async def circle_events(circle_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, member = await inside(db, circle_id, user)
    now = _now()
    rows = await ev_service.upcoming(db, circle["_id"], now)
    numbers = await ev_service.counts(db, [e["_id"] for e in rows])
    mine = {r["event_id"]: r async for r in db.event_registrations.find({"event_id": {"$in": [e["_id"] for e in rows]}, "user_id": user["_id"]})}
    hosts = await ev_service.host_names(db, rows)
    staff = member["role"] in MODERATORS
    return [ev_service.out(e, now, *numbers.get(e["_id"], (0, 0)), hosts, mine.get(e["_id"]), staff) for e in rows]


class RegisterInput(BaseModel):
    answer: bool | None = None


@members_router.post("/events/{event_id}/register")
async def register(circle_id: str, event_id: str, data: RegisterInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, member = await inside(db, circle_id, user)
    ev = await _event(db, circle, event_id)
    now = _now()
    state = ev_service.status(ev, now)
    if state in ("cancelled", "finished"):
        raise HTTPException(status_code=422, detail="This event has already happened." if state == "finished" else "This event was cancelled.")
    existing = await db.event_registrations.find_one({"event_id": ev["_id"], "user_id": user["_id"]})
    if existing:
        await db.event_registrations.update_one({"_id": existing["_id"]}, {"$set": {"answer": data.answer}})
    else:
        if ev.get("spots") and await db.event_registrations.count_documents({"event_id": ev["_id"]}) >= ev["spots"]:
            raise HTTPException(status_code=422, detail="This event is full.")
        await db.event_registrations.insert_one({"event_id": ev["_id"], "circle_id": circle["_id"], "user_id": user["_id"], "answer": data.answer, "created_at": now})
    reg, yes = (await ev_service.counts(db, [ev["_id"]])).get(ev["_id"], (0, 0))
    mine = await db.event_registrations.find_one({"event_id": ev["_id"], "user_id": user["_id"]})
    return ev_service.out(ev, now, reg, yes, await ev_service.host_names(db, [ev]), mine, member["role"] in MODERATORS)


@members_router.delete("/events/{event_id}/register")
async def unregister(circle_id: str, event_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    circle, member = await inside(db, circle_id, user)
    ev = await _event(db, circle, event_id)
    await db.event_registrations.delete_many({"event_id": ev["_id"], "user_id": user["_id"]})
    reg, yes = (await ev_service.counts(db, [ev["_id"]])).get(ev["_id"], (0, 0))
    return ev_service.out(ev, _now(), reg, yes, await ev_service.host_names(db, [ev]), None, member["role"] in MODERATORS)
