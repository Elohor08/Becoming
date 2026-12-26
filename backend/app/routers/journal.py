"""Journal. Entries are always private (BACKEND.md): every read and write is
filtered by owner, and no other endpoint ever returns their text.

This step adds only "one line about today" from the Today page. The full
journal (entries, prompts, moods) comes with the Journal step.
"""

from datetime import datetime, timezone

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.services.days import Today, iso

router = APIRouter(prefix="/api/journal", tags=["Journal"])


class LineInput(BaseModel):
    body: str = Field(min_length=1, max_length=280)

    @field_validator("body")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Write a few words first.")
        return value


def line_out(doc: dict | None) -> dict:
    if not doc:
        return {"date": None, "body": None}
    return {"date": doc["date"], "body": doc["body"]}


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
