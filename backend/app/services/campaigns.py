"""Messages from the Becoming team to a group (Step 24: AdminCampaignNew.html,
AdminComms.html, AdminCampaignResults.html).

A campaign is written once, then sent to each member in the group as an
in-app message (notifications, and a card on Today) and/or an email, at the
time chosen in each member's own time zone. The 15-minute job sends what
has come due (run_due); "Send now" sends straight away.

Each member gets one campaign_deliveries row, made when the campaign is
scheduled. When their time comes it is sent or skipped:
- opted_out: "Encouragement from Becoming" is off for both in-app and email
- recent: another Becoming message reached them in the last 3 days
  (follow-up campaigns only; announcements skip this)
- came_back: the campaign stops when they come back, and they already did
- no_channel: none of the campaign's channels is on for them
- limit: they've had the week's messages from Becoming (rules.py, follow-up
  campaigns only)

Every message is written to reminder_log (becoming=True), so it counts
towards the "at most two a week" limit of encouragement messages.

Opened or seen: they saw the card on Today, opened the notification or
tapped the email's button (the link carries ?cm=<delivery id>). There is no
hidden tracking in emails. Came back: they opened Becoming within 7 days
(engagement.touch marks it).
"""

import asyncio
import re
from datetime import date, datetime, time, timedelta, timezone

from pymongo.errors import DuplicateKeyError

from app.services import engagement
from app.services import rules as platform
from app.services.audiences import reach
from app.services.days import zone
from app.services.outbox import queue_email
from app.services.suspension import suspended

TOKENS = ("first_name", "journey_name", "next_milestone", "circle_name")
TOKEN_RE = re.compile(r"\{([a-z_]+)\}")
TARGETS = {
    "today": ("/home", "Today"),
    "journeys": ("/journeys", "Their journeys"),
    "habits": ("/habits", "Habits"),
    "community": ("/community", "Community"),
    "thirty_days": ("/thirty-days", "30 Days of Becoming"),
    "showing_up": ("/showing-up", "Showing up"),
    "onboarding": ("/onboarding", "Finish setting up"),
    "messages": ("/messages", "Messages"),
}
TIMES = {"07:30": "7:30 AM", "10:00": "10 AM", "12:00": "12 noon", "18:00": "6 PM", "20:00": "8 PM"}
QUIET_GROUPS = {"gone_quiet", "inactive", "onboarding_incomplete", "no_journey", "stopped_circle", "campaign_rest"}
SEND_NOW_LIMIT = 300  # Sent during the request; the job sends the rest.
RUN_LIMIT = 1000
CAME_BACK_DAYS = 7
BATCH = 20

# Starter templates. Admins can save their own (message_templates).
TEMPLATES = [
    {
        "key": "gentle", "name": "Gentle check-in", "category": "Re-engagement", "groups": ["gone_quiet", "inactive", "stopped_circle"],
        "subject": "Your path is right where you left it, {first_name}",
        "body": "Hi {first_name}, life gets busy. Your journey {journey_name} hasn't gone anywhere. Want to start this week with just one small step? It takes two minutes.",
        "button": "Take one small step", "target": "today",
    },
    {
        "key": "welcome", "name": "Welcome to Becoming", "category": "Onboarding", "groups": ["onboarding_incomplete", "new"],
        "subject": "Welcome to Becoming, {first_name}",
        "body": "Hi {first_name}, we're glad you're here. Finish setting up and you'll have a clear place to start: who you want to become, and one small thing to do today.",
        "button": "Finish setting up", "target": "onboarding",
    },
    {
        "key": "first_journey", "name": "Start your first journey", "category": "Getting started", "groups": ["no_journey"],
        "subject": "Ready for your first journey, {first_name}?",
        "body": "Hi {first_name}, a journey turns who you want to become into a few clear stops. Start with one, keep it small, and change it any time.",
        "button": "Start a journey", "target": "journeys",
    },
    {
        "key": "welcome_back", "name": "Welcome back", "category": "Returning", "groups": ["came_back"],
        "subject": "Good to see you again, {first_name}",
        "body": "Hi {first_name}, welcome back. You don't need to catch up on anything. Pick one small step for today and let the rest wait.",
        "button": "See today's step", "target": "today",
    },
    {
        "key": "thanks", "name": "Thank you for showing up", "category": "Celebration", "groups": ["highly_engaged"],
        "subject": "Thank you for showing up, {first_name}",
        "body": "Hi {first_name}, you've kept showing up, day after day. That's how people change. We noticed, and we're proud to have you here.",
        "button": "See how far you've come", "target": "showing_up",
    },
    {
        "key": "programme", "name": "Programme announcement", "category": "Programme", "groups": ["thirty_days", "everyone"],
        "subject": "Your next week of 30 Days of Becoming",
        "body": "Hi {first_name}, a new week of 30 Days of Becoming starts now. One small step a day is all it asks. You can change your pace any time.",
        "button": "Open 30 Days", "target": "thirty_days",
    },
]
TEMPLATE_BY_KEY = {t["key"]: t for t in TEMPLATES}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def unknown_tokens(*texts: str | None) -> list[str]:
    found = set()
    for text in texts:
        found |= set(TOKEN_RE.findall(text or ""))
    return sorted(found - set(TOKENS))


async def context(db, user: dict, needs: set | None = None) -> dict:
    """What the fill-ins become for one member. Private journey titles are
    never used: they become "your journey". With needs, only the fill-ins
    named there are looked up."""
    journey = upcoming = circle = None
    if needs is None or needs & {"journey_name", "next_milestone"}:
        journey, upcoming = await engagement.main_journey(db, user["_id"])
    public = bool(journey) and journey.get("visibility") == "public"
    if needs is None or "circle_name" in needs:
        circle = await engagement.main_circle(db, user["_id"])
    return {
        "first_name": (user.get("name") or "there").split(" ")[0],
        "journey_name": journey["title"] if public else "your journey",
        "_journey_hidden": not public,
        "next_milestone": upcoming["title"] if public and upcoming else "your next step",
        "circle_name": circle["name"] if circle else "your Growth Circle",
    }


JOURNEY_WORD_RE = re.compile(r"\b(journey)\s+\{journey_name\}", re.IGNORECASE)


def fill(text: str | None, ctx: dict) -> str:
    text = text or ""
    if ctx.get("_journey_hidden"):
        # "Your journey {journey_name}" reads "Your journey", not "Your journey your journey".
        text = JOURNEY_WORD_RE.sub(lambda m: m.group(1), text)
    return TOKEN_RE.sub(lambda m: str(ctx.get(m.group(1), m.group(0))), text)


def send_moment(campaign: dict, user: dict) -> datetime | None:
    """When this member's message is due, in UTC. None: straight away."""
    if campaign.get("send_mode") != "at":
        return None
    hour, minute = (int(x) for x in campaign["send_time"].split(":"))
    local = datetime.combine(date.fromisoformat(campaign["send_date"]), time(hour, minute), zone(user.get("timezone")))
    return local.astimezone(timezone.utc)


async def _deliver(db, campaign: dict, delivery: dict, user: dict, reachable: dict, now: datetime, per_week: int = 2) -> str:
    """Sends or skips one member's message. Returns the new status."""
    reason = None
    if user.get("deleted") or suspended(user):
        reason = "unavailable"
    elif reachable["opted_out"]:
        reason = "opted_out"
    elif campaign.get("stop_when") == "back" and (_aware(user.get("last_active_at")) or now) > _aware(delivery["created_at"]):
        reason = "came_back"
    elif campaign.get("kind") == "campaign" and reachable["recent"]:
        reason = "recent"
    elif campaign.get("kind") == "campaign" and await engagement.sent_this_week(db, user["_id"], now) >= per_week:
        reason = "limit"
    in_app = campaign["channels"].get("in_app") and reachable["in_app"]
    email = campaign["channels"].get("email") and reachable["email"]
    if not reason and not in_app and not email:
        reason = "no_channel"
    if not reason:
        try:
            await db.reminder_log.insert_one(
                {"user_id": user["_id"], "key": f"campaign:{campaign['_id']}", "created_at": now, "becoming": True, "what": "campaign"}
            )
        except DuplicateKeyError:
            reason = "duplicate"
    if reason:
        await db.campaign_deliveries.update_one({"_id": delivery["_id"]}, {"$set": {"status": "skipped", "skip_reason": reason, "decided_at": now}})
        return "skipped"

    needs = set(TOKEN_RE.findall(f"{campaign['subject']} {campaign['body']}"))
    ctx = await context(db, user, needs)
    title, body = fill(campaign["subject"], ctx), fill(campaign["body"], ctx)
    path = TARGETS.get(campaign.get("target"), TARGETS["today"])[0]
    link = f"{path}?cm={delivery['_id']}"
    if in_app:
        await db.notifications.insert_one(
            {
                "user_id": user["_id"], "kind": "team_message", "tab": "you", "group": None, "actor_ids": [], "count": 1,
                "read": False, "link": link, "created_at": now,
                "extra": {"title": title, "body": body, "button": campaign.get("button") or "Open Becoming", "delivery_id": str(delivery["_id"])},
            }
        )
        from app.services import push  # Avoids an import loop.

        await push.push(db, user, "becoming", title, body, link, tag="team_message", now=now)
    if email:
        email = await queue_email(db, user["_id"], "becoming", title, body, link, now=now, button=campaign.get("button"))
    await db.campaign_deliveries.update_one(
        {"_id": delivery["_id"]},
        {"$set": {"status": "sent", "sent_at": now, "decided_at": now, "in_app": bool(in_app), "email": bool(email), "title": title, "body": body, "link": link}},
    )
    return "sent"


async def run_due(db, now: datetime | None = None, campaign_id=None, limit: int = RUN_LIMIT) -> int:
    """Sends what has come due. Returns how many messages went out."""
    now = now or _now()
    query = {"status": {"$in": ["scheduled", "sending"]}, "kind": {"$in": ["campaign", "announcement"]}}
    if campaign_id is not None:
        query["_id"] = campaign_id
    sent = 0
    async for campaign in db.campaigns.find(query):
        if campaign.get("send_mode") == "at":
            # Nobody's time comes more than 14 hours before the chosen time in UTC.
            hour, minute = (int(x) for x in campaign["send_time"].split(":"))
            earliest = datetime.combine(date.fromisoformat(campaign["send_date"]), time(hour, minute), timezone.utc) - timedelta(hours=14)
            if now < earliest:
                continue
        waiting = [d async for d in db.campaign_deliveries.find({"campaign_id": campaign["_id"], "status": "waiting"}).limit(limit)]
        if waiting:
            users = {u["_id"]: u async for u in db.users.find({"_id": {"$in": [d["user_id"] for d in waiting]}})}
            due = []
            for d in waiting:
                user = users.get(d["user_id"])
                if user is None:
                    await db.campaign_deliveries.update_one({"_id": d["_id"]}, {"$set": {"status": "skipped", "skip_reason": "unavailable", "decided_at": now}})
                    continue
                moment = send_moment(campaign, user)
                if moment is None or now >= moment:
                    due.append((d, user))
            if due:
                reachable = await reach(db, [u for _, u in due], now)
                per_week = (await platform.load(db))["limits"]["per_week"]
                if campaign.get("status") == "scheduled":
                    await db.campaigns.update_one({"_id": campaign["_id"]}, {"$set": {"status": "sending", "started_at": now}})
                # A few at a time: each message is several small writes.
                for i in range(0, len(due), BATCH):
                    done = await asyncio.gather(
                        *(_deliver(db, campaign, d, user, reachable[user["_id"]], now, per_week) for d, user in due[i : i + BATCH])
                    )
                    sent += done.count("sent")
        left = await db.campaign_deliveries.count_documents({"campaign_id": campaign["_id"], "status": "waiting"})
        if not left:
            await db.campaigns.update_one({"_id": campaign["_id"]}, {"$set": {"status": "done", "finished_at": now}})
    return sent


async def came_back(db, user_id, now: datetime) -> None:
    """Called when a member opens Becoming (at most hourly): marks the
    campaign messages of the last 7 days that they came back after."""
    await db.campaign_deliveries.update_many(
        {"user_id": user_id, "status": "sent", "came_back_at": None, "sent_at": {"$gte": now - timedelta(days=CAME_BACK_DAYS), "$lte": now}},
        {"$set": {"came_back_at": now}},
    )
