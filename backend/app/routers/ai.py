"""Becoming AI: the companion chat (screens/09-becoming-ai, AI-BRIEF.md).

- Off until the member agrees (AIIntro), with each area of the app switched
  on separately. Private messages are never used.
- The model only sees a fresh summary of the areas allowed (services/ai_context)
  and never touches the database. It can suggest goals, habits and tasks; the
  member reviews each one and the app creates it through the normal endpoints.
- A per-person daily limit protects the shared (free) allowance. Failed
  answers don't count, and the member's message is kept so they can retry.
"""

import asyncio
import re
import uuid
from datetime import date, datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from app.config import settings
from app.deps import CurrentUser
from app.services import ai
from app.routers.ai_memory import SECTION_KEYS, remember
from app.services.ai_context import DEFAULT_PERMISSIONS, PERMISSIONS, build
from app.services.days import Today, iso
from app.services.owned import object_id
from app.services.rate_limit import rate_limit

router = APIRouter(prefix="/api/ai", tags=["Becoming AI"])

HISTORY_SENT = 12
# "[J1]", "(H2)", "[J1G2]": the model's private references, never shown.
REF_IN_TEXT = re.compile(r"\s*[\[(](?:[JHTLC]\d+(?:G\d+)?)(?:\s*,\s*[JHTLC]\d+(?:G\d+)?)*[\])]")
MAX_CONVERSATIONS = 200
MAX_MESSAGE = 2000
KINDS = ("goal", "habit", "task", "journey", "reflection")
burst = rate_limit("ai", 12, 60)

STARTERS = [
    {"text": "What should I focus on this month?", "uses": "journeys"},
    {"text": "Help me review my progress this week", "uses": "timeline"},
    {"text": "I've been struggling to keep my habits. What can I change?", "uses": "habits"},
    {"text": "I want to become more disciplined. Where do I start?", "uses": None},
]

REPLY_SCHEMA = {
    "type": "object",
    "properties": {
        "title": {"type": "string"},
        "reply": {"type": "string"},
        "based_on": {"type": "array", "items": {"type": "string"}},
        "suggestions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "kind": {"type": "string", "enum": list(KINDS)},
                    "title": {"type": "string"},
                    "detail": {"type": "string"},
                    "journey": {"type": "string"},
                    "deadline": {"type": "string"},
                    "frequency": {"type": "string", "enum": ["daily", "weekly"]},
                    "milestones": {"type": "array", "items": {"type": "string"}},
                },
                "required": ["kind", "title", "detail"],
            },
        },
        "remember": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "section": {"type": "string", "enum": SECTION_KEYS},
                    "text": {"type": "string"},
                    "told": {"type": "boolean"},
                },
                "required": ["section", "text", "told"],
            },
        },
    },
    "required": ["reply", "suggestions", "based_on"],
}


def _now():
    return datetime.now(timezone.utc)


# ---------- settings and consent ----------


async def ai_settings(db, user_id) -> dict:
    saved = await db.ai_settings.find_one({"user_id": user_id}) or {}
    return {
        "consented": bool(saved.get("consented_at")),
        "permissions": {**DEFAULT_PERMISSIONS, **(saved.get("permissions") or {})},
        "keep_history": saved.get("keep_history", True),
    }


class Permissions(BaseModel):
    journeys: bool = False
    habits: bool = False
    timeline: bool = False
    community: bool = False
    journal: bool = False
    vision: bool = False
    memory: bool = False


class SettingsInput(BaseModel):
    permissions: Permissions
    keep_history: bool = True


async def _save_settings(db, user_id, data: SettingsInput, consent: bool = False):
    values = {"permissions": data.permissions.model_dump(), "keep_history": data.keep_history, "updated_at": _now()}
    if consent:
        values["consented_at"] = _now()
    await db.ai_settings.update_one({"user_id": user_id}, {"$set": values, "$setOnInsert": {"user_id": user_id}}, upsert=True)


async def _usage(db, user_id, today: date) -> dict:
    doc = await db.ai_usage.find_one({"owner_id": user_id, "day": iso(today)}) or {}
    used = doc.get("messages", 0)
    return {"used": used, "limit": settings.AI_DAILY_MESSAGES, "left": max(0, settings.AI_DAILY_MESSAGES - used)}


@router.get("/status")
async def get_status(user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    mine = await ai_settings(db, user["_id"])
    ctx, usage, conversations, saved = await asyncio.gather(
        build(db, user, mine["permissions"], today) if mine["consented"] else _none(),
        _usage(db, user["_id"], today),
        db.ai_conversations.count_documents({"owner_id": user["_id"]}),
        db.ai_saved.count_documents({"owner_id": user["_id"]}),
    )
    return {
        **mine,
        "configured": ai.is_configured(),
        "free_tier": settings.AI_FREE_TIER,
        "first_name": (user.get("name") or "").split(" ")[0],
        "usage": usage,
        "using": ctx.using() if ctx else "",
        "starters": STARTERS,
        "conversations": conversations,
        "saved": saved,
    }


async def _none():
    return None


@router.post("/consent")
async def give_consent(data: SettingsInput, user: CurrentUser, request: Request):
    await _save_settings(request.app.state.db, user["_id"], data, consent=True)
    return await ai_settings(request.app.state.db, user["_id"])


@router.put("/settings")
async def update_settings(data: SettingsInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    current = await ai_settings(db, user["_id"])
    if not current["consented"]:
        raise HTTPException(status.HTTP_409_CONFLICT, "Turn on Becoming AI first.")
    await _save_settings(db, user["_id"], data)
    return await ai_settings(db, user["_id"])


@router.post("/turn-off", status_code=status.HTTP_204_NO_CONTENT)
async def turn_off(user: CurrentUser, request: Request):
    """Withdraw consent. Conversations and saved items stay until deleted."""
    await request.app.state.db.ai_settings.update_one({"user_id": user["_id"]}, {"$set": {"consented_at": None, "updated_at": _now()}})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _require_consent(db, user) -> dict:
    mine = await ai_settings(db, user["_id"])
    if not mine["consented"]:
        raise HTTPException(status.HTTP_409_CONFLICT, "Turn on Becoming AI first.")
    return mine


# ---------- conversations ----------


def _tidy_text(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("Write a message first.")
    return value


class MessageInput(BaseModel):
    text: str = Field(max_length=MAX_MESSAGE)

    @field_validator("text")
    @classmethod
    def tidy(cls, value: str) -> str:
        return _tidy_text(value)


def conversation_out(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "title": doc.get("title") or "New conversation",
        "created_at": doc["created_at"],
        "updated_at": doc.get("updated_at", doc["created_at"]),
        "added": doc.get("added", 0),
    }


def message_out(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "role": doc["role"],
        "text": REF_IN_TEXT.sub("", doc["text"]) if doc["role"] == "assistant" else doc["text"],
        "based_on": doc.get("based_on", []),
        "suggestions": doc.get("suggestions", []),
        "feedback": doc.get("feedback"),
        "remembered": doc.get("remembered", []),
        "created_at": doc["created_at"],
    }


async def _conversation(db, conversation_id: str, user) -> dict:
    doc = await db.ai_conversations.find_one({"_id": object_id(conversation_id), "owner_id": user["_id"]})
    if not doc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found.")
    return doc


async def _messages(db, conversation_id) -> list[dict]:
    return [m async for m in db.ai_messages.find({"conversation_id": conversation_id}).sort("created_at", 1)]


def _title_from(text: str) -> str:
    words = text.split()
    title = " ".join(words[:7])
    return (title[:60] + "…") if len(title) > 60 or len(words) > 7 else title


@router.get("/conversations")
async def list_conversations(user: CurrentUser, request: Request, q: str | None = None):
    flt = {"owner_id": user["_id"]}
    if q and q.strip():
        flt["title"] = {"$regex": re.escape(q.strip()[:60]), "$options": "i"}
    docs = [d async for d in request.app.state.db.ai_conversations.find(flt).sort("updated_at", -1).limit(MAX_CONVERSATIONS)]
    return {"conversations": [conversation_out(d) for d in docs]}


@router.post("/conversations", status_code=status.HTTP_201_CREATED)
async def start_conversation(data: MessageInput, user: CurrentUser, request: Request):
    """Saves the first message. The app then asks for the reply (POST .../reply)."""
    db = request.app.state.db
    mine = await _require_consent(db, user)
    if not mine["keep_history"]:
        # History off: only the conversation in progress is kept.
        old = [c["_id"] async for c in db.ai_conversations.find({"owner_id": user["_id"]})]
        if old:
            await db.ai_messages.delete_many({"conversation_id": {"$in": old}})
            await db.ai_conversations.delete_many({"_id": {"$in": old}})
    now = _now()
    conversation = {"owner_id": user["_id"], "title": _title_from(data.text), "created_at": now, "updated_at": now, "added": 0}
    result = await db.ai_conversations.insert_one(conversation)
    conversation["_id"] = result.inserted_id
    message = {"conversation_id": result.inserted_id, "owner_id": user["_id"], "role": "user", "text": data.text, "created_at": now}
    message["_id"] = (await db.ai_messages.insert_one(message)).inserted_id
    return {"conversation": conversation_out(conversation), "messages": [message_out(message)]}


@router.get("/conversations/{conversation_id}")
async def get_conversation(conversation_id: str, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    conversation, mine = await asyncio.gather(_conversation(db, conversation_id, user), ai_settings(db, user["_id"]))
    ctx, messages = await asyncio.gather(
        build(db, user, mine["permissions"], today) if mine["consented"] else _none(),
        _messages(db, conversation["_id"]),
    )
    return {
        "conversation": conversation_out(conversation),
        "messages": [message_out(m) for m in messages],
        "pending": bool(messages) and messages[-1]["role"] == "user",
        "using": ctx.using() if ctx else "",
        "journeys": ctx.journeys if ctx else [],
    }


@router.delete("/conversations/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_conversation(conversation_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    conversation = await _conversation(db, conversation_id, user)
    await db.ai_messages.delete_many({"conversation_id": conversation["_id"]})
    await db.ai_conversations.delete_many({"_id": conversation["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/conversations", status_code=status.HTTP_204_NO_CONTENT)
async def delete_all_conversations(user: CurrentUser, request: Request):
    db = request.app.state.db
    await db.ai_messages.delete_many({"owner_id": user["_id"]})
    await db.ai_conversations.delete_many({"owner_id": user["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/conversations/{conversation_id}/messages", dependencies=[Depends(burst)])
async def send_message(conversation_id: str, data: MessageInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    mine = await _require_consent(db, user)
    conversation = await _conversation(db, conversation_id, user)
    messages = await _messages(db, conversation["_id"])
    if messages and messages[-1]["role"] == "user":
        raise HTTPException(status.HTTP_409_CONFLICT, "Your last message hasn't had a reply yet. Try again first.")
    await _check_limit(db, user, today)
    message = {"conversation_id": conversation["_id"], "owner_id": user["_id"], "role": "user", "text": data.text, "created_at": _now()}
    message["_id"] = (await db.ai_messages.insert_one(message)).inserted_id
    await db.ai_conversations.update_one({"_id": conversation["_id"]}, {"$set": {"updated_at": message["created_at"]}})
    reply = await _answer(db, user, mine, conversation, [*messages, message], today)
    return {"messages": [message_out(message), message_out(reply)], "usage": await _usage(db, user["_id"], today)}


class ReplyInput(BaseModel):
    regenerate: bool = False


@router.post("/conversations/{conversation_id}/reply", dependencies=[Depends(burst)])
async def reply(conversation_id: str, data: ReplyInput, user: CurrentUser, today: Today, request: Request):
    """Answer the last unanswered message: after starting a conversation, after
    a failed answer ("Try again"), or to replace the last answer (Regenerate)."""
    db = request.app.state.db
    mine = await _require_consent(db, user)
    conversation = await _conversation(db, conversation_id, user)
    messages = await _messages(db, conversation["_id"])
    if data.regenerate and messages and messages[-1]["role"] == "assistant":
        last = messages.pop()
        if any(s.get("status") == "added" for s in last.get("suggestions", [])):
            raise HTTPException(status.HTTP_409_CONFLICT, "You've already added something from this answer, so it can't be replaced.")
    else:
        last = None
    if not messages or messages[-1]["role"] != "user":
        raise HTTPException(status.HTTP_409_CONFLICT, "There's nothing to answer.")
    await _check_limit(db, user, today)
    answer = await _answer(db, user, mine, conversation, messages, today)
    if last:
        await db.ai_messages.delete_many({"_id": last["_id"]})
    return {"message": message_out(answer), "usage": await _usage(db, user["_id"], today)}


@router.delete("/conversations/{conversation_id}/pending")
async def take_back(conversation_id: str, user: CurrentUser, request: Request):
    """"Edit message": remove the unanswered message and hand its text back."""
    db = request.app.state.db
    conversation = await _conversation(db, conversation_id, user)
    messages = await _messages(db, conversation["_id"])
    if not messages or messages[-1]["role"] != "user":
        raise HTTPException(status.HTTP_409_CONFLICT, "There's no unanswered message.")
    last = messages[-1]
    await db.ai_messages.delete_many({"_id": last["_id"]})
    if len(messages) == 1:
        await db.ai_conversations.delete_many({"_id": conversation["_id"]})
    return {"text": last["text"], "conversation_deleted": len(messages) == 1}


class FeedbackInput(BaseModel):
    feedback: Literal["helpful", "not_quite"] | None = None


@router.put("/messages/{message_id}/feedback")
async def give_feedback(message_id: str, data: FeedbackInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    message = await db.ai_messages.find_one({"_id": object_id(message_id), "owner_id": user["_id"], "role": "assistant"})
    if not message:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Message not found.")
    await db.ai_messages.update_one({"_id": message["_id"]}, {"$set": {"feedback": data.feedback}})
    return {"feedback": data.feedback}


# ---------- asking the model ----------

FAILED_CHAT = "Becoming AI couldn't finish that response. Your message is saved. Try again, and this won't count towards your limit."
FAILED = "Becoming AI couldn't finish that. Try again, and this won't count towards your limit."


async def call_model(system: str, messages: list[dict], schema: dict, *, failed: str = FAILED, temperature: float = 0.7) -> dict:
    """Ask the model, turning its problems into answers the app can show."""
    try:
        return await ai.generate(system, messages, schema=schema, temperature=temperature)
    except ai.AINotConfigured:
        raise HTTPException(status.HTTP_501_NOT_IMPLEMENTED, "Becoming AI isn't set up yet.")
    except ai.AIResting:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Becoming AI is resting. Too many people are using it right now. Try again in a few minutes.")
    except ai.AIError:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, failed)


async def record_use(db, user_id, today: date) -> None:
    """Only answers that worked count towards the daily limit."""
    await db.ai_usage.update_one(
        {"owner_id": user_id, "day": iso(today)},
        {"$inc": {"messages": 1}, "$setOnInsert": {"owner_id": user_id, "day": iso(today)}},
        upsert=True,
    )


async def _check_limit(db, user, today: date):
    usage = await _usage(db, user["_id"], today)
    if usage["left"] <= 0:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"You've used today's {usage['limit']} messages. Your limit resets at midnight.",
        )


SYSTEM = """You are Becoming AI, the personal growth companion inside Becoming, an app where people work towards who they want to become through journeys, goals, milestones, habits and reflection.

Today is {today}. You're talking with {name}.

How to answer:
- Be warm, thoughtful and practical. Talk like a supportive coach, not a robot. Use plain British English.
- Keep it short: usually under 160 words. Short paragraphs. You may use "- " bullet points and **bold** for a few key words. No headings, tables or emoji.
- Never shame anyone for missed habits or goals. Encourage the next small step.
- Ask one helpful follow-up question at the end when it moves things forward.
- You are not a doctor, therapist, lawyer or financial adviser. Don't give medical, psychological, legal or financial advice, and never guess sensitive things about the person (health, religion, sexuality, politics and so on). If someone seems to be in crisis or in danger, kindly encourage them to contact local emergency services or someone they trust, right away.
- You can't change anything in their account. Instead, offer suggestions they can review and add themselves.

What {name} has allowed you to see (each item has a reference in brackets):
{context}

Rules about this information:
- Only use what's listed above and what {name} tells you in this conversation. Never invent progress, numbers, habits or achievements.
- If something isn't listed, don't pretend to know it. If it would help, mention they can allow more in AI settings.
- In "based_on", list only the references (like J1 or H2) you actually relied on. Use an empty list if none.
- Never write the references themselves (like [J1] or H2) in your reply. Name things in plain words instead.

Suggestions:
- Add 0 to 3 suggestions only when a concrete next step would genuinely help. Many answers need none.
- kind is one of: goal (something to achieve by a date), habit (something to repeat), task (a one-off action), journey (a bigger direction worth a new journey), reflection (a question or idea to think about).
- title: specific and realistic, under 70 characters. detail: one sentence on why it fits them, under 150 characters.
- For goals, habits and tasks that belong to one of their journeys, put that journey's reference (like J1) in "journey".
- For goals you may add a realistic "deadline" (YYYY-MM-DD, after today) and up to 3 short "milestones". For habits, set "frequency" to daily or weekly.
- Never suggest something they already have.

Remembering:
{remember_rule}

"title" is a 2 to 5 word name for this conversation."""

REMEMBER_ON = """- In "remember", list up to 3 new things worth remembering about {name}'s growth from their latest message. Usually there are none.
- section is one of: becoming (who they want to become), priorities, interests, focus (what they're working on now), preferences (how they like guidance or plans), patterns (what helps or gets in their way).
- text: short, under 100 characters, without their name, like "Wants to become a frontend developer" or "Prefers short, practical steps".
- told: true only if they said it directly. If it's your own guess, set told to false: it will be shown as an unconfirmed observation.
- Never remember health, religion, sexuality, politics, family or relationship details, money amounts, or anything sensitive. Don't repeat anything already in the information above."""

REMEMBER_OFF = '- {name} has turned memory off. Leave "remember" empty.'



def _clean_date(value, today: date) -> str | None:
    if not isinstance(value, str):
        return None
    try:
        day = date.fromisoformat(value.strip()[:10])
    except ValueError:
        return None
    return iso(day) if day > today else None


def _clean_suggestions(raw, ctx, today: date) -> list[dict]:
    out = []
    for item in (raw or [])[:3]:
        if not isinstance(item, dict) or item.get("kind") not in KINDS:
            continue
        title = " ".join(str(item.get("title") or "").split())[:80]
        if len(title) < 2:
            continue
        suggestion = {
            "id": uuid.uuid4().hex[:10],
            "kind": item["kind"],
            "title": title,
            "detail": " ".join(str(item.get("detail") or "").split())[:200],
            "status": "new",
        }
        ref = str(item.get("journey") or "").strip().strip("[]")
        known = ctx.items.get(ref)
        if known and known["kind"] == "journey":
            suggestion["journey_id"] = known["id"]
            suggestion["journey_title"] = known["label"].split(" · ")[0]
        if item["kind"] == "goal":
            suggestion["deadline"] = _clean_date(item.get("deadline"), today)
            milestones = [" ".join(str(m).split())[:120] for m in (item.get("milestones") or []) if str(m).strip()]
            suggestion["milestones"] = milestones[:3]
        if item["kind"] == "habit":
            suggestion["frequency"] = item.get("frequency") if item.get("frequency") in ("daily", "weekly") else "daily"
        out.append(suggestion)
    return out


async def _answer(db, user, mine: dict, conversation: dict, messages: list[dict], today: date) -> dict:
    ctx = await build(db, user, mine["permissions"], today)
    name = (user.get("name") or "there").split(" ")[0]
    memory_on = bool(mine["permissions"].get("memory"))
    rule = (REMEMBER_ON if memory_on else REMEMBER_OFF).format(name=name)
    system = SYSTEM.format(today=f"{today:%A} {iso(today)}", name=name, context=ctx.text(), remember_rule=rule)
    history = [{"role": m["role"], "text": m["text"]} for m in messages[-HISTORY_SENT:]]
    result = await call_model(system, history, REPLY_SCHEMA, failed=FAILED_CHAT)

    text = REF_IN_TEXT.sub("", str(result.get("reply") or "")).strip()
    if not text:
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, FAILED_CHAT)
    based_on, seen = [], set()
    for ref in result.get("based_on") or []:
        item = ctx.items.get(str(ref).strip().strip("[]"))
        if item and item["label"] not in seen:
            seen.add(item["label"])
            based_on.append({"label": item["label"], "kind": item["kind"]})
    remembered = []
    if memory_on:
        origin = {"label": f"You told me in \"{conversation.get('title') or 'a conversation'}\"", "conversation_id": str(conversation["_id"])}
        added = await remember(db, user["_id"], result.get("remember") or [], origin)
        remembered = [{"id": str(m["_id"]), "text": m["text"], "source": m["source"]} for m in added]
    now = _now()
    doc = {
        "remembered": remembered,
        "conversation_id": conversation["_id"],
        "owner_id": user["_id"],
        "role": "assistant",
        "text": text[:6000],
        "based_on": based_on[:4],
        "suggestions": _clean_suggestions(result.get("suggestions"), ctx, today),
        "created_at": now,
    }
    doc["_id"] = (await db.ai_messages.insert_one(doc)).inserted_id
    updates = {"updated_at": now}
    first_answer = not any(m["role"] == "assistant" for m in messages)
    title = " ".join(str(result.get("title") or "").split())[:60]
    if first_answer and len(title) >= 3:
        updates["title"] = title
    await db.ai_conversations.update_one({"_id": conversation["_id"]}, {"$set": updates})
    await record_use(db, user["_id"], today)
    return doc


# ---------- suggestions and saved recommendations ----------


async def _suggestion(db, message_id: str, suggestion_id: str, user) -> tuple[dict, dict]:
    message = await db.ai_messages.find_one({"_id": object_id(message_id), "owner_id": user["_id"], "role": "assistant"})
    found = next((s for s in (message or {}).get("suggestions", []) if s["id"] == suggestion_id), None)
    if not found:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Suggestion not found.")
    return message, found


async def _set_suggestion(db, message: dict, suggestion_id: str, **values):
    suggestions = [{**s, **values} if s["id"] == suggestion_id else s for s in message["suggestions"]]
    await db.ai_messages.update_one({"_id": message["_id"]}, {"$set": {"suggestions": suggestions}})


def saved_out(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "kind": doc["kind"],
        "title": doc["title"],
        "detail": doc.get("detail"),
        "suggestion": doc.get("suggestion", {}),
        "source_title": doc.get("source_title"),
        "conversation_id": str(doc["conversation_id"]) if doc.get("conversation_id") else None,
        "status": doc.get("status", "saved"),
        "created_at": doc["created_at"],
    }


@router.post("/messages/{message_id}/suggestions/{suggestion_id}/save", status_code=status.HTTP_201_CREATED)
async def save_suggestion(message_id: str, suggestion_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    message, found = await _suggestion(db, message_id, suggestion_id, user)
    existing = await db.ai_saved.find_one({"owner_id": user["_id"], "message_id": message["_id"], "suggestion_id": suggestion_id})
    if existing:
        return saved_out(existing)
    conversation = await db.ai_conversations.find_one({"_id": message["conversation_id"]}) or {}
    doc = {
        "owner_id": user["_id"],
        "kind": found["kind"],
        "title": found["title"],
        "detail": found.get("detail"),
        "suggestion": {k: v for k, v in found.items() if k not in ("status", "added_id")},
        "message_id": message["_id"],
        "suggestion_id": suggestion_id,
        "conversation_id": message["conversation_id"],
        "source_title": conversation.get("title"),
        "status": "added" if found.get("status") == "added" else "saved",
        "created_at": _now(),
    }
    doc["_id"] = (await db.ai_saved.insert_one(doc)).inserted_id
    if found.get("status") != "added":
        await _set_suggestion(db, message, suggestion_id, status="saved")
    return saved_out(doc)


@router.post("/messages/{message_id}/suggestions/{suggestion_id}/dismiss")
async def dismiss_suggestion(message_id: str, suggestion_id: str, user: CurrentUser, request: Request):
    """"That's not it": hide the suggestion."""
    db = request.app.state.db
    message, found = await _suggestion(db, message_id, suggestion_id, user)
    if found.get("status") == "added":
        raise HTTPException(status.HTTP_409_CONFLICT, "You've already added this.")
    await _set_suggestion(db, message, suggestion_id, status="dismissed")
    return {"status": "dismissed"}


ADDED_IN = {"goal": "goals", "habit": "habits", "task": "tasks", "journey": "journeys"}


class AddedInput(BaseModel):
    message_id: str | None = None
    suggestion_id: str | None = None
    saved_id: str | None = None
    review_id: str | None = None
    kind: Literal["goal", "habit", "task", "journey"]
    object_id: str


@router.post("/suggestions/added")
async def mark_added(data: AddedInput, user: CurrentUser, request: Request):
    """After the member confirmed the preview and the app created the item."""
    db = request.app.state.db
    created = await db[ADDED_IN[data.kind]].find_one({"_id": object_id(data.object_id), "owner_id": user["_id"]})
    if not created:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find what was added.")
    message = suggestion_id = None
    if data.saved_id:
        saved = await db.ai_saved.find_one({"_id": object_id(data.saved_id), "owner_id": user["_id"]})
        if not saved:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Saved recommendation not found.")
        await db.ai_saved.update_one({"_id": saved["_id"]}, {"$set": {"status": "added", "added_kind": data.kind, "added_id": created["_id"]}})
        if saved.get("message_id"):
            message = await db.ai_messages.find_one({"_id": saved["message_id"], "owner_id": user["_id"]})
            suggestion_id = saved.get("suggestion_id")
        if saved.get("review_id"):
            await _set_review_step(db, saved["review_id"], user, saved.get("suggestion_id"), status="added", added_id=str(created["_id"]))
    elif data.review_id and data.suggestion_id:
        # A step from a growth review (ai_reviews).
        review_id = object_id(data.review_id)
        await _set_review_step(db, review_id, user, data.suggestion_id, status="added", added_id=str(created["_id"]))
        await db.ai_saved.update_many(
            {"owner_id": user["_id"], "review_id": review_id, "suggestion_id": data.suggestion_id},
            {"$set": {"status": "added", "added_kind": data.kind, "added_id": created["_id"]}},
        )
    elif data.message_id and data.suggestion_id:
        message, found = await _suggestion(db, data.message_id, data.suggestion_id, user)
        if found.get("status") == "added":
            # Already recorded (a double tap): don't count it twice.
            return {"status": "added", "kind": found.get("added_kind", data.kind), "id": found.get("added_id")}
        suggestion_id = data.suggestion_id
        await db.ai_saved.update_many(
            {"owner_id": user["_id"], "message_id": message["_id"], "suggestion_id": suggestion_id},
            {"$set": {"status": "added", "added_kind": data.kind, "added_id": created["_id"]}},
        )
    else:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Say which suggestion was added.")
    if message and suggestion_id and any(s["id"] == suggestion_id and s.get("status") != "added" for s in message.get("suggestions", [])):
        await _set_suggestion(db, message, suggestion_id, status="added", added_id=str(created["_id"]), added_kind=data.kind)
        await db.ai_conversations.update_one({"_id": message["conversation_id"]}, {"$inc": {"added": 1}})
    return {"status": "added", "kind": data.kind, "id": str(created["_id"])}


async def _set_review_step(db, review_id, user, step_id: str | None, only_if: str | None = None, **values) -> None:
    review = await db.ai_reviews.find_one({"_id": review_id, "owner_id": user["_id"]})
    if not review or not step_id:
        return
    steps = [{**s, **values} if s["id"] == step_id and (only_if is None or s.get("status") == only_if) else s for s in review.get("steps", [])]
    await db.ai_reviews.update_one({"_id": review["_id"]}, {"$set": {"steps": steps}})


@router.get("/saved")
async def list_saved(user: CurrentUser, request: Request):
    docs = [d async for d in request.app.state.db.ai_saved.find({"owner_id": user["_id"]}).sort("created_at", -1).limit(200)]
    return {"saved": [saved_out(d) for d in docs]}


@router.delete("/saved/{saved_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_saved(saved_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    saved = await db.ai_saved.find_one({"_id": object_id(saved_id), "owner_id": user["_id"]})
    if not saved:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Saved recommendation not found.")
    await db.ai_saved.delete_many({"_id": saved["_id"]})
    if saved.get("message_id") and saved.get("status") != "added":
        message = await db.ai_messages.find_one({"_id": saved["message_id"]})
        if message and any(s["id"] == saved.get("suggestion_id") and s.get("status") == "saved" for s in message.get("suggestions", [])):
            await _set_suggestion(db, message, saved["suggestion_id"], status="new")
    if saved.get("review_id") and saved.get("status") != "added":
        await _set_review_step(db, saved["review_id"], user, saved.get("suggestion_id"), only_if="saved", status="new")
    return Response(status_code=status.HTTP_204_NO_CONTENT)
