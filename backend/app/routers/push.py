"""Turning push notifications on and off for a device (services/push.py)."""

from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.config import settings
from app.deps import CurrentUser
from app.services import push

router = APIRouter(prefix="/api/push", tags=["Push"])


class Keys(BaseModel):
    p256dh: str = Field(min_length=1, max_length=200)
    auth: str = Field(min_length=1, max_length=100)


class Subscription(BaseModel):
    endpoint: str = Field(min_length=10, max_length=1000, pattern=r"^https://")
    keys: Keys
    device: str | None = Field(default=None, max_length=80)


class Endpoint(BaseModel):
    endpoint: str = Field(min_length=10, max_length=1000)


@router.get("/key")
async def public_key():
    """The key browsers need to subscribe. None means push isn't set up."""
    return {"key": settings.VAPID_PUBLIC_KEY if push.configured() else None}


@router.get("/devices")
async def devices(user: CurrentUser, request: Request):
    count = await request.app.state.db.push_subscriptions.count_documents({"user_id": user["_id"]})
    return {"configured": push.configured(), "devices": count}


@router.post("/devices")
async def add_device(data: Subscription, user: CurrentUser, request: Request):
    if not push.configured():
        raise HTTPException(status_code=503, detail="Push notifications aren't set up yet.")
    db = request.app.state.db
    now = datetime.now(timezone.utc)
    # One device, one owner: signing in as someone else on it moves it over.
    await db.push_subscriptions.update_one(
        {"endpoint": data.endpoint},
        {"$set": {"user_id": user["_id"], "keys": data.keys.model_dump(), "device": data.device, "updated_at": now}, "$setOnInsert": {"created_at": now}},
        upsert=True,
    )
    return {"devices": await db.push_subscriptions.count_documents({"user_id": user["_id"]})}


@router.post("/devices/remove")
async def remove_device(data: Endpoint, user: CurrentUser, request: Request):
    db = request.app.state.db
    await db.push_subscriptions.delete_many({"endpoint": data.endpoint, "user_id": user["_id"]})
    return {"devices": await db.push_subscriptions.count_documents({"user_id": user["_id"]})}


@router.post("/test")
async def test_push(user: CurrentUser, request: Request):
    """'Send a test': ignores quiet hours and the per-kind choices."""
    db = request.app.state.db
    general = {"quiet_on": False}
    sent = await push.push(db, user, None, "Push is on", "This is how Becoming will reach you.", "/settings/notifications", notifications={}, general=general)
    if not sent:
        raise HTTPException(status_code=409, detail="Turn on push for this device first.")
    return {"sent": True}
