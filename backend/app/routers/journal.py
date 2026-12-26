"""Journal. Entries are always private (BACKEND.md): every read and write is
filtered by owner, and no other endpoint ever returns their text.

Two kinds live in journal_entries:
- "line":  the one line about today from the Today page (one per day)
- "entry": a full entry (JournalEntry.html) with a title, text, prompt, tags
           and an optional journey

Entry text is stored as plain text with a few marks, never HTML:
**bold**, *italic*, and lines starting with "## " for headings.
"""

import re
from datetime import date, datetime, timezone

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.services.days import Today, iso
from app.services.owned import get_owned, owned_journey_id

router = APIRouter(prefix="/api/journal", tags=["Journal"])

MAX_TAGS = 8
LIST_LIMIT = 500


class LineInput(BaseModel):
    body: str = Field(min_length=1, max_length=280)

    @field_validator("body")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Write a few words first.")
        return value


def _tag(value: str) -> str:
    tag = re.sub(r"[^\w-]", "", value.strip().lstrip("#").lower())[:30]
    return tag


class EntryInput(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    body: str = Field(default="", max_length=20000)
    prompt: str | None = Field(default=None, max_length=200)
    tags: list[str] = Field(default_factory=list)
    journey_id: str | None = None
    highlight: bool = False
    date: str | None = Field(default=None, description="YYYY-MM-DD; defaults to today")

    @field_validator("title", "prompt")
    @classmethod
    def tidy_text(cls, value: str | None) -> str | None:
        return " ".join((value or "").split()) or None

    @field_validator("body")
    @classmethod
    def tidy_body(cls, value: str) -> str:
        return value.replace("\r\n", "\n").strip()

    @field_validator("tags")
    @classmethod
    def tidy_tags(cls, value: list[str]) -> list[str]:
        tags = []
        for item in value:
            tag = _tag(item)
            if tag and tag not in tags:
                tags.append(tag)
        if len(tags) > MAX_TAGS:
            raise ValueError(f"Use up to {MAX_TAGS} tags.")
        return tags

    @field_validator("date")
    @classmethod
    def valid_date(cls, value: str | None) -> str | None:
        if not value:
            return None
        try:
            date.fromisoformat(value)
        except ValueError:
            raise ValueError("Use a date like 2027-01-31.")
        return value


def line_out(doc: dict | None) -> dict:
    if not doc:
        return {"date": None, "body": None}
    return {"date": doc["date"], "body": doc["body"]}


def _plain(body: str) -> str:
    """Text without the formatting marks, for excerpts."""
    text = re.sub(r"^(## |- |> )", "", body, flags=re.M)
    text = re.sub(r"\*\*(.+?)\*\*", r"\1", text)
    text = re.sub(r"\*(.+?)\*", r"\1", text)
    # One line is one paragraph: end each with a full stop so lines don't run together.
    lines = [" ".join(line.split()) for line in text.split("\n")]
    lines = [line if line[-1] in ".!?:;…\"')" else line + "." for line in lines if line]
    return " ".join(lines)


def entry_out(doc: dict, journeys: dict | None = None, full: bool = True) -> dict:
    journey_id = doc.get("journey_id")
    out = {
        "id": str(doc["_id"]),
        "kind": doc.get("kind", "entry"),
        "date": doc["date"],
        "title": doc.get("title"),
        "prompt": doc.get("prompt"),
        "tags": doc.get("tags", []),
        "journey_id": str(journey_id) if journey_id else None,
        "journey_title": (journeys or {}).get(journey_id),
        "highlight": doc.get("highlight", False),
        "excerpt": _plain(doc.get("body", ""))[:240],
        "updated_at": doc.get("updated_at") or doc.get("created_at"),
    }
    if full:
        out["body"] = doc.get("body", "")
    return out


async def _journey_titles(db, user: dict, docs: list[dict]) -> dict:
    ids = list({d["journey_id"] for d in docs if d.get("journey_id")})
    if not ids:
        return {}
    return {j["_id"]: j["title"] async for j in db.journeys.find({"owner_id": user["_id"], "_id": {"$in": ids}})}


async def owned_entry(db, entry_id: str, user: dict) -> dict:
    return await get_owned(db.journal_entries, entry_id, user, "journal entry")


# ---------- Today's one line ----------


@router.get("/today")
async def todays_line(user: CurrentUser, today: Today, request: Request):
    doc = await request.app.state.db.journal_entries.find_one({"owner_id": user["_id"], "kind": "line", "date": iso(today)})
    return line_out(doc)


@router.put("/today")
async def save_todays_line(data: LineInput, user: CurrentUser, today: Today, request: Request):
    """Writes (or rewrites) today's one line. One per day."""
    db = request.app.state.db
    now = datetime.now(timezone.utc)
    key = {"owner_id": user["_id"], "kind": "line", "date": iso(today)}
    await db.journal_entries.update_one(
        key,
        {"$set": {"body": data.body, "updated_at": now}, "$setOnInsert": {"created_at": now, "visibility": "private"}},
        upsert=True,
    )
    return line_out({**key, "body": data.body})


# ---------- Entries ----------


@router.get("")
async def list_entries(user: CurrentUser, request: Request, q: str | None = None, tag: str | None = None):
    """Newest first. `q` searches titles and text; `tag` filters by one tag."""
    db = request.app.state.db
    query: dict = {"owner_id": user["_id"]}
    if tag:
        query["tags"] = _tag(tag)
    docs = [d async for d in db.journal_entries.find(query).sort("date", -1).limit(LIST_LIMIT)]
    docs.sort(key=lambda d: (d["date"], str(d.get("created_at") or "")), reverse=True)
    if q:
        words = q.lower().split()
        docs = [d for d in docs if all(w in f"{d.get('title') or ''} {d.get('body') or ''}".lower() for w in words)]
    journeys = await _journey_titles(db, user, docs)
    return [entry_out(d, journeys, full=False) for d in docs]


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_entry(data: EntryInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    now = datetime.now(timezone.utc)
    doc = {
        "owner_id": user["_id"],
        "kind": "entry",
        "date": data.date or iso(today),
        "title": data.title,
        "body": data.body,
        "prompt": data.prompt,
        "tags": data.tags,
        "journey_id": await owned_journey_id(db, data.journey_id, user),
        "highlight": data.highlight,
        "visibility": "private",
        "created_at": now,
        "updated_at": now,
    }
    doc["_id"] = (await db.journal_entries.insert_one(doc)).inserted_id
    return entry_out(doc, await _journey_titles(db, user, [doc]))


@router.get("/{entry_id}")
async def get_entry(entry_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    doc = await owned_entry(db, entry_id, user)
    return entry_out(doc, await _journey_titles(db, user, [doc]))


@router.put("/{entry_id}")
async def update_entry(entry_id: str, data: EntryInput, user: CurrentUser, request: Request):
    """Saves an entry (the page saves as you type). A "line" keeps its one-line
    form: only its text changes, and it stays one line long."""
    db = request.app.state.db
    doc = await owned_entry(db, entry_id, user)
    if doc.get("kind") == "line":
        body = " ".join(data.body.split())
        if not body:
            raise HTTPException(status_code=422, detail="Write a few words first.")
        if len(body) > 280:
            raise HTTPException(status_code=422, detail="A line about today is up to 280 characters.")
        changes = {"body": body}
    else:
        changes = {
            "title": data.title,
            "body": data.body,
            "prompt": data.prompt,
            "tags": data.tags,
            "journey_id": await owned_journey_id(db, data.journey_id, user),
            "highlight": data.highlight,
            "date": data.date or doc["date"],
        }
    changes["updated_at"] = datetime.now(timezone.utc)
    await db.journal_entries.update_one({"_id": doc["_id"]}, {"$set": changes})
    doc.update(changes)
    return entry_out(doc, await _journey_titles(db, user, [doc]))


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_entry(entry_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    doc = await owned_entry(db, entry_id, user)
    await db.journal_entries.delete_many({"_id": doc["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
