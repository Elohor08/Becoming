"""Community challenges (PRD 21, ChallengesList.html, ChallengeDetails.html).

A challenge is a shared activity over 7, 14, 21 or 30 days. Members check in
once a day: what they did, whether they did the day's activity, and whether
to share it with the other participants. Missing a day never disqualifies
anyone: doing the activity on 80% of the days completes the challenge.

Two kinds:
- Starter challenges from the Becoming team run at your own pace: your day 1
  is the day you join, so they never go out of date.
- Challenges members create start on a fixed date, optionally inside one of
  their Growth Circles (then only that circle's members see them).
"""

import asyncio
import math
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.routers.uploads import owned_upload
from app.services.blocks import blocked_ids
from app.services.circle_access import is_member, is_muted, membership, my_circle_ids
from app.services.days import iso, parse_day, today_in
from app.services.owned import object_id
from app.services.people import person_cards, visible_users

router = APIRouter(prefix="/api/challenges", tags=["Challenges"])

LENGTHS = (7, 14, 21, 30)
COMPLETE_SHARE = 0.8
MAX_ACTIVE = 10
CREATE_PER_DAY = 3
MAX_AHEAD_DAYS = 60
RECENT = 10

# The Becoming team's starter challenges. Real challenges with real numbers:
# nobody has joined until someone does.
STARTERS = [
    {
        "key": "learn-skill",
        "title": "30 Days of Learning a New Skill",
        "category": "creativity",
        "days": 30,
        "description": "Pick one skill you've been meaning to learn and give it a little time every day for a month.",
        "activity": "Spend 30 minutes on your skill, then share one thing you learned.",
        "prompt": "What did you learn today?",
        "rules": ["30 minutes a day on one skill", "Check in by midnight"],
    },
    {
        "key": "financial-awareness",
        "title": "7 Days of Financial Awareness",
        "category": "finance",
        "days": 7,
        "description": "A week of simply noticing where your money goes. No budgets, no judgement.",
        "activity": "Write down everything you spent today and one thing you noticed.",
        "prompt": "What did you notice about your money today?",
        "rules": ["Track every spend, however small", "Notice, don't judge"],
    },
    {
        "key": "daily-reflection",
        "title": "21 Days of Daily Reflection",
        "category": "personal",
        "days": 21,
        "description": "Three weeks of short, quiet check-ins with yourself at the end of the day.",
        "activity": "Take 10 quiet minutes to look back on your day.",
        "prompt": "What did today teach you?",
        "rules": ["10 minutes, no phone", "Be honest, not hard on yourself"],
    },
    {
        "key": "physical-activity",
        "title": "30 Days of Physical Activity",
        "category": "health",
        "days": 30,
        "description": "Move your body every day for a month, in whatever way works for you.",
        "activity": "Move for at least 20 minutes: a walk, a workout, a dance, anything.",
        "prompt": "How did you move today?",
        "rules": ["20 minutes of movement counts", "Rest when your body needs it"],
    },
    {
        "key": "journaling",
        "title": "14 Days of Journaling",
        "category": "personal",
        "days": 14,
        "description": "Two weeks of writing a few honest lines a day.",
        "activity": "Write at least a few lines in your journal.",
        "prompt": "What did you write about?",
        "rules": ["A few honest lines are enough", "Your journal stays private: share only what you want"],
    },
]
_seeded: set = set()


async def ensure_starters(db) -> None:
    """Adds any missing starter challenge. Safe to call often."""
    if id(db) in _seeded:
        return
    for i, s in enumerate(STARTERS):
        if await db.challenges.find_one({"official_key": s["key"]}):
            continue
        await db.challenges.insert_one(
            {
                **{k: v for k, v in s.items() if k != "key"},
                "official_key": s["key"],
                "official": True,
                "start_date": None,
                "circle_id": None,
                "created_by": None,
                "order": i,
                "created_at": datetime.now(timezone.utc),
            }
        )
    _seeded.add(id(db))


def required(days: int) -> int:
    return math.ceil(days * COMPLETE_SHARE)


def _utc(value):
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _window(start: date | None, days: int, today: date) -> dict:
    """Where a run of the challenge stands on `today`."""
    if start is None:
        return {"status": "open", "day": None, "start": None, "end": None}
    end = start + timedelta(days=days - 1)
    if today < start:
        state = "upcoming"
    elif today > end:
        state = "ended"
    else:
        state = "active"
    day = (today - start).days + 1 if state == "active" else None
    return {"status": state, "day": day, "start": iso(start), "end": iso(end)}


async def _visible(db, user) -> list[dict]:
    """Challenges the member may see: open ones, ones in their circles, none
    from people they blocked or who blocked them."""
    circles = await my_circle_ids(db, user["_id"])
    blocked = await blocked_ids(db, user["_id"])
    rule = {"$or": [{"circle_id": None}, {"circle_id": {"$in": list(circles)}}]}
    return [d async for d in db.challenges.find(rule) if d.get("created_by") not in blocked]


async def _load(db, challenge_id: str, user) -> dict:
    await ensure_starters(db)
    doc = await db.challenges.find_one({"_id": object_id(challenge_id, "challenge")})
    if not doc:
        raise HTTPException(status_code=404, detail="We couldn't find that challenge.")
    if doc.get("circle_id") and doc["circle_id"] not in await my_circle_ids(db, user["_id"]):
        raise HTTPException(status_code=404, detail="We couldn't find that challenge.")
    if doc.get("created_by") and doc["created_by"] in await blocked_ids(db, user["_id"]):
        raise HTTPException(status_code=404, detail="We couldn't find that challenge.")
    return doc


async def _done_days(db, challenge_id, user_id) -> int:
    return await db.challenge_checkins.count_documents({"challenge_id": challenge_id, "user_id": user_id, "did_activity": True})


async def card(db, doc: dict, user, part: dict | None, today: date) -> dict:
    fixed = parse_day(doc["start_date"]) if doc.get("start_date") else None
    count = await db.challenge_participants.count_documents({"challenge_id": doc["_id"]})
    out = {
        "id": str(doc["_id"]),
        "title": doc["title"],
        "category": doc["category"],
        "category_label": CATEGORIES.get(doc["category"], doc["category"]),
        "days": doc["days"],
        "required": required(doc["days"]),
        "self_paced": fixed is None,
        "official": bool(doc.get("official")),
        "participants": count,
        "joined": part is not None,
        **_window(fixed, doc["days"], today),
        "me": None,
    }
    if part:
        mine = _window(parse_day(part["start_date"]), doc["days"], today)
        done = await _done_days(db, doc["_id"], user["_id"])
        checked_today = bool(
            mine["status"] == "active"
            and await db.challenge_checkins.find_one({"challenge_id": doc["_id"], "user_id": user["_id"], "day": mine["day"]})
        )
        out["me"] = {**mine, "done": done, "completed": done >= required(doc["days"]), "checked_today": checked_today}
    return out


@router.get("")
async def list_challenges(request: Request, user: CurrentUser, tab: str = "discover"):
    db = request.app.state.db
    await ensure_starters(db)
    today = today_in(user.get("timezone"))
    parts = {p["challenge_id"]: p async for p in db.challenge_participants.find({"user_id": user["_id"]})}
    docs = await _visible(db, user)
    cards = await asyncio.gather(*(card(db, d, user, parts.get(d["_id"]), today) for d in docs))
    order = {d["_id"]: d for d in docs}

    def mine_state(c):
        return c["me"]["status"] if c["me"] else None

    joined = [c for c in cards if mine_state(c) in ("active", "upcoming")]
    completed = [c for c in cards if mine_state(c) == "ended"]
    if tab == "joined":
        shown = joined
    elif tab == "completed":
        shown = completed
    else:
        shown = [c for c in cards if c["joined"] or c["status"] != "ended"]

    rank = {"active": 0, "upcoming": 1, None: 2, "ended": 3}

    def key(c):
        doc = order[object_id(c["id"])]
        return (rank[mine_state(c)], 0 if c["official"] else 1, doc.get("order", 99), c["start"] or "", -c["participants"])

    shown.sort(key=key)
    return {"challenges": shown, "counts": {"joined": len(joined), "completed": len(completed)}}


class ChallengeInput(BaseModel):
    title: str = Field(min_length=5, max_length=80)
    description: str | None = Field(default=None, max_length=600)
    category: str
    days: int
    start_date: str
    activity: str = Field(min_length=5, max_length=200)
    prompt: str | None = Field(default=None, max_length=100)
    rules: list[str] = Field(default_factory=list, max_length=5)
    circle_id: str | None = None

    @field_validator("title", "activity")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 5:
            raise ValueError("Write at least 5 characters.")
        return value

    @field_validator("description", "prompt")
    @classmethod
    def optional(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        return value or None

    @field_validator("rules")
    @classmethod
    def clean_rules(cls, value: list[str]) -> list[str]:
        rules = [" ".join(r.split()) for r in value if r and r.strip()]
        if any(len(r) > 100 for r in rules):
            raise ValueError("Keep each rule under 100 characters.")
        return rules

    @field_validator("category")
    @classmethod
    def known_category(cls, value: str) -> str:
        if value not in CATEGORIES:
            raise ValueError("Choose a category from the list.")
        return value

    @field_validator("days")
    @classmethod
    def known_length(cls, value: int) -> int:
        if value not in LENGTHS:
            raise ValueError("Choose 7, 14, 21 or 30 days.")
        return value


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_challenge(data: ChallengeInput, request: Request, user: CurrentUser):
    db = request.app.state.db
    today = today_in(user.get("timezone"))
    try:
        start = parse_day(data.start_date)
    except Exception:
        raise HTTPException(status_code=422, detail="Choose a start date.")
    if start < today or start > today + timedelta(days=MAX_AHEAD_DAYS):
        raise HTTPException(status_code=422, detail=f"Choose a start date between today and {MAX_AHEAD_DAYS} days from now.")
    since = datetime.now(timezone.utc) - timedelta(days=1)
    if await db.challenges.count_documents({"created_by": user["_id"], "created_at": {"$gt": since}}) >= CREATE_PER_DAY:
        raise HTTPException(status_code=429, detail=f"You can create up to {CREATE_PER_DAY} challenges a day.")
    circle_id = None
    if data.circle_id:
        circle_id = object_id(data.circle_id, "circle")
        member = await membership(db, circle_id, user["_id"])
        if not is_member(member):
            raise HTTPException(status_code=403, detail="You can only add a challenge to a circle you belong to.")
        if is_muted(member):
            raise HTTPException(status_code=403, detail="You can't add challenges to this circle while you're muted.")
    await _check_room(db, user)
    doc = {
        "title": data.title,
        "description": data.description,
        "category": data.category,
        "days": data.days,
        "start_date": iso(start),
        "activity": data.activity,
        "prompt": data.prompt,
        "rules": data.rules,
        "circle_id": circle_id,
        "created_by": user["_id"],
        "official": False,
        "created_at": datetime.now(timezone.utc),
    }
    result = await db.challenges.insert_one(doc)
    doc["_id"] = result.inserted_id
    # The creator takes part in their own challenge.
    await db.challenge_participants.insert_one(
        {"challenge_id": doc["_id"], "user_id": user["_id"], "start_date": doc["start_date"], "reminders": True, "joined_at": datetime.now(timezone.utc)}
    )
    return {"id": str(doc["_id"])}


async def _check_room(db, user) -> None:
    today = today_in(user.get("timezone"))
    live = 0
    async for p in db.challenge_participants.find({"user_id": user["_id"]}):
        ch = await db.challenges.find_one({"_id": p["challenge_id"]})
        if ch and _window(parse_day(p["start_date"]), ch["days"], today)["status"] != "ended":
            live += 1
    if live >= MAX_ACTIVE:
        raise HTTPException(status_code=409, detail=f"You're in {MAX_ACTIVE} challenges already. Finish or leave one to join another.")


async def _participant(db, doc, user) -> dict | None:
    return await db.challenge_participants.find_one({"challenge_id": doc["_id"], "user_id": user["_id"]})


@router.get("/{challenge_id}")
async def get_challenge(challenge_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    doc = await _load(db, challenge_id, user)
    today = today_in(user.get("timezone"))
    yesterday = today - timedelta(days=1)
    part = await _participant(db, doc, user)
    out = await card(db, doc, user, part, today)
    out.update(
        {
            "description": doc.get("description"),
            "activity": doc["activity"],
            "prompt": doc.get("prompt"),
            "rules": doc.get("rules", []),
            "can_delete": False,
        }
    )

    # Who made it.
    circle = await db.circles.find_one({"_id": doc["circle_id"]}) if doc.get("circle_id") else None
    out["circle"] = {"id": str(circle["_id"]), "name": circle["name"]} if circle else None
    if doc.get("official"):
        out["creator"] = {"kind": "becoming", "name": "the Becoming team"}
    elif doc.get("created_by") and await visible_users(db, [doc["created_by"]], user["_id"]):
        person = (await person_cards(db, [doc["created_by"]], user["_id"]))[doc["created_by"]]
        out["creator"] = {"kind": "member", "name": person["name"], "username": person["username"]}
    else:
        out["creator"] = {"kind": "gone", "name": "a former member"}
    if doc.get("created_by") == user["_id"]:
        others = await db.challenge_participants.count_documents({"challenge_id": doc["_id"], "user_id": {"$ne": user["_id"]}})
        out["can_delete"] = others == 0

    # Everyone: how many take part, and how many of those who had started
    # by yesterday checked in yesterday.
    started = 0
    checked = 0
    async for p in db.challenge_participants.find({"challenge_id": doc["_id"]}):
        w = _window(parse_day(p["start_date"]), doc["days"], yesterday)
        if w["status"] == "active":
            started += 1
            if await db.challenge_checkins.find_one({"challenge_id": doc["_id"], "user_id": p["user_id"], "date": iso(yesterday)}):
                checked += 1
    out["checked_in_yesterday"] = round(100 * checked / started) if started else None
    out["today_count"] = await db.challenge_checkins.count_documents({"challenge_id": doc["_id"], "date": iso(today)})

    # Your days.
    if part:
        start = parse_day(part["start_date"])
        mine = {c["day"]: c async for c in db.challenge_checkins.find({"challenge_id": doc["_id"], "user_id": user["_id"]})}
        days = []
        for n in range(1, doc["days"] + 1):
            on = start + timedelta(days=n - 1)
            c = mine.get(n)
            if c and c.get("did_activity"):
                state = "done"
            elif on == today:
                state = "today"
            elif on < today:
                state = "checked" if c else "missed"
            else:
                state = "future"
            days.append({"day": n, "date": iso(on), "state": state})
        today_doc = mine.get(out["me"]["day"]) if out["me"]["day"] else None
        out["me"].update(
            {
                "reminders": part.get("reminders", True),
                "days": days,
                "missed": [d["day"] for d in days if d["state"] in ("missed", "checked")],
                "today_checkin": _checkin_out(today_doc) if today_doc else None,
            }
        )

    # Recent shared check-ins from people the viewer may see.
    rows = [
        c
        async for c in db.challenge_checkins.find({"challenge_id": doc["_id"], "shared": True}).sort("created_at", -1).limit(RECENT * 3)
    ]
    visible = await visible_users(db, [c["user_id"] for c in rows], user["_id"])
    rows = [c for c in rows if c["user_id"] in visible][:RECENT]
    people = await person_cards(db, [c["user_id"] for c in rows], user["_id"])
    out["recent"] = [
        {**_checkin_out(c), "person": people.get(c["user_id"]), "mine": c["user_id"] == user["_id"]} for c in rows if people.get(c["user_id"])
    ]
    return out


def _checkin_out(c: dict) -> dict:
    return {
        "id": str(c["_id"]),
        "day": c["day"],
        "text": c.get("text"),
        "did_activity": c.get("did_activity", False),
        "shared": c.get("shared", False),
        "upload_id": str(c["upload_id"]) if c.get("upload_id") else None,
        "created_at": _utc(c["created_at"]).isoformat(),
    }


@router.post("/{challenge_id}/join")
async def join_challenge(challenge_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    doc = await _load(db, challenge_id, user)
    if await _participant(db, doc, user):
        raise HTTPException(status_code=409, detail="You've already joined this challenge.")
    today = today_in(user.get("timezone"))
    if doc.get("start_date"):
        if _window(parse_day(doc["start_date"]), doc["days"], today)["status"] == "ended":
            raise HTTPException(status_code=409, detail="This challenge has ended.")
        start = doc["start_date"]
    else:
        start = iso(today)
    await _check_room(db, user)
    await db.challenge_participants.insert_one(
        {"challenge_id": doc["_id"], "user_id": user["_id"], "start_date": start, "reminders": True, "joined_at": datetime.now(timezone.utc)}
    )
    return await card(db, doc, user, await _participant(db, doc, user), today)


@router.post("/{challenge_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
async def leave_challenge(challenge_id: str, request: Request, user: CurrentUser):
    """Leaving takes your check-ins with you. Joining again starts afresh."""
    db = request.app.state.db
    doc = await _load(db, challenge_id, user)
    if not await _participant(db, doc, user):
        raise HTTPException(status_code=409, detail="You haven't joined this challenge.")
    await db.challenge_checkins.delete_many({"challenge_id": doc["_id"], "user_id": user["_id"]})
    await db.challenge_participants.delete_many({"challenge_id": doc["_id"], "user_id": user["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class Reminders(BaseModel):
    on: bool


@router.put("/{challenge_id}/reminders")
async def set_reminders(challenge_id: str, data: Reminders, request: Request, user: CurrentUser):
    """Saved for when reminders are sent (they aren't yet)."""
    db = request.app.state.db
    doc = await _load(db, challenge_id, user)
    if not await _participant(db, doc, user):
        raise HTTPException(status_code=409, detail="Join the challenge first.")
    await db.challenge_participants.update_one({"challenge_id": doc["_id"], "user_id": user["_id"]}, {"$set": {"reminders": data.on}})
    return {"reminders": data.on}


class CheckinInput(BaseModel):
    text: str | None = Field(default=None, max_length=500)
    did_activity: bool = False
    shared: bool = False
    upload_id: str | None = None

    @field_validator("text")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        return value or None


@router.post("/{challenge_id}/checkins")
async def check_in(challenge_id: str, data: CheckinInput, request: Request, user: CurrentUser):
    """Today's check-in. Sending it again the same day updates it."""
    db = request.app.state.db
    doc = await _load(db, challenge_id, user)
    part = await _participant(db, doc, user)
    if not part:
        raise HTTPException(status_code=409, detail="Join the challenge to check in.")
    today = today_in(user.get("timezone"))
    w = _window(parse_day(part["start_date"]), doc["days"], today)
    if w["status"] == "upcoming":
        raise HTTPException(status_code=409, detail="The challenge hasn't started yet.")
    if w["status"] == "ended":
        raise HTTPException(status_code=409, detail="This challenge has ended.")
    if not data.text and not data.did_activity:
        raise HTTPException(status_code=422, detail="Write a few words or tick that you did today's activity.")
    upload = await owned_upload(db, data.upload_id, user, "challenge")
    now = datetime.now(timezone.utc)
    await db.challenge_checkins.update_one(
        {"challenge_id": doc["_id"], "user_id": user["_id"], "day": w["day"]},
        {
            "$set": {
                "date": iso(today),
                "text": data.text,
                "did_activity": data.did_activity,
                "shared": data.shared,
                "upload_id": upload["_id"] if upload else None,
                "created_at": now,
            },
        },
        upsert=True,
    )
    saved = await db.challenge_checkins.find_one({"challenge_id": doc["_id"], "user_id": user["_id"], "day": w["day"]})
    done = await _done_days(db, doc["_id"], user["_id"])
    return {"checkin": _checkin_out(saved), "done": done, "completed": done >= required(doc["days"])}


@router.delete("/{challenge_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_challenge(challenge_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    doc = await _load(db, challenge_id, user)
    if doc.get("created_by") != user["_id"]:
        raise HTTPException(status_code=403, detail="Only the person who created this challenge can delete it.")
    if await db.challenge_participants.count_documents({"challenge_id": doc["_id"], "user_id": {"$ne": user["_id"]}}):
        raise HTTPException(status_code=409, detail="Other people have joined, so this challenge can't be deleted.")
    await db.challenge_checkins.delete_many({"challenge_id": doc["_id"]})
    await db.challenge_participants.delete_many({"challenge_id": doc["_id"]})
    await db.challenges.delete_many({"_id": doc["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def forget_creator(db, user_id) -> None:
    """On account deletion: challenges others take part in stay, without a
    name; ones nobody else joined go."""
    async for ch in db.challenges.find({"created_by": user_id}):
        others = await db.challenge_participants.count_documents({"challenge_id": ch["_id"], "user_id": {"$ne": user_id}})
        if others:
            await db.challenges.update_one({"_id": ch["_id"]}, {"$set": {"created_by": None}})
        else:
            await db.challenge_checkins.delete_many({"challenge_id": ch["_id"]})
            await db.challenge_participants.delete_many({"challenge_id": ch["_id"]})
            await db.challenges.delete_many({"_id": ch["_id"]})
