"""Accountability partners (PRD 22, Connections.html, AccountabilityPartner.html).

Partnerships are voluntary: one person invites, the other accepts or
declines, and either can end it at any time. Each partner chooses what the
other sees (weekly goals, habit completion, journey milestones, journal
entries); everything starts off, and journal entries stay private unless
switched on. Partners write check-ins to each other on their shared page.
"""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response, status
from pymongo.errors import DuplicateKeyError
from pydantic import BaseModel, Field, field_validator

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.routers.habits import done_dates, scheduled_on, week_start
from app.services.age import young_unless_followed
from app.services.blocks import blocked_ids, is_blocked
from app.services.circle_access import my_circle_ids
from app.services.days import iso, last_days, today_in, zone
from app.services.notify import notify, snippet
from app.services.owned import object_id
from app.services.people import discoverable, find_member, person_cards, profiles_of, visible_users
from app.topics import TOPICS, topics_of

router = APIRouter(prefix="/api/partners", tags=["Accountability partners"])

MAX_ACTIVE = 5
MAX_PENDING = 10
SHARE_KEYS = ("weekly_goals", "habits", "milestones", "journal")
NO_SHARING = {key: False for key in SHARE_KEYS}
CHECKINS = 50

# Nudges (Step 21, PartnerNudge.html and NudgeReceived.html): one a day per partner.
NUDGES = {
    "got_this": "You've got this.",
    "one_set": "One set is enough today.",
    "together": "Want to do it together?",
    "proud": "Proud of you anyway.",
}
REPLIES = {"on_it": "On it.", "thanks": "Thanks, {name}!", "not_today": "Not today, and that's okay."}
MIGHT_NEED_AFTER = 18  # "Tell my partner when I might need one": only after 6 PM.


def _utc(value):
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _other(p: dict, user_id):
    return next((u for u in p["user_ids"] if u != user_id), None)


def _share(p: dict, user_id) -> dict:
    return {**NO_SHARING, **(p.get("share") or {}).get(str(user_id), {})}


def nudge_prefs(p: dict, user_id) -> dict:
    """What this partner allows: being nudged (on unless turned off) and
    telling their partner when they might need one (off unless turned on)."""
    return {"allow": True, "tell": False, **(p.get("nudges") or {}).get(str(user_id), {})}


async def allows_requests(db, user_id) -> bool:
    saved = await db.user_settings.find_one({"user_id": user_id}) or {}
    return (saved.get("privacy") or {}).get("partner_requests", True) is not False


async def between(db, a, b) -> dict | None:
    """A pending or active partnership between two members."""
    return await db.partnerships.find_one(
        {"status": {"$in": ["pending", "active"]}, "$or": [{"user_ids": [a, b]}, {"user_ids": [b, a]}]}
    )


async def _mine(db, partnership_id: str, user: dict, *, statuses=("active",)) -> dict:
    p = await db.partnerships.find_one({"_id": object_id(partnership_id, "partnership"), "user_ids": user["_id"]})
    if not p or p["status"] not in statuses:
        raise HTTPException(status_code=404, detail="We couldn't find that partnership.")
    return p


# Lists -----------------------------------------------------------------------


@router.get("")
async def my_partners(request: Request, user: CurrentUser):
    """Your partners, invitations to you, and invitations you've sent."""
    db = request.app.state.db
    rows = [p async for p in db.partnerships.find({"user_ids": user["_id"], "status": {"$in": ["pending", "active"]}})]
    blocked = await blocked_ids(db, user["_id"])
    rows = [p for p in rows if _other(p, user["_id"]) not in blocked]
    cards = await person_cards(db, [_other(p, user["_id"]) for p in rows], user["_id"])
    last = {}
    if rows:
        async for c in db.partner_checkins.find({"partnership_id": {"$in": [p["_id"] for p in rows]}}).sort("created_at", -1):
            last.setdefault(c["partnership_id"], c)
    partners, incoming, outgoing = [], [], []
    for p in sorted(rows, key=lambda p: _utc(p.get("accepted_at") or p["created_at"]), reverse=True):
        person = cards.get(_other(p, user["_id"]))
        if not person:
            continue
        item = {
            "id": str(p["_id"]),
            "person": person,
            "journey_title": p.get("journey_title"),
            "note": p.get("note"),
            "created_at": _utc(p["created_at"]),
        }
        if p["status"] == "active":
            check = last.get(p["_id"])
            partners.append(
                {
                    **item,
                    "since": _utc(p.get("accepted_at")),
                    "last_checkin_at": _utc(check["created_at"]) if check else None,
                    "last_checkin_mine": bool(check) and check["author_id"] == user["_id"],
                }
            )
        elif p["invitee_id"] == user["_id"]:
            incoming.append(item)
        else:
            outgoing.append(item)
    return {"partners": partners, "incoming": incoming, "outgoing": outgoing, "max": MAX_ACTIVE}


def _reason(journeys: list[str], circles: list[str], interests: list[str]) -> str:
    shared = [f"{j} journey" for j in journeys] + circles
    if len(shared) > 1:
        return f"{len(shared)} shared: {', '.join(shared[:3])}"
    if journeys:
        return f"Similar journey: {journeys[0]}"
    items = circles + interests
    return f"Shared: {', '.join(items[:3])}" if items else "Suggested for you"


@router.get("/suggested")
async def suggested_partners(request: Request, user: CurrentUser):
    """Potential partners: people on similar journeys, in your circles, or
    with your interests (PRD 22.2). Never ranked by popularity."""
    db = request.app.state.db
    me = user["_id"]
    my_topics = set()
    async for j in db.journeys.find({"owner_id": me, "status": {"$ne": "completed"}}):
        my_topics.update(topics_of(j["title"]))
    mine_profile = (await profiles_of(db, [me])).get(me) or {}
    my_interests = set(mine_profile.get("interests", []))
    my_circles = await my_circle_ids(db, me)

    score: dict = {}
    topics: dict = {}
    circles: dict = {}
    interests: dict = {}
    if my_topics:
        async for j in db.journeys.find({"visibility": "public", "owner_id": {"$ne": me}}).limit(500):
            hit = my_topics & set(topics_of(j["title"]))
            if hit:
                topics.setdefault(j["owner_id"], set()).update(hit)
    if my_circles:
        async for m in db.circle_members.find({"circle_id": {"$in": list(my_circles)}, "status": {"$in": ["active", "muted"]}, "user_id": {"$ne": me}}).limit(500):
            circles.setdefault(m["user_id"], set()).add(m["circle_id"])
    if my_interests:
        async for p in db.profiles.find({"interests": {"$in": list(my_interests)}, "user_id": {"$ne": me}}).limit(300):
            interests[p["user_id"]] = my_interests & set(p.get("interests", []))
    for uid in set(topics) | set(circles) | set(interests):
        score[uid] = 3 * len(topics.get(uid, ())) + 2 * len(circles.get(uid, ())) + len(interests.get(uid, ()))

    taken = {_other(p, me) async for p in db.partnerships.find({"user_ids": me, "status": {"$in": ["pending", "active"]}})}
    ids = [i for i in score if i not in taken]
    ids = await discoverable(db, ids, me)
    closed = {i for i in ids if not await allows_requests(db, i)}
    ids = [i for i in ids if i not in closed]
    ids.sort(key=lambda i: -score[i])
    ids = ids[:8]
    cards = await person_cards(db, ids, me)
    circle_names = {}
    wanted = {c for i in ids for c in circles.get(i, ())}
    if wanted:
        circle_names = {c["_id"]: c["name"] async for c in db.circles.find({"_id": {"$in": list(wanted)}})}
    labels = {t["key"]: t["label"] for t in TOPICS}
    out = []
    for i in ids:
        if i not in cards:
            continue
        reason = _reason(
            [labels[t] for t in sorted(topics.get(i, ()))],
            [circle_names[c] for c in circles.get(i, ()) if c in circle_names],
            [CATEGORIES.get(k, k) for k in sorted(interests.get(i, ()))],
        )
        out.append({"person": cards[i], "reason": reason})
    return out


# Inviting ----------------------------------------------------------------------


class Invite(BaseModel):
    username: str = Field(min_length=1, max_length=40)
    journey_id: str | None = None
    note: str | None = Field(default=None, max_length=300)

    @field_validator("note")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


@router.get("/can-invite/{username}")
async def can_invite(username: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    member = await find_member(db, username)
    if not member or await is_blocked(db, user["_id"], member["_id"]):
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    existing = await between(db, user["_id"], member["_id"])
    if existing:
        state = "partners" if existing["status"] == "active" else "invited" if existing["inviter_id"] == user["_id"] else "invited_you"
        return {"state": state, "partnership_id": str(existing["_id"])}
    if member["_id"] == user["_id"] or not await allows_requests(db, member["_id"]):
        return {"state": "closed", "partnership_id": None}
    return {"state": "open", "partnership_id": None}


@router.post("/invite", status_code=status.HTTP_201_CREATED)
async def invite(data: Invite, request: Request, user: CurrentUser):
    db = request.app.state.db
    member = await find_member(db, data.username)
    if not member or member["_id"] == user["_id"] or await is_blocked(db, user["_id"], member["_id"]):
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    if member["_id"] not in await visible_users(db, [member["_id"]], user["_id"]):
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    first = member["name"].split(" ")[0]
    if not await allows_requests(db, member["_id"]):
        raise HTTPException(status_code=403, detail=f"{first} isn't taking accountability partner requests right now.")
    if await young_unless_followed(db, [member["_id"]], user["_id"]):
        raise HTTPException(status_code=403, detail=f"{first} only takes partner invitations from people they follow.")
    existing = await between(db, user["_id"], member["_id"])
    if existing:
        if existing["status"] == "active":
            raise HTTPException(status_code=409, detail=f"You and {first} are already partners.")
        if existing["inviter_id"] == user["_id"]:
            raise HTTPException(status_code=409, detail=f"You've already invited {first}.")
        raise HTTPException(status_code=409, detail=f"{first} has already invited you. Accept their invitation instead.")
    active = await db.partnerships.count_documents({"user_ids": user["_id"], "status": "active"})
    if active >= MAX_ACTIVE:
        raise HTTPException(status_code=422, detail=f"You have {MAX_ACTIVE} partners, the most at once. End one to invite someone new.")
    pending = await db.partnerships.count_documents({"inviter_id": user["_id"], "status": "pending"})
    if pending >= MAX_PENDING:
        raise HTTPException(status_code=429, detail="You have 10 invitations waiting for an answer. Wait for some replies first.")
    journey_title = None
    journey_id = None
    if data.journey_id:
        journey = await db.journeys.find_one({"_id": object_id(data.journey_id, "journey"), "owner_id": user["_id"]})
        if not journey:
            raise HTTPException(status_code=404, detail="We couldn't find that journey.")
        journey_id, journey_title = journey["_id"], journey["title"]
    now = datetime.now(timezone.utc)
    doc = {
        "user_ids": [user["_id"], member["_id"]],
        "inviter_id": user["_id"],
        "invitee_id": member["_id"],
        "status": "pending",
        "journey_id": journey_id,
        "journey_title": journey_title,
        "note": data.note,
        "share": {},
        "created_at": now,
    }
    doc["_id"] = (await db.partnerships.insert_one(doc)).inserted_id
    await notify(db, member["_id"], "partner_invite", user["_id"], partnership_id=doc["_id"], snippet=journey_title, note=data.note)
    return {"id": str(doc["_id"]), "status": "pending"}


@router.post("/{partnership_id}/accept")
async def accept(partnership_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    p = await _mine(db, partnership_id, user, statuses=("pending",))
    if p["invitee_id"] != user["_id"]:
        raise HTTPException(status_code=403, detail="Only the person invited can accept.")
    active = await db.partnerships.count_documents({"user_ids": user["_id"], "status": "active"})
    if active >= MAX_ACTIVE:
        raise HTTPException(status_code=422, detail=f"You have {MAX_ACTIVE} partners, the most at once. End one to accept.")
    now = datetime.now(timezone.utc)
    await db.partnerships.update_one({"_id": p["_id"]}, {"$set": {"status": "active", "accepted_at": now}})
    await db.notifications.update_many({"partnership_id": p["_id"], "kind": "partner_invite"}, {"$set": {"read": True}})
    await notify(db, p["inviter_id"], "partner_accepted", user["_id"], partnership_id=p["_id"], snippet=p.get("journey_title"))
    return {"id": str(p["_id"]), "status": "active"}


@router.post("/{partnership_id}/decline")
async def decline(partnership_id: str, request: Request, user: CurrentUser):
    """The inviter isn't told; their invitation just stops waiting."""
    db = request.app.state.db
    p = await _mine(db, partnership_id, user, statuses=("pending",))
    if p["invitee_id"] != user["_id"]:
        raise HTTPException(status_code=403, detail="Only the person invited can decline.")
    await db.partnerships.update_one({"_id": p["_id"]}, {"$set": {"status": "declined", "ended_at": datetime.now(timezone.utc)}})
    await db.notifications.delete_many({"partnership_id": p["_id"], "kind": "partner_invite"})
    return {"id": str(p["_id"]), "status": "declined"}


@router.delete("/{partnership_id}", status_code=status.HTTP_204_NO_CONTENT)
async def end(partnership_id: str, request: Request, user: CurrentUser):
    """Cancels your invitation, or ends a partnership. Either partner can end
    it at any time; check-ins go with it."""
    db = request.app.state.db
    p = await _mine(db, partnership_id, user, statuses=("pending", "active"))
    if p["status"] == "pending" and p["inviter_id"] != user["_id"]:
        raise HTTPException(status_code=403, detail="Decline the invitation instead.")
    now = datetime.now(timezone.utc)
    await db.partnerships.update_one(
        {"_id": p["_id"]}, {"$set": {"status": "cancelled" if p["status"] == "pending" else "ended", "ended_at": now, "ended_by": user["_id"]}}
    )
    await asyncio.gather(
        db.partner_checkins.delete_many({"partnership_id": p["_id"]}),
        db.notifications.delete_many({"partnership_id": p["_id"]}),
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# The partner page ----------------------------------------------------------------


async def _shared_view(db, owner: dict, share: dict, monday, sunday, today) -> dict:
    """What `owner` lets their partner see this week."""
    out: dict = {}
    if share["weekly_goals"]:
        out["weekly_goals"] = [
            {"id": str(g["_id"]), "title": g["title"], "done": g.get("done", False)}
            async for g in db.weekly_goals.find({"owner_id": owner["_id"], "week_start": iso(monday)}).sort("created_at", 1)
        ]
    if share["habits"]:
        habits = [h async for h in db.habits.find({"owner_id": owner["_id"], "archived": False})]
        days = [d for d in last_days(sunday, 7) if d <= today]
        done = await done_dates(db, [h["_id"] for h in habits], monday, sunday)
        rows = []
        for h in habits:
            due = [d for d in days if scheduled_on(h, d)]
            if not due:
                continue
            ticked = sum(1 for d in due if iso(d) in done.get(h["_id"], set()))
            rows.append({"title": h["title"], "done": ticked, "due": len(due)})
        out["habits"] = rows
    if share["milestones"]:
        since = datetime.now(timezone.utc) - timedelta(days=30)
        rows = []
        async for m in db.milestones.find({"owner_id": owner["_id"], "completed_on": {"$ne": None}}).sort("completed_on", -1).limit(20):
            completed = m.get("completed_on")
            if isinstance(completed, str):
                if completed < iso((since).date()):
                    continue
            elif completed and _utc(completed) < since:
                continue
            rows.append({"title": m["title"], "completed_on": completed if isinstance(completed, str) else _utc(completed)})
        out["milestones"] = rows[:5]
    if share["journal"]:
        rows = []
        async for e in db.journal_entries.find({"owner_id": owner["_id"]}).sort("created_at", -1).limit(3):
            text = e.get("body") or ""
            rows.append({"title": e.get("title") or "Journal entry", "excerpt": snippet(text), "created_at": _utc(e["created_at"])})
        out["journal"] = rows
    return out


def checkin_out(c: dict, viewer_id) -> dict:
    return {"id": str(c["_id"]), "body": c["body"], "mine": c["author_id"] == viewer_id, "created_at": _utc(c["created_at"])}


@router.get("/{partnership_id}")
async def partner_page(partnership_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    p = await _mine(db, partnership_id, user)
    other_id = _other(p, user["_id"])
    other = await db.users.find_one({"_id": other_id})
    if not other or await is_blocked(db, user["_id"], other_id):
        raise HTTPException(status_code=404, detail="We couldn't find that partnership.")
    card = (await person_cards(db, [other_id], user["_id"])).get(other_id)
    today = today_in(user.get("timezone"))
    monday = week_start(today)
    sunday = monday + timedelta(days=6)
    mine_share, their_share = _share(p, user["_id"]), _share(p, other_id)
    other_today = today_in(other.get("timezone"))
    their_monday = week_start(other_today)
    checkins = [c async for c in db.partner_checkins.find({"partnership_id": p["_id"]}).sort("created_at", -1).limit(CHECKINS)]
    return {
        "id": str(p["_id"]),
        "person": card,
        "since": _utc(p.get("accepted_at")),
        "journey_title": p.get("journey_title"),
        "week": {"start": iso(monday), "end": iso(sunday)},
        "my_share": mine_share,
        "their_share": their_share,
        # Your own side shows everything you'd share, so you can see what they'd see.
        "mine": await _shared_view(db, user, {k: True for k in SHARE_KEYS if k != "journal"} | {"journal": False}, monday, sunday, today),
        "theirs": await _shared_view(db, other, their_share, their_monday, their_monday + timedelta(days=6), other_today),
        "checkins": [checkin_out(c, user["_id"]) for c in reversed(checkins)],
        "my_nudges": nudge_prefs(p, user["_id"]),
        "nudge": await _nudge_state(db, p, user, other, their_share, other_today),
    }


class Share(BaseModel):
    weekly_goals: bool
    habits: bool
    milestones: bool
    journal: bool


@router.put("/{partnership_id}/share")
async def set_share(partnership_id: str, data: Share, request: Request, user: CurrentUser):
    db = request.app.state.db
    p = await _mine(db, partnership_id, user)
    share = dict(p.get("share") or {})
    share[str(user["_id"])] = data.model_dump()
    await db.partnerships.update_one({"_id": p["_id"]}, {"$set": {"share": share}})
    return data.model_dump()


class Checkin(BaseModel):
    body: str = Field(min_length=1, max_length=1000)

    @field_validator("body")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Write a check-in first.")
        return value


@router.post("/{partnership_id}/checkins", status_code=status.HTTP_201_CREATED)
async def add_checkin(partnership_id: str, data: Checkin, request: Request, user: CurrentUser):
    db = request.app.state.db
    p = await _mine(db, partnership_id, user)
    other_id = _other(p, user["_id"])
    if await is_blocked(db, user["_id"], other_id):
        raise HTTPException(status_code=404, detail="We couldn't find that partnership.")
    since = datetime.now(timezone.utc) - timedelta(days=1)
    if await db.partner_checkins.count_documents({"author_id": user["_id"], "created_at": {"$gte": since}}) >= 30:
        raise HTTPException(status_code=429, detail="That's a lot of check-ins today. Try again tomorrow.")
    doc = {"partnership_id": p["_id"], "author_id": user["_id"], "body": data.body, "created_at": datetime.now(timezone.utc)}
    doc["_id"] = (await db.partner_checkins.insert_one(doc)).inserted_id
    await notify(db, other_id, "partner_checkin", user["_id"], group=str(p["_id"]), partnership_id=p["_id"], snippet=snippet(data.body))
    return checkin_out(doc, user["_id"])


@router.get("/{partnership_id}/checkins")
async def new_checkins(partnership_id: str, request: Request, user: CurrentUser, after: str | None = None):
    db = request.app.state.db
    p = await _mine(db, partnership_id, user)
    flt: dict = {"partnership_id": p["_id"]}
    if after:
        flt["created_at"] = {"$gt": datetime.fromisoformat(after.replace("Z", "+00:00"))}
    found = [c async for c in db.partner_checkins.find(flt).sort("created_at", 1).limit(CHECKINS)]
    return [checkin_out(c, user["_id"]) for c in found]


async def end_all_for(db, user_id) -> None:
    """On account deletion."""
    ids = [p["_id"] async for p in db.partnerships.find({"user_ids": user_id})]
    if ids:
        await db.partner_checkins.delete_many({"partnership_id": {"$in": ids}})
        await db.partner_nudges.delete_many({"partnership_id": {"$in": ids}})
        await db.notifications.delete_many({"partnership_id": {"$in": ids}})
    await db.partnerships.delete_many({"user_ids": user_id})


# Nudges ----------------------------------------------------------------------


async def missed_today(db, owner: dict, day) -> list[dict]:
    """Habits due on `day` that aren't ticked yet, with this week's count."""
    habits = [h async for h in db.habits.find({"owner_id": owner["_id"], "archived": False}).sort("created_at", 1)]
    due = [h for h in habits if scheduled_on(h, day)]
    if not due:
        return []
    monday = week_start(day)
    done = await done_dates(db, [h["_id"] for h in due], monday, day)
    rows = []
    for h in due:
        ticks = done.get(h["_id"], set())
        if iso(day) in ticks:
            continue
        planned = sum(1 for n in range(7) if scheduled_on(h, monday + timedelta(days=n)))
        rows.append({"title": h["title"], "done": len(ticks), "planned": planned})
    return rows


async def _nudge_state(db, p: dict, user: dict, other: dict, their_share: dict, other_today) -> dict:
    mine_today = today_in(user.get("timezone"))
    sent = await db.partner_nudges.find_one({"partnership_id": p["_id"], "from_id": user["_id"], "day": iso(mine_today)})
    theirs = nudge_prefs(p, other["_id"])
    missed = await missed_today(db, other, other_today) if their_share["habits"] else []
    hour = datetime.now(timezone.utc).astimezone(zone(other.get("timezone"))).hour
    return {
        "allowed": theirs["allow"],
        "sent_today": bool(sent),
        "sent_text": sent["text"] if sent else None,
        "missed": missed[0] if missed else None,
        "weekday": other_today.strftime("%A"),
        "might_need": bool(theirs["tell"] and missed and hour >= MIGHT_NEED_AFTER),
        "presets": [{"key": k, "text": v} for k, v in NUDGES.items()],
    }


class NudgeInput(BaseModel):
    preset: Literal["got_this", "one_set", "together", "proud"]
    note: str | None = Field(default=None, max_length=140)

    @field_validator("note")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        value = " ".join((value or "").split())
        return value or None


@router.post("/{partnership_id}/nudge", status_code=status.HTTP_201_CREATED)
async def send_nudge(partnership_id: str, data: NudgeInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    p = await _mine(db, partnership_id, user)
    other_id = _other(p, user["_id"])
    if await is_blocked(db, user["_id"], other_id):
        raise HTTPException(status_code=404, detail="We couldn't find that partnership.")
    if not nudge_prefs(p, other_id)["allow"]:
        raise HTTPException(status_code=403, detail="Your partner has turned nudges off.")
    text = NUDGES[data.preset] + (f" {data.note}" if data.note else "")
    doc = {
        "partnership_id": p["_id"],
        "from_id": user["_id"],
        "to_id": other_id,
        "day": iso(today_in(user.get("timezone"))),
        "preset": data.preset,
        "text": text,
        "reply": None,
        "created_at": datetime.now(timezone.utc),
    }
    try:
        doc["_id"] = (await db.partner_nudges.insert_one(doc)).inserted_id
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="You've already nudged them today. One a day keeps it kind.")
    await notify(db, other_id, "partner_nudge", user["_id"], partnership_id=p["_id"], snippet=text)
    return {"sent_today": True, "sent_text": text}


class NudgePrefs(BaseModel):
    allow: bool | None = None
    tell: bool | None = None


@router.put("/{partnership_id}/nudges")
async def set_nudge_prefs(partnership_id: str, data: NudgePrefs, request: Request, user: CurrentUser):
    db = request.app.state.db
    p = await _mine(db, partnership_id, user)
    prefs = {**nudge_prefs(p, user["_id"]), **data.model_dump(exclude_none=True)}
    await db.partnerships.update_one({"_id": p["_id"]}, {"$set": {"nudges": {**(p.get("nudges") or {}), str(user["_id"]): prefs}}})
    return prefs


async def waiting_nudge(db, user: dict) -> dict | None:
    """The latest unanswered nudge from the last day, for Today's card."""
    since = datetime.now(timezone.utc) - timedelta(days=1)
    found = [n async for n in db.partner_nudges.find({"to_id": user["_id"], "reply": None, "created_at": {"$gte": since}}).sort("created_at", -1).limit(1)]
    if not found:
        return None
    nudge = found[0]
    p = await db.partnerships.find_one({"_id": nudge["partnership_id"], "status": "active"})
    if not p or await is_blocked(db, user["_id"], nudge["from_id"]):
        return None
    card = (await person_cards(db, [nudge["from_id"]], user["_id"])).get(nudge["from_id"])
    if not card:
        return None
    return {
        "id": str(nudge["_id"]),
        "partnership_id": str(p["_id"]),
        "from": {k: card.get(k) for k in ("name", "username", "photo_id")},
        "text": nudge["text"],
        "created_at": _utc(nudge["created_at"]),
    }


class ReplyInput(BaseModel):
    reply: Literal["on_it", "thanks", "not_today"]


@router.post("/nudges/{nudge_id}/reply")
async def reply_to_nudge(nudge_id: str, data: ReplyInput, request: Request, user: CurrentUser):
    """The answer goes into the pair's shared check-ins."""
    db = request.app.state.db
    nudge = await db.partner_nudges.find_one({"_id": object_id(nudge_id, "nudge"), "to_id": user["_id"]})
    if not nudge:
        raise HTTPException(status_code=404, detail="We couldn't find that nudge.")
    p = await _mine(db, str(nudge["partnership_id"]), user)
    sender = await db.users.find_one({"_id": nudge["from_id"]}) or {}
    body = REPLIES[data.reply].format(name=(sender.get("name") or "partner").split(" ")[0])
    await db.partner_nudges.update_one({"_id": nudge["_id"]}, {"$set": {"reply": data.reply, "replied_at": datetime.now(timezone.utc)}})
    doc = {"partnership_id": p["_id"], "author_id": user["_id"], "body": body, "created_at": datetime.now(timezone.utc)}
    doc["_id"] = (await db.partner_checkins.insert_one(doc)).inserted_id
    await notify(db, nudge["from_id"], "partner_checkin", user["_id"], group=str(p["_id"]), partnership_id=p["_id"], snippet=body)
    return {"reply": data.reply, "body": body}
