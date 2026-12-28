"""The one-click unsubscribe link at the bottom of every non-essential email.
No sign-in needed: the link carries a signed token for that one member, and
all it can do is turn non-essential email off (or back on)."""

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, Field

from app.services.outbox import check_unsubscribe
from app.services.prefs import merge

router = APIRouter(prefix="/api/unsubscribe", tags=["Settings"])


class UnsubscribeInput(BaseModel):
    u: str = Field(max_length=40)
    t: str = Field(max_length=80)
    email_off: bool = True


def _member(u: str, t: str):
    user_id = check_unsubscribe(u, t)
    if not user_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This link isn't valid. Change your email choices in Settings instead.")
    return user_id


@router.post("")
async def unsubscribe(data: UnsubscribeInput, request: Request):
    db = request.app.state.db
    user_id = _member(data.u, data.t)
    if not await db.users.find_one({"_id": user_id}):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This link isn't valid. Change your email choices in Settings instead.")
    _, general = merge(await db.user_settings.find_one({"user_id": user_id}))
    general["email_off"] = data.email_off
    changes = {"general": general}
    if data.email_off:
        changes["unsubscribed_at"] = datetime.now(timezone.utc)  # Campaign results count these.
    await db.user_settings.update_one({"user_id": user_id}, {"$set": changes, "$setOnInsert": {"user_id": user_id}}, upsert=True)
    return {"email_off": data.email_off}
