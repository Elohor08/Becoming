"""The month's theme, "Note to self" and "Month-end notes" on the Habits page.
Always private: only the owner can read or write them. Month-end notes can be
copied into the journal as a private entry."""

import re
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.services.days import Today, iso

router = APIRouter(prefix="/api/month-notes", tags=["Month notes"])


MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]


class MonthNoteInput(BaseModel):
    theme: str | None = Field(default=None, max_length=60)
    note: str | None = Field(default=None, max_length=2000)
    review: str | None = Field(default=None, max_length=5000)
    save_to_journal: bool = False

    @field_validator("theme", "note", "review")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


def _month(value: str) -> str:
    if not re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", value):
        raise HTTPException(status_code=422, detail="Use a month like 2026-12.")
    return value


def note_out(month: str, doc: dict | None) -> dict:
    doc = doc or {}
    return {
        "month": month,
        "theme": doc.get("theme"),
        "note": doc.get("note"),
        "review": doc.get("review"),
        "journal_entry_id": str(doc["journal_entry_id"]) if doc.get("journal_entry_id") else None,
    }


@router.get("/{month}")
async def get_month_note(month: str, user: CurrentUser, request: Request):
    month = _month(month)
    doc = await request.app.state.db.month_notes.find_one({"owner_id": user["_id"], "month": month})
    return note_out(month, doc)


@router.put("/{month}")
async def save_month_note(month: str, data: MonthNoteInput, user: CurrentUser, today: Today, request: Request):
    month = _month(month)
    db = request.app.state.db
    now = datetime.now(timezone.utc)
    key = {"owner_id": user["_id"], "month": month}
    existing = await db.month_notes.find_one(key) or {}
    changes = {"theme": data.theme, "note": data.note, "review": data.review, "updated_at": now}

    if data.save_to_journal and data.review:
        year, number = month.split("-")
        title = f"{MONTHS[int(number) - 1]} {year}: month-end notes"
        entry_id = existing.get("journal_entry_id")
        entry = await db.journal_entries.find_one({"_id": entry_id, "owner_id": user["_id"]}) if entry_id else None
        if entry:
            await db.journal_entries.update_one({"_id": entry["_id"]}, {"$set": {"body": data.review, "updated_at": now}})
        else:
            entry = {
                "owner_id": user["_id"],
                "kind": "entry",
                "date": iso(today),
                "title": title,
                "body": data.review,
                "prompt": None,
                "tags": ["month-end"],
                "journey_id": None,
                "highlight": False,
                "visibility": "private",
                "created_at": now,
                "updated_at": now,
            }
            changes["journal_entry_id"] = (await db.journal_entries.insert_one(entry)).inserted_id

    await db.month_notes.update_one(key, {"$set": changes, "$setOnInsert": {"created_at": now}}, upsert=True)
    return note_out(month, {**existing, **changes})
