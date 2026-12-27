"""Personal Growth Memory: "What Becoming AI knows about me" (AIMemory.html,
AI-BRIEF.md section 4).

Three kinds of memory, always labelled:
- "you": something the member told Becoming AI or added here.
- "activity": drawn from the areas they allowed (journeys, habits, profile).
  Kept in step with the app on each visit; editing one makes it the member's own.
- "ai": an observation the AI made. It stays unconfirmed, and is never used,
  until the member confirms it.

Every memory can be edited, switched off for recommendations, or deleted.
Deleted activity memories don't come back.
"""

import re
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.routers.habits import done_dates, scheduled_on
from app.services.days import Today
from app.services.owned import object_id
from app.services.progress import progress_by_journey

router = APIRouter(prefix="/api/ai/memory", tags=["Becoming AI"])

MAX_MEMORIES = 120
MAX_TEXT = 200

SECTIONS = [
    ("becoming", "Who I am becoming", "Shapes the direction of every suggestion"),
    ("priorities", "My development priorities", "Decides what to focus suggestions and reviews on"),
    ("interests", "My interests", "Keeps ideas relevant to what you enjoy"),
    ("focus", "My current focus", "Helps answer \"what should I do next?\""),
    ("preferences", "My preferences", "Changes how Becoming AI talks to you and plans with you"),
    ("patterns", "My growth patterns", "Helps suggest realistic changes"),
]
SECTION_KEYS = [key for key, _, _ in SECTIONS]
Section = Literal["becoming", "priorities", "interests", "focus", "preferences", "patterns"]

# "Still learning about you": asked only while a section is empty.
QUESTIONS = {
    "becoming": "Who do you want to become in the next year?",
    "priorities": "What matters most to you right now?",
    "interests": "What do you enjoy learning about?",
    "focus": "What are you working on this month?",
    "preferences": "How do you like to get guidance: short practical steps, or detailed plans?",
    "patterns": "What usually gets in the way when you try to keep a habit?",
}


def _now():
    return datetime.now(timezone.utc)


def _tidy(value: str) -> str:
    return " ".join(value.split())


def memory_out(doc: dict) -> dict:
    return {
        "id": str(doc["_id"]),
        "section": doc["section"],
        "text": doc["text"],
        "source": doc["source"],
        "confirmed": doc["source"] != "ai" or doc.get("confirmed", False),
        "use": doc.get("use", True),
        "origin": doc.get("origin") or {},
        "created_at": doc["created_at"],
        "updated_at": doc.get("updated_at", doc["created_at"]),
    }


async def memory_enabled(db, user_id) -> bool:
    saved = await db.ai_settings.find_one({"user_id": user_id}) or {}
    return bool((saved.get("permissions") or {}).get("memory"))


async def usable_memories(db, user_id) -> list[dict]:
    """What the AI may use: switched on, and confirmed if it was an observation."""
    docs = [d async for d in db.ai_memories.find({"owner_id": user_id}).sort("created_at", 1)]
    return [d for d in docs if d.get("use", True) and (d["source"] != "ai" or d.get("confirmed"))]


def _same(a: str, b: str) -> bool:
    simple = lambda s: re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()
    return simple(a) == simple(b)


async def remember(db, user_id, items: list[dict], origin: dict) -> list[dict]:
    """Store what the AI noticed in a conversation. Skips repeats; returns what was added."""
    if not items:
        return []
    existing = [d async for d in db.ai_memories.find({"owner_id": user_id})]
    forgotten = {t["value"] async for t in db.ai_memory_forgotten.find({"owner_id": user_id, "kind": "text"})}
    if len(existing) >= MAX_MEMORIES:
        return []
    added = []
    for item in items[:3]:
        if not isinstance(item, dict) or item.get("section") not in SECTION_KEYS:
            continue
        text = _tidy(str(item.get("text") or ""))[:MAX_TEXT]
        if len(text) < 3 or any(_same(text, d["text"]) for d in existing + added) or any(_same(text, f) for f in forgotten):
            continue
        told = item.get("told") is True
        now = _now()
        doc = {
            "owner_id": user_id,
            "section": item["section"],
            "text": text,
            "source": "you" if told else "ai",
            "confirmed": False,
            "use": True,
            "origin": origin,
            "created_at": now,
            "updated_at": now,
        }
        doc["_id"] = (await db.ai_memories.insert_one(doc)).inserted_id
        added.append(doc)
    return added


# ---------- "From your activity" ----------


async def _activity_items(db, user: dict, permissions: dict, today) -> dict[str, dict]:
    """{key: {"section", "text", "origin"}} from the areas the member allowed."""
    owner = user["_id"]
    items: dict[str, dict] = {}
    profile = await db.profiles.find_one({"user_id": owner}) or {}
    labels = [CATEGORIES.get(key, key) for key in profile.get("interests") or []]
    if labels:
        items["profile:interests"] = {"section": "interests", "text": ", ".join(labels), "origin": {"label": "Your profile interests"}}
    for aspiration in (profile.get("aspirations") or [])[:4]:
        items[f"profile:aspiration:{aspiration.lower()[:60]}"] = {
            "section": "becoming",
            "text": _tidy(aspiration)[:MAX_TEXT],
            "origin": {"label": "Your aspirations from onboarding"},
        }

    if permissions.get("journeys"):
        async for identity in db.identities.find({"owner_id": owner, "status": {"$ne": "archived"}}).limit(4):
            items[f"identity:{identity['_id']}"] = {
                "section": "becoming",
                "text": f"Becoming {identity['title']}" if not identity["title"].lower().startswith("becoming") else identity["title"],
                "origin": {"label": "Your identities", "link": "/my-becoming"},
            }
        journeys = [j async for j in db.journeys.find({"owner_id": owner, "status": {"$in": ["active", "not_started"]}}).limit(6)]
        progress = await progress_by_journey(db, owner, [j["_id"] for j in journeys])
        for journey in journeys:
            target = journey.get("target_month") or (journey.get("target_date") or "")[:7]
            when = ""
            if target:
                try:
                    when = " by " + datetime.strptime(target, "%Y-%m").strftime("%B %Y")
                except ValueError:
                    when = ""
            items[f"journey:{journey['_id']}"] = {
                "section": "priorities",
                "text": f"{journey['title']}{when}",
                "origin": {"label": f"Your journey \"{journey['title']}\"", "link": f"/journeys/{journey['_id']}"},
            }
            nxt = (progress.get(journey["_id"]) or {}).get("next_stop")
            if nxt:
                due = ""
                if nxt.get("due_date"):
                    try:
                        due = " by " + _day_month(nxt["due_date"])
                    except ValueError:
                        due = ""
                items[f"stop:{nxt['id']}"] = {
                    "section": "focus",
                    "text": f"{nxt['title']}{due}",
                    "origin": {"label": f"Next stop on \"{journey['title']}\"", "link": f"/journeys/{journey['_id']}"},
                }

    if permissions.get("habits"):
        habits = [h async for h in db.habits.find({"owner_id": owner, "archived": False, "paused": {"$ne": True}}).limit(12)]
        start = today - timedelta(days=13)
        ticks = await done_dates(db, [h["_id"] for h in habits], start, today)
        best = None
        for habit in habits:
            due = sum(1 for n in range(14) if scheduled_on(habit, start + timedelta(days=n)))
            done = len(ticks.get(habit["_id"], set()))
            if habit.get("frequency") == "weekly" or due < 5:
                continue
            rate = done / due
            if rate >= 0.6 and (best is None or rate > best[0]):
                best = (rate, habit, done, due)
        if best:
            _, habit, done, due = best
            items[f"habit-best:{habit['_id']}"] = {
                "section": "patterns",
                "text": f"Most consistent habit: {habit['title']} ({min(done, due)} of the last {due} days)",
                "origin": {"label": "Your habit tracker", "link": "/habits"},
            }
    return items


def _day_month(value: str) -> str:
    day = datetime.strptime(value, "%Y-%m-%d")
    return f"{day.day} {day:%B}"


async def sync_activity(db, user: dict, permissions: dict, today) -> None:
    """Bring "From your activity" memories in step with the app."""
    owner = user["_id"]
    wanted = await _activity_items(db, user, permissions, today) if permissions.get("memory") else {}
    forgotten = {f["value"] async for f in db.ai_memory_forgotten.find({"owner_id": owner, "kind": "key"})}
    current = {d["key"]: d async for d in db.ai_memories.find({"owner_id": owner, "source": "activity"})}
    for key, doc in current.items():
        if key not in wanted:
            await db.ai_memories.delete_many({"_id": doc["_id"]})
        elif doc["text"] != wanted[key]["text"]:
            await db.ai_memories.update_one({"_id": doc["_id"]}, {"$set": {"text": wanted[key]["text"], "origin": wanted[key]["origin"], "updated_at": _now()}})
    count = await db.ai_memories.count_documents({"owner_id": owner})
    for key, item in wanted.items():
        if key in current or key in forgotten or count >= MAX_MEMORIES:
            continue
        now = _now()
        await db.ai_memories.insert_one(
            {"owner_id": owner, "key": key, "source": "activity", "use": True, "confirmed": True, "created_at": now, "updated_at": now, **item}
        )
        count += 1


async def _forget(db, doc: dict):
    """Remember that the member removed this, so it isn't added again."""
    if doc.get("key"):
        await db.ai_memory_forgotten.insert_one({"owner_id": doc["owner_id"], "kind": "key", "value": doc["key"], "created_at": _now()})
    if doc["source"] == "ai":
        await db.ai_memory_forgotten.insert_one({"owner_id": doc["owner_id"], "kind": "text", "value": doc["text"], "created_at": _now()})


# ---------- endpoints ----------


@router.get("")
async def get_memory(user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    saved = await db.ai_settings.find_one({"user_id": user["_id"]}) or {}
    permissions = saved.get("permissions") or {}
    await sync_activity(db, user, permissions, today)
    docs = [d async for d in db.ai_memories.find({"owner_id": user["_id"]}).sort("created_at", 1)]
    sections = []
    for key, title, used_for in SECTIONS:
        items = [memory_out(d) for d in docs if d["section"] == key]
        sections.append({"key": key, "title": title, "used_for": used_for, "items": items})
    return {
        "enabled": bool(permissions.get("memory")),
        "count": len(docs),
        "sections": sections,
        "questions": [{"section": key, "text": QUESTIONS[key]} for key in SECTION_KEYS if not any(d["section"] == key for d in docs)][:3],
    }


class MemoryInput(BaseModel):
    section: Section
    text: str = Field(max_length=MAX_TEXT)

    @field_validator("text")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = _tidy(value)
        if len(value) < 2:
            raise ValueError("Write what Becoming AI should remember.")
        return value


@router.post("", status_code=status.HTTP_201_CREATED)
async def add_memory(data: MemoryInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    if await db.ai_memories.count_documents({"owner_id": user["_id"]}) >= MAX_MEMORIES:
        raise HTTPException(status.HTTP_409_CONFLICT, f"You can keep up to {MAX_MEMORIES} memories. Delete some first.")
    now = _now()
    doc = {
        "owner_id": user["_id"],
        "section": data.section,
        "text": data.text,
        "source": "you",
        "confirmed": True,
        "use": True,
        "origin": {"label": "Added by you"},
        "created_at": now,
        "updated_at": now,
    }
    doc["_id"] = (await db.ai_memories.insert_one(doc)).inserted_id
    return memory_out(doc)


async def _mine(db, memory_id: str, user) -> dict:
    doc = await db.ai_memories.find_one({"_id": object_id(memory_id, "memory"), "owner_id": user["_id"]})
    if not doc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Memory not found.")
    return doc


class MemoryUpdate(BaseModel):
    text: str | None = Field(default=None, max_length=MAX_TEXT)
    use: bool | None = None

    @field_validator("text")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = _tidy(value)
        if len(value) < 2:
            raise ValueError("Write what Becoming AI should remember.")
        return value


@router.put("/{memory_id}")
async def update_memory(memory_id: str, data: MemoryUpdate, user: CurrentUser, request: Request):
    db = request.app.state.db
    doc = await _mine(db, memory_id, user)
    values = {"updated_at": _now()}
    if data.use is not None:
        values["use"] = data.use
    if data.text is not None and data.text != doc["text"]:
        values["text"] = data.text
        if doc["source"] == "activity":
            # Corrected by the member: it's theirs now, and the app won't overwrite it.
            await db.ai_memory_forgotten.insert_one({"owner_id": user["_id"], "kind": "key", "value": doc["key"], "created_at": _now()})
            values.update({"source": "you", "key": None})
        if doc["source"] == "ai":
            # Correcting an observation confirms it in the member's words.
            values.update({"source": "you", "confirmed": True})
    await db.ai_memories.update_one({"_id": doc["_id"]}, {"$set": values})
    return memory_out({**doc, **values})


@router.post("/{memory_id}/confirm")
async def confirm_memory(memory_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    doc = await _mine(db, memory_id, user)
    await db.ai_memories.update_one({"_id": doc["_id"]}, {"$set": {"confirmed": True, "updated_at": _now()}})
    return memory_out({**doc, "confirmed": True})


@router.delete("/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_memory(memory_id: str, user: CurrentUser, request: Request):
    """Also used for "Not right" on an observation."""
    db = request.app.state.db
    doc = await _mine(db, memory_id, user)
    await _forget(db, doc)
    await db.ai_memories.delete_many({"_id": doc["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
async def clear_memory(user: CurrentUser, request: Request):
    """Clear all memory. Activity memories don't return; new activity can be learned again."""
    db = request.app.state.db
    async for doc in db.ai_memories.find({"owner_id": user["_id"], "source": "activity"}):
        await _forget(db, doc)
    await db.ai_memories.delete_many({"owner_id": user["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
