"""Non-essential email (reminders and notifications), sent by the reminder job.

Every such email is queued here first, then sent when the job runs:
- never during the member's quiet hours (it waits until they end),
- not at all while they've paused everything or unsubscribed,
- several waiting for the same person go out as one email,
- with "Bundle into one daily summary" on, they wait until 6 PM their time.

Each email ends with a one-click unsubscribe link. Security and account
emails (verification, password reset) are sent directly and never come here.
"""

import hashlib
import hmac
import html
from datetime import datetime, timedelta, timezone

from bson import ObjectId

from app.config import settings
from app.services.days import zone
from app.services.email import _layout, send_email
from app.services.prefs import is_paused, load, local_today, quiet_until

SUMMARY_HOUR = 18
STALE = timedelta(days=2)  # A reminder that couldn't go out in two days is dropped.
MAX_PER_RUN = 200


def _now():
    return datetime.now(timezone.utc)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


# ---------- unsubscribe ----------


def unsubscribe_token(user_id) -> str:
    return hmac.new(settings.JWT_SECRET_KEY.encode(), f"unsubscribe:{user_id}".encode(), hashlib.sha256).hexdigest()[:32]


def unsubscribe_link(user_id) -> str:
    return f"{settings.FRONTEND_URL}/unsubscribe?u={user_id}&t={unsubscribe_token(user_id)}"


def check_unsubscribe(user_id: str, token: str) -> ObjectId | None:
    if not ObjectId.is_valid(user_id) or not hmac.compare_digest(unsubscribe_token(user_id), token or ""):
        return None
    return ObjectId(user_id)


# ---------- queueing ----------


def _next_summary(tz_name: str | None, now: datetime) -> datetime:
    local = now.astimezone(zone(tz_name))
    at = local.replace(hour=SUMMARY_HOUR, minute=0, second=0, microsecond=0)
    return at if at > local else at + timedelta(days=1)


async def queue_email(db, user_id, key: str, subject: str, line: str, link: str, *, now: datetime | None = None, button: str | None = None, anytime: bool = False) -> bool:
    """Queue one email line for user_id if their choices allow it. `line` is
    one plain sentence; `link` a path in the app, like /home. anytime: a
    reminder the member timed themselves, sent even in quiet hours (Step 49)."""
    now = now or _now()
    user = await db.users.find_one({"_id": user_id})
    if not user or not user.get("email_verified"):
        return False
    notifications, general = await load(db, user_id)
    if general.get("email_off") or not notifications.get(key, {}).get("email"):
        return False
    if is_paused(general, local_today(user, now)):
        return False
    send_after = _next_summary(user.get("timezone"), now) if general.get("bundle") else now
    await db.email_outbox.insert_one(
        {"user_id": user_id, "key": key, "subject": subject, "line": line, "link": link, "button": button, "send_after": send_after, "created_at": now, "sent_at": None, "anytime": anytime}
    )
    return True


# ---------- sending ----------


def _compose(user: dict, items: list[dict]) -> tuple[str, str, str]:
    first = (user.get("name") or "there").split(" ")[0]
    unsubscribe = unsubscribe_link(user["_id"])
    prefs = f"{settings.FRONTEND_URL}/settings/notifications"
    if len(items) == 1:
        item = items[0]
        subject, lines, link, button = item["subject"], [item["line"]], f"{settings.FRONTEND_URL}{item['link']}", item.get("button") or "Open Becoming"
    else:
        subject = f"{len(items)} updates from Becoming"
        lines, link, button = [i["line"] for i in items], f"{settings.FRONTEND_URL}/notifications", "See them in Becoming"
    footer = (
        f'You chose to get these emails. <a href="{html.escape(prefs)}" style="color:#E8553A">Change what you get</a> '
        f'or <a href="{html.escape(unsubscribe)}" style="color:#E8553A">unsubscribe from all non-essential email</a>.'
    )
    page = _layout(subject, [f"Hi {html.escape(first)},", *(html.escape(line) for line in lines)], button, link, footer)
    text = (
        f"Hi {first},\n\n" + "\n".join(f"- {line}" if len(lines) > 1 else line for line in lines)
        + f"\n\n{link}\n\nChange what you get: {prefs}\nUnsubscribe from all non-essential email: {unsubscribe}"
    )
    return subject, text, page


async def send_due(db, now: datetime | None = None) -> int:
    """Send what's waiting. Returns how many emails went out."""
    now = now or _now()
    waiting = [d async for d in db.email_outbox.find({"sent_at": None, "send_after": {"$lte": now}}).sort("created_at", 1).limit(MAX_PER_RUN)]
    by_user: dict = {}
    for item in waiting:
        by_user.setdefault(item["user_id"], []).append(item)
    sent = 0
    for user_id, items in by_user.items():
        ids = [i["_id"] for i in items]
        user = await db.users.find_one({"_id": user_id})
        notifications, general = await load(db, user_id)
        fresh = [i for i in items if now - _aware(i["created_at"]) <= STALE]
        if not user or not user.get("email_verified") or general.get("email_off") or is_paused(general, local_today(user, now)) or not fresh:
            await db.email_outbox.update_many({"_id": {"$in": ids}}, {"$set": {"sent_at": now, "dropped": True}})
            continue
        wait = quiet_until(general, user.get("timezone"), now)
        if wait:
            # Quiet hours: only reminders the member timed themselves go now.
            held = [i["_id"] for i in items if not i.get("anytime")]
            if held:
                await db.email_outbox.update_many({"_id": {"$in": held}}, {"$set": {"send_after": wait}})
            fresh = [i for i in fresh if i.get("anytime")]
            ids = [i for i in ids if i not in held]
            if not fresh:
                continue
        subject, text, page = _compose(user, fresh)
        if await send_email(user["email"], subject, text, page):
            sent += 1
            await db.email_outbox.update_many({"_id": {"$in": ids}}, {"$set": {"sent_at": now}})
    return sent
