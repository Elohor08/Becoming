"""Push notifications to phones and computers (Web Push, Step 33).

A member turns push on for a device (a browser or the installed app) in
Settings → Notifications; the browser hands us a "subscription", which we
keep in push_subscriptions. When something they want by push happens, each of
their devices gets a short title and line, and tapping it opens the page.

Nothing is sent during their quiet hours or while they've paused everything
(it isn't saved for later: the in-app notification is still there). Devices that were uninstalled or turned
off answer 404/410 and are forgotten. Needs VAPID_PUBLIC_KEY and
VAPID_PRIVATE_KEY; without them push is simply off.
"""

import asyncio
import json
import logging
from datetime import datetime, timezone

from app.config import settings
from app.services.prefs import is_paused, load, local_today, quiet_until

log = logging.getLogger(__name__)

# Sending happens after the request returns, so it never slows anyone down.
# Tests set this to False to wait for it.
BACKGROUND = True
_tasks: set = set()


def configured() -> bool:
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


def send(subscription: dict, payload: str) -> int | None:
    """Sends one push (blocking). Returns the push service's HTTP status,
    or None if it couldn't be reached."""
    from pywebpush import WebPushException, webpush

    try:
        response = webpush(
            subscription_info={"endpoint": subscription["endpoint"], "keys": subscription["keys"]},
            data=payload,
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": settings.VAPID_SUBJECT},
            ttl=24 * 3600,
            timeout=10,
        )
        return getattr(response, "status_code", 201)
    except WebPushException as err:
        return getattr(err.response, "status_code", None)
    except Exception:  # A push service being down must never break the app.
        log.warning("Push failed", exc_info=True)
        return None


async def _deliver(db, devices: list[dict], payload: str) -> None:
    for device in devices:
        status = await asyncio.to_thread(send, device, payload)
        if status in (404, 410):
            await db.push_subscriptions.delete_many({"_id": device["_id"]})


async def has_devices(db, user_id) -> bool:
    return configured() and bool(await db.push_subscriptions.find_one({"user_id": user_id}, {"_id": 1}))


async def push(db, user, setting: str | None, title: str, body: str | None, link: str | None, *, tag: str | None = None,
               notifications: dict | None = None, general: dict | None = None, now: datetime | None = None,
               anytime: bool = False) -> bool:
    """Sends to the member's devices if they want this by push and it isn't
    their quiet hours. `user` is the user document or its id. True if sent.
    anytime: a reminder the member set for that exact time themselves, so
    quiet hours don't hold it (Step 49); pausing everything still does."""
    if not configured():
        return False
    user_id = user["_id"] if isinstance(user, dict) else user
    devices = [d async for d in db.push_subscriptions.find({"user_id": user_id})]
    if not devices:
        return False
    if notifications is None or general is None:
        notifications, general = await load(db, user_id)
    if setting is not None and not notifications.get(setting, {}).get("push", True):
        return False
    doc = user if isinstance(user, dict) else await db.users.find_one({"_id": user_id}, {"timezone": 1})
    now = now or datetime.now(timezone.utc)
    if (not anytime and quiet_until(general, (doc or {}).get("timezone"), now)) or is_paused(general, local_today(doc or {}, now)):
        return False
    payload = json.dumps({"title": title, "body": body or "", "link": link or "/notifications", "tag": tag})
    if BACKGROUND:
        task = asyncio.create_task(_deliver(db, devices, payload))
        _tasks.add(task)
        task.add_done_callback(_tasks.discard)
    else:
        await _deliver(db, devices, payload)
    return True
