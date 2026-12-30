"""Private messages (Messages.html, NewMessage.html, ProfileChat*.html).

Only the two people in a conversation can read it. No admin, community admin
or moderator role can open one. When someone reports a conversation they pick
which messages to include, and only those are copied into the report.

New messages reach the other person straight away over the live connection
(routers/live.py, Step 46), with "typing…" and online dots. If that
connection is down, the app checks every few seconds while a chat is open and
every 30 seconds otherwise. Push alerts: _alert below.
"""

from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.routers import live
from app.routers.reports import REASONS
from app.routers.uploads import owned_upload
from app.services import push
from app.services.blocks import blocked_ids, is_blocked
from app.services.messaging import (
    DAILY_NEW_CHATS,
    REQUEST_MESSAGES,
    day_start,
    has_link,
    limits,
    new_account,
    reach,
    relation,
    sent_today,
    shared_circle_names,
    utc,
)
from app.services.owned import object_id
from app.services.people import find_member, following_ids, person_cards, visible_users
from app.services.circle_access import my_circle_ids

router = APIRouter(prefix="/api/messages", tags=["Messages"])

PAGE = 60
GONE = {"id": None, "name": "Becoming member", "username": None, "photo_id": None, "headline": None}
PREVIEW = 80


def _key(a, b) -> str:
    return "|".join(sorted([str(a), str(b)]))


def _preview(kind: str, body: str | None) -> str:
    if kind == "photo":
        return "Sent a photo" + (f": {body}" if body else "")
    if kind == "journey":
        return "Shared a journey"
    text = " ".join((body or "").split())
    return text if len(text) <= PREVIEW else text[: PREVIEW - 1].rstrip() + "…"


async def _mine(db, conversation_id: str, user: dict) -> tuple[dict, dict]:
    """The conversation and the viewer's row in it, or a 404."""
    convo = await db.conversations.find_one({"_id": object_id(conversation_id, "conversation"), "member_ids": user["_id"]})
    row = convo and await db.conversation_members.find_one({"conversation_id": convo["_id"], "user_id": user["_id"]})
    if not convo or not row or row.get("status") == "declined":
        raise HTTPException(status_code=404, detail="We couldn't find that conversation.")
    return convo, row


def _other_id(convo: dict, user_id):
    return next((m for m in convo["member_ids"] if m != user_id), user_id)


def message_out(m: dict, viewer_id) -> dict:
    out = {
        "id": str(m["_id"]),
        "kind": m["kind"],
        "body": m.get("body"),
        "mine": m["sender_id"] == viewer_id,
        "created_at": utc(m["created_at"]),
    }
    if m["kind"] == "photo":
        out["upload_id"] = str(m["upload_id"]) if m.get("upload_id") else None
    if m["kind"] == "journey":
        out["journey"] = m.get("journey")
    return out


def _team_label(convo: dict, viewer_id) -> str | None:
    """A conversation an admin started from the admin tools (Step 24)."""
    return "Becoming team" if convo.get("from_team") and convo.get("created_by") != viewer_id else None


async def _row_out(db, row: dict, convo: dict, card: dict | None, rel_label: str) -> dict:
    last = convo.get("last") or {}
    show_last = last and (not row.get("cleared_at") or utc(convo["last_at"]) > utc(row["cleared_at"]))
    return {
        "id": str(convo["_id"]),
        "person": card,
        "relation": _team_label(convo, row["user_id"]) or rel_label,
        "request": row.get("status") == "request",
        "pending": row.get("status") == "active" and convo.get("request_to") not in (None, row["user_id"]),
        "unread": row.get("unread", 0) + (1 if row.get("marked_unread") and not row.get("unread") else 0),
        "muted": row.get("muted", False),
        "pinned": row.get("pinned", False),
        "archived": row.get("archived", False),
        "last": {
            "preview": last.get("preview"),
            "mine": last.get("sender_id") == row["user_id"],
            "at": utc(convo["last_at"]),
        }
        if show_last
        else None,
        "last_at": utc(convo["last_at"]),
    }


async def _deliver(db, convo: dict, sender: dict, kind: str, body: str | None, extra: dict) -> dict:
    now = datetime.now(timezone.utc)
    doc = {"conversation_id": convo["_id"], "sender_id": sender["_id"], "kind": kind, "body": body, "created_at": now, **extra}
    doc["_id"] = (await db.messages.insert_one(doc)).inserted_id
    other = _other_id(convo, sender["_id"])
    their = await db.conversation_members.find_one({"conversation_id": convo["_id"], "user_id": other})
    reaches = bool(their) and their.get("status") != "declined"
    told = [sender["_id"], other] if reaches else [sender["_id"]]
    if reaches:
        await db.conversation_members.update_one(
            {"_id": their["_id"]}, {"$set": {"archived": False, "last_at": now}, "$inc": {"unread": 1}}
        )
    # Open chats hear first and fetch the message; inbox lists once it's all saved.
    await live.chat_changed(told, convo["_id"])
    preview = _preview(kind, body)
    await db.conversations.update_one(
        {"_id": convo["_id"]}, {"$set": {"last": {"sender_id": sender["_id"], "preview": preview, "kind": kind}, "last_at": now}}
    )
    # The sender's own copy comes back to the inbox; the other person's too,
    # unless they declined a request (then they never see it).
    await db.conversation_members.update_one(
        {"conversation_id": convo["_id"], "user_id": sender["_id"]},
        {"$set": {"archived": False, "read_at": now, "last_at": now, "marked_unread": False, "unread": 0}},
    )
    await live.chat_changed(told, convo["_id"], "inbox")
    if reaches:
        await _alert(db, convo, sender, their, preview, now)
    return doc


# Someone with the chat open asks for new messages every few seconds, which
# marks it read; if that happened this recently, they're reading it now.
READING = timedelta(seconds=20)


async def _alert(db, convo: dict, sender: dict, their: dict, preview: str, now: datetime) -> None:
    """A push to the other person's phones and computers (Settings →
    Messages), unless the chat is muted or they're looking at it."""
    if their.get("muted") or not push.configured():
        return
    read_at = their.get("read_at")
    if read_at is not None and (read_at if read_at.tzinfo else read_at.replace(tzinfo=timezone.utc)) > now - READING:
        return
    name = sender.get("name") or "Someone"
    count = (their.get("unread") or 0) + 1
    if their.get("status") == "request":
        title = f"{name} wants to message you"
    else:
        title = name if count == 1 else f"{name} · {count} new messages"
    await push.push(db, their["user_id"], "messages", title, preview, f"/messages/{convo['_id']}", tag=f"message:{convo['_id']}", now=now)


class Content(BaseModel):
    kind: Literal["text", "photo", "journey"] = "text"
    body: str | None = Field(default=None, max_length=2000)
    upload_id: str | None = None
    journey_id: str | None = None

    @field_validator("body")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


async def _check_content(db, data: Content, user: dict) -> dict:
    """Validates what's being sent; returns the extra fields to store."""
    if data.kind == "text" and not data.body:
        raise HTTPException(status_code=422, detail="Write a message first.")
    if has_link(data.body) and new_account(user):
        raise HTTPException(status_code=422, detail="New accounts can send links after their first day. Send it as text without the link for now.")
    if data.kind == "photo":
        upload = await owned_upload(db, data.upload_id, user, "message")
        return {"upload_id": upload["_id"]}
    if data.kind == "journey":
        journey = await db.journeys.find_one({"_id": object_id(data.journey_id, "journey"), "owner_id": user["_id"]})
        if not journey:
            raise HTTPException(status_code=404, detail="We couldn't find that journey.")
        total = await db.milestones.count_documents({"journey_id": journey["_id"]})
        done = await db.milestones.count_documents({"journey_id": journey["_id"], "completed_on": {"$ne": None}})
        meta = f"{done} of {total} milestones" if total else "No milestones yet"
        return {"journey": {"id": str(journey["_id"]), "title": journey["title"], "meta": meta, "public": journey.get("visibility") == "public"}}
    return {}


async def _check_cap(db, user: dict) -> None:
    left = (await limits(db, user["_id"]))["left"]
    if left <= 0:
        raise HTTPException(status_code=429, detail="You've sent 30 messages today, the daily limit. You can send more tomorrow.")


# Lists ---------------------------------------------------------------------


@router.get("/conversations")
async def list_conversations(
    request: Request,
    user: CurrentUser,
    filter: Literal["all", "unread", "partners", "circles", "requests", "archived"] = "all",
    q: str | None = None,
):
    db = request.app.state.db
    rows = [r async for r in db.conversation_members.find({"user_id": user["_id"], "status": {"$in": ["active", "request"]}})]
    convos = {c["_id"]: c async for c in db.conversations.find({"_id": {"$in": [r["conversation_id"] for r in rows]}})}
    blocked = await blocked_ids(db, user["_id"])
    pairs = []
    for r in rows:
        convo = convos.get(r["conversation_id"])
        if not convo or r["other_id"] in blocked:
            continue
        # "Deleted for me" hides it until something new arrives.
        if r.get("cleared_at") and utc(convo["last_at"]) <= utc(r["cleared_at"]):
            continue
        pairs.append((r, convo))
    cards = await person_cards(db, [r["other_id"] for r, _ in pairs], user["_id"])
    mine = await my_circle_ids(db, user["_id"])
    followed = await following_ids(db, user["_id"])
    partner_ids = set()
    async for p in db.partnerships.find({"user_ids": user["_id"], "status": "active"}):
        partner_ids.update(i for i in p["user_ids"] if i != user["_id"])
    circle_mates = set()
    if mine:
        async for m in db.circle_members.find({"circle_id": {"$in": list(mine)}, "status": {"$in": ["active", "muted"]}}):
            circle_mates.add(m["user_id"])

    out = []
    for r, convo in pairs:
        other = r["other_id"]
        card = cards.get(other) or GONE
        label = (
            "Partner"
            if other in partner_ids
            else "Same circle"
            if other in circle_mates
            else "Following"
            if other in followed
            else "Not connected"
        )
        out.append((await _row_out(db, r, convo, card, label), other))

    counts = {
        "all": sum(1 for o, _ in out if not o["archived"]),
        "unread": sum(1 for o, _ in out if o["unread"] and not o["archived"]),
        "requests": sum(1 for o, _ in out if o["request"]),
        "archived": sum(1 for o, _ in out if o["archived"]),
    }
    words = " ".join((q or "").split()).lower()
    shown = []
    for o, other in out:
        if filter == "archived":
            if not o["archived"]:
                continue
        elif o["archived"]:
            continue
        if filter == "unread" and not o["unread"]:
            continue
        if filter == "requests" and not o["request"]:
            continue
        if filter == "partners" and other not in partner_ids:
            continue
        if filter == "circles" and other not in circle_mates:
            continue
        if words and words not in o["person"]["name"].lower() and words not in (o["person"]["username"] or "").lower() and words not in (o["last"] or {}).get("preview", "").lower():
            continue
        shown.append(o)
    shown.sort(key=lambda o: (not o["pinned"], -o["last_at"].timestamp()))
    return {"conversations": shown, "counts": counts, "limits": await limits(db, user["_id"])}


@router.get("/unread-count")
async def unread_count(request: Request, user: CurrentUser):
    """Conversations with something new, for the message icon."""
    db = request.app.state.db
    blocked = await blocked_ids(db, user["_id"])
    count = 0
    async for r in db.conversation_members.find({"user_id": user["_id"], "status": {"$in": ["active", "request"]}, "archived": {"$ne": True}}):
        if r["other_id"] in blocked:
            continue
        if r.get("unread", 0) > 0 or r.get("marked_unread"):
            count += 1
    return {"count": count}


@router.get("/people")
async def people_to_message(request: Request, user: CurrentUser, q: str | None = None):
    """NewMessage.html: people to pick from, each marked "Can message",
    "Sends as a request" or not possible."""
    db = request.app.state.db
    words = " ".join((q or "").split())
    candidates: list = []
    if words:
        import re

        pattern = re.escape(words.lstrip("@"))
        async for u in db.users.find(
            {"$or": [{"name": {"$regex": pattern, "$options": "i"}}, {"username_lower": {"$regex": pattern.lower()}}], "deleted_at": None}
        ).limit(40):
            candidates.append(u["_id"])
    else:
        candidates = list(await following_ids(db, user["_id"]))
        mine = await my_circle_ids(db, user["_id"])
        if mine:
            async for m in db.circle_members.find({"circle_id": {"$in": list(mine)}, "status": {"$in": ["active", "muted"]}}).limit(60):
                candidates.append(m["user_id"])
    candidates = [c for c in dict.fromkeys(candidates) if c != user["_id"]]
    shown = await visible_users(db, candidates, user["_id"])
    ids = [c for c in candidates if c in shown][:20]
    cards = await person_cards(db, ids, user["_id"])
    users = {u["_id"]: u async for u in db.users.find({"_id": {"$in": ids}})}
    out = []
    for uid in ids:
        if uid not in cards:
            continue
        r = await reach(db, user, users[uid])
        rel = await relation(db, user["_id"], uid)
        names = await shared_circle_names(db, rel["shared_circles"])
        line = names[0] if names else rel["label"]
        out.append({"person": cards[uid], "mode": r["mode"], "reason": r["reason"], "line": line})
    return out


@router.get("/reach/{username}")
async def can_message(username: str, request: Request, user: CurrentUser):
    """For the Message button on a profile: direct, request or closed, plus
    the existing conversation if there is one."""
    db = request.app.state.db
    member = await find_member(db, username)
    if not member or await is_blocked(db, user["_id"], member["_id"]):
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    convo = await db.conversations.find_one({"key": _key(user["_id"], member["_id"])})
    row = convo and await db.conversation_members.find_one({"conversation_id": convo["_id"], "user_id": user["_id"]})
    result = await reach(db, user, member)
    if row and row.get("status") != "declined":
        return {"mode": "direct", "reason": None, "conversation_id": str(convo["_id"])}
    return {**result, "conversation_id": None}


# Starting and reading ------------------------------------------------------


class NewConversation(Content):
    username: str = Field(min_length=1, max_length=40)


@router.post("/conversations", status_code=status.HTTP_201_CREATED)
async def start_conversation(data: NewConversation, request: Request, user: CurrentUser):
    """Sends a first message, or adds to the conversation you already have."""
    db = request.app.state.db
    member = await find_member(db, data.username)
    if not member or member["_id"] == user["_id"] or await is_blocked(db, user["_id"], member["_id"]):
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    existing = await db.conversations.find_one({"key": _key(user["_id"], member["_id"])})
    if existing:
        row = await db.conversation_members.find_one({"conversation_id": existing["_id"], "user_id": user["_id"]})
        if row and row.get("status") != "declined":
            msg = await send_message(str(existing["_id"]), data, request, user)
            return {"conversation_id": str(existing["_id"]), "message": msg}

    visible = await visible_users(db, [member["_id"]], user["_id"])
    result = await reach(db, user, member)
    if member["_id"] not in visible and result["mode"] != "direct":
        raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
    if result["mode"] == "closed":
        raise HTTPException(status_code=403, detail=result["reason"])
    await _check_cap(db, user)
    started = await db.conversations.count_documents({"created_by": user["_id"], "created_at": {"$gte": day_start()}})
    if started >= DAILY_NEW_CHATS:
        raise HTTPException(status_code=429, detail="You've started 10 new conversations today. You can start more tomorrow.")
    extra = await _check_content(db, data, user)

    now = datetime.now(timezone.utc)
    request_to = member["_id"] if result["mode"] == "request" else None
    if existing:  # They declined an earlier request; it stays declined for them.
        convo = existing
    else:
        convo = {
            "key": _key(user["_id"], member["_id"]),
            "member_ids": [user["_id"], member["_id"]],
            "created_by": user["_id"],
            "created_at": now,
            "last_at": now,
            "request_to": request_to,
        }
        convo["_id"] = (await db.conversations.insert_one(convo)).inserted_id
        await db.conversation_members.insert_one(
            {"conversation_id": convo["_id"], "user_id": user["_id"], "other_id": member["_id"], "status": "active", "unread": 0, "last_at": now}
        )
        await db.conversation_members.insert_one(
            {
                "conversation_id": convo["_id"],
                "user_id": member["_id"],
                "other_id": user["_id"],
                "status": "request" if request_to else "active",
                "unread": 0,
                "last_at": now,
            }
        )
    msg = await _deliver(db, convo, user, data.kind, data.body, extra)
    return {"conversation_id": str(convo["_id"]), "message": message_out(msg, user["_id"])}


@router.get("/conversations/{conversation_id}")
async def open_conversation(conversation_id: str, request: Request, user: CurrentUser, before: str | None = None):
    """The header, side panel and latest messages. Opening it marks it read."""
    db = request.app.state.db
    convo, row = await _mine(db, conversation_id, user)
    other_id = _other_id(convo, user["_id"])
    other = await db.users.find_one({"_id": other_id})
    blocked = await is_blocked(db, user["_id"], other_id)
    card = None
    if other and not other.get("deleted_at") and not blocked:
        card = (await person_cards(db, [other_id], user["_id"])).get(other_id)
    if card is None:
        card = GONE
    rel = await relation(db, user["_id"], other_id)
    flt: dict = {"conversation_id": convo["_id"]}
    if row.get("cleared_at"):
        flt["created_at"] = {"$gt": utc(row["cleared_at"])}
    if before:
        stamp = datetime.fromisoformat(before.replace("Z", "+00:00"))
        flt["created_at"] = {**flt.get("created_at", {}), "$lt": stamp} if isinstance(flt.get("created_at"), dict) else {"$lt": stamp}
    found = [m async for m in db.messages.find(flt).sort("created_at", -1).limit(PAGE + 1)]
    more = len(found) > PAGE
    found = list(reversed(found[:PAGE]))
    now = datetime.now(timezone.utc)
    if not before:
        await db.conversation_members.update_one({"_id": row["_id"]}, {"$set": {"unread": 0, "marked_unread": False, "read_at": now}})
        if row.get("unread"):
            await live.chat_changed([other_id], convo["_id"], "read")
    theirs = await db.conversation_members.find_one({"conversation_id": convo["_id"], "user_id": other_id}) or {}
    first_sender = convo.get("created_by")
    return {
        "id": str(convo["_id"]),
        "person": card,
        "relation": _team_label(convo, user["_id"]) or rel["label"],
        "shared_circles": await shared_circle_names(db, rel["shared_circles"]),
        "request": row.get("status") == "request",
        # You sent a request they haven't accepted yet.
        "pending": theirs.get("status") == "request",
        "pending_left": max(0, REQUEST_MESSAGES - await db.messages.count_documents({"conversation_id": convo["_id"], "sender_id": user["_id"]}))
        if theirs.get("status") == "request"
        else None,
        "started_by_me": first_sender == user["_id"],
        "can_send": card["id"] is not None and row.get("status") == "active",
        "muted": row.get("muted", False),
        "pinned": row.get("pinned", False),
        "archived": row.get("archived", False),
        "their_read_at": utc(theirs.get("read_at")) if theirs.get("status") == "active" else None,
        "messages": [message_out(m, user["_id"]) for m in found],
        "more": more,
        "server_time": now,
        "limits": await limits(db, user["_id"]),
    }


@router.get("/conversations/{conversation_id}/new")
async def new_messages(conversation_id: str, request: Request, user: CurrentUser, after: str):
    """Polling: messages after a time, and when the other person last read."""
    db = request.app.state.db
    convo, row = await _mine(db, conversation_id, user)
    stamp = datetime.fromisoformat(after.replace("Z", "+00:00"))
    if row.get("cleared_at") and utc(row["cleared_at"]) > stamp:
        stamp = utc(row["cleared_at"])
    found = [m async for m in db.messages.find({"conversation_id": convo["_id"], "created_at": {"$gt": stamp}}).sort("created_at", 1).limit(PAGE)]
    now = datetime.now(timezone.utc)
    other_id = _other_id(convo, user["_id"])
    if found or row.get("unread"):
        await db.conversation_members.update_one({"_id": row["_id"]}, {"$set": {"unread": 0, "marked_unread": False, "read_at": now}})
        if any(m["sender_id"] != user["_id"] for m in found) or row.get("unread"):
            await live.chat_changed([other_id], convo["_id"], "read")
    theirs = await db.conversation_members.find_one({"conversation_id": convo["_id"], "user_id": other_id}) or {}
    return {
        "messages": [message_out(m, user["_id"]) for m in found],
        "their_read_at": utc(theirs.get("read_at")) if theirs.get("status") == "active" else None,
        "pending": theirs.get("status") == "request",
    }


@router.post("/conversations/{conversation_id}/messages", status_code=status.HTTP_201_CREATED)
async def send_message(conversation_id: str, data: Content, request: Request, user: CurrentUser):
    db = request.app.state.db
    convo, row = await _mine(db, conversation_id, user)
    if row.get("status") == "request":
        raise HTTPException(status_code=409, detail="Accept the request to reply.")
    other_id = _other_id(convo, user["_id"])
    other = await db.users.find_one({"_id": other_id})
    if not other or other.get("deleted_at") or await is_blocked(db, user["_id"], other_id):
        raise HTTPException(status_code=403, detail="You can't send messages in this conversation.")
    theirs = await db.conversation_members.find_one({"conversation_id": convo["_id"], "user_id": other_id}) or {}
    if theirs.get("status") == "request":
        sent = await db.messages.count_documents({"conversation_id": convo["_id"], "sender_id": user["_id"]})
        if sent >= REQUEST_MESSAGES:
            raise HTTPException(status_code=429, detail="Wait for them to accept your request before sending more.")
    await _check_cap(db, user)
    extra = await _check_content(db, data, user)
    msg = await _deliver(db, convo, user, data.kind, data.body, extra)
    return message_out(msg, user["_id"])


# Requests --------------------------------------------------------------------


@router.post("/conversations/{conversation_id}/accept")
async def accept_request(conversation_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    convo, row = await _mine(db, conversation_id, user)
    if row.get("status") != "request":
        return {"status": "active"}
    await db.conversation_members.update_one({"_id": row["_id"]}, {"$set": {"status": "active"}})
    await db.conversations.update_one({"_id": convo["_id"]}, {"$set": {"request_to": None}})
    other_id = _other_id(convo, user["_id"])
    await live.chat_changed([other_id], convo["_id"])
    await live.chat_changed([other_id], convo["_id"], "inbox")
    for person in (user["_id"], other_id):
        await live.refresh_presence(db, person)
    return {"status": "active"}


@router.post("/conversations/{conversation_id}/decline")
async def decline_request(conversation_id: str, request: Request, user: CurrentUser):
    """The sender isn't told. Their later messages never reach you."""
    db = request.app.state.db
    convo, row = await _mine(db, conversation_id, user)
    if row.get("status") != "request":
        raise HTTPException(status_code=409, detail="This conversation isn't a request.")
    await db.conversation_members.update_one({"_id": row["_id"]}, {"$set": {"status": "declined", "unread": 0}})
    return {"status": "declined"}


# Managing chats --------------------------------------------------------------


class ChatState(BaseModel):
    archived: bool | None = None
    muted: bool | None = None
    pinned: bool | None = None
    unread: bool | None = None


def _state_update(data: ChatState) -> dict:
    changes = {k: v for k, v in data.model_dump().items() if v is not None and k != "unread"}
    if data.unread is True:
        changes["marked_unread"] = True
    if data.unread is False:
        changes.update({"marked_unread": False, "unread": 0, "read_at": datetime.now(timezone.utc)})
    return changes


@router.put("/conversations/{conversation_id}/state")
async def set_state(conversation_id: str, data: ChatState, request: Request, user: CurrentUser):
    db = request.app.state.db
    _, row = await _mine(db, conversation_id, user)
    changes = _state_update(data)
    if changes:
        await db.conversation_members.update_one({"_id": row["_id"]}, {"$set": changes})
    fresh = await db.conversation_members.find_one({"_id": row["_id"]})
    return {k: fresh.get(k, False) for k in ("archived", "muted", "pinned")}


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_for_me(conversation_id: str, request: Request, user: CurrentUser):
    """Clears it from your inbox. The other person keeps their copy."""
    db = request.app.state.db
    _, row = await _mine(db, conversation_id, user)
    now = datetime.now(timezone.utc)
    await db.conversation_members.update_one(
        {"_id": row["_id"]}, {"$set": {"cleared_at": now, "unread": 0, "marked_unread": False, "archived": False, "pinned": False}}
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class Bulk(BaseModel):
    ids: list[str] = Field(min_length=1, max_length=100)
    action: Literal["read", "unread", "archive", "unarchive", "mute", "unmute", "delete"]


@router.post("/conversations/bulk")
async def bulk(data: Bulk, request: Request, user: CurrentUser):
    """MessagesSelect.html: the same change to several chats at once."""
    db = request.app.state.db
    now = datetime.now(timezone.utc)
    updates = {
        "read": {"unread": 0, "marked_unread": False, "read_at": now},
        "unread": {"marked_unread": True},
        "archive": {"archived": True},
        "unarchive": {"archived": False},
        "mute": {"muted": True},
        "unmute": {"muted": False},
        "delete": {"cleared_at": now, "unread": 0, "marked_unread": False, "archived": False, "pinned": False},
    }[data.action]
    done = 0
    for raw in dict.fromkeys(data.ids):
        try:
            _, row = await _mine(db, raw, user)
        except HTTPException:
            continue
        await db.conversation_members.update_one({"_id": row["_id"]}, {"$set": updates})
        done += 1
    return {"changed": done}


# Reporting -------------------------------------------------------------------


class ConversationReport(BaseModel):
    reason: Literal["spam", "harassment", "hate", "false_info", "fake_account", "self_harm", "other"]
    details: str | None = Field(default=None, max_length=500)
    message_ids: list[str] = Field(default_factory=list, max_length=20)
    block: bool = False

    @field_validator("details")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


@router.get("/conversations/{conversation_id}/reportable")
async def reportable(conversation_id: str, request: Request, user: CurrentUser):
    """The other person's recent messages, to choose from when reporting."""
    db = request.app.state.db
    convo, row = await _mine(db, conversation_id, user)
    other_id = _other_id(convo, user["_id"])
    found = [m async for m in db.messages.find({"conversation_id": convo["_id"], "sender_id": other_id}).sort("created_at", -1).limit(20)]
    return [message_out(m, user["_id"]) for m in found]


@router.post("/conversations/{conversation_id}/report", status_code=status.HTTP_201_CREATED)
async def report_conversation(conversation_id: str, data: ConversationReport, request: Request, user: CurrentUser):
    """Only the messages the reporter picks are copied into the report, for
    the Becoming team. Nothing else in the conversation is shared."""
    db = request.app.state.db
    convo, row = await _mine(db, conversation_id, user)
    other_id = _other_id(convo, user["_id"])
    picked = []
    ids = [object_id(i, "message") for i in data.message_ids]
    if ids:
        async for m in db.messages.find({"_id": {"$in": ids}, "conversation_id": convo["_id"], "sender_id": other_id}):
            picked.append({"kind": m["kind"], "body": m.get("body"), "sent_at": m["created_at"]})
    now = datetime.now(timezone.utc)
    await db.reports.insert_one(
        {
            "reporter_id": user["_id"],
            "target_type": "conversation",
            "target_id": convo["_id"],
            "target_user_id": other_id,
            "circle_id": None,
            "reason": data.reason,
            "details": data.details,
            "messages": picked,
            "status": "open",
            "created_at": now,
        }
    )
    if data.block:
        from app.routers.follows import block_member

        await block_member(db, user, other_id)
    if row.get("status") == "request":
        await db.conversation_members.update_one({"_id": row["_id"]}, {"$set": {"status": "declined", "unread": 0}})
    return {"message": "Thanks for telling us. The Becoming team will review the messages you chose. They won't tell them who reported it.", "reason_label": REASONS[data.reason]}

