"""Engagement (Step 19, screens/11-engagement-for-members/WelcomeBack and
EngagementMessages).

- Last active: every signed-in request notes the time, at most once an hour
  (deps.py calls `touch`). Only the time is kept, never what was done.
- Welcome back: someone who returns after AWAY days or more gets a card once,
  with three ways back in.
- Engagement state: worked out from that time and what the person has set
  up, never from private writing. The admin area will use it later.
- Messages from Becoming ("Encouragement from Becoming" in Settings): each
  is sent once for its reason, no more than one a day and CAP a week, and
  only through the member's own choices (reminders.py sends them).
"""

from datetime import date, datetime, time, timedelta, timezone

from app.services.days import iso
from app.services.progress import stops_for

HOURLY = timedelta(hours=1)
AWAY = 7  # Days away before "Welcome back" and the first friendly hello.
LONG_AWAY = 14
GIVE_UP = 60  # After this long, stop writing.
CAP = 2  # Messages a week, all reasons together.
WINDOW = 28  # Days looked at for "You've done your habits 21 of the last 28 days".
CONSISTENT = 21
LIGHT_WEEK = 7
SEND_AT = time(10, 0)


def aware(value: datetime | None) -> datetime | None:
    # MongoDB returns naive UTC datetimes.
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def touch(db, user: dict, now: datetime | None = None) -> None:
    """Notes that this person is here. If they'd been away AWAY days or more,
    leaves a Welcome back for the app to show once."""
    now = now or datetime.now(timezone.utc)
    stored = user.get("last_active_at")
    last = aware(stored)
    if last is not None and now - last < HOURLY:
        return
    changes: dict = {"last_active_at": now}
    if last is not None and (now - last).days >= AWAY:
        changes["welcome_back"] = {"days": (now - last).days, "at": now}
        changes["came_back_at"] = now  # Kept: the "Came back" badge (badges.py).
    # Only the first of several requests arriving together makes the change.
    result = await db.users.update_one({"_id": user["_id"], "last_active_at": stored}, {"$set": changes})
    user.update(changes)
    if result.modified_count:
        from app.services.campaigns import came_back  # Avoids an import loop.

        await came_back(db, user["_id"], now)


def last_active(user: dict) -> datetime | None:
    return aware(user.get("last_active_at")) or aware(user.get("created_at"))


def light_week(user: dict, today: date) -> bool:
    """'Make my habits lighter for a week': one evening nudge only."""
    until = user.get("light_until")
    return bool(until and until >= iso(today))


# ---------- facts about one person ----------


async def habit_days(db, owner_id, today: date, days: int = WINDOW) -> int:
    """Days in the last `days` on which every daily habit due that day was
    done (days with nothing due don't count)."""
    from app.routers.habits import scheduled_on  # Avoids an import loop.

    habits = [h async for h in db.habits.find({"owner_id": owner_id, "archived": False}) if h.get("frequency") != "weekly"]
    if not habits:
        return 0
    first = today - timedelta(days=days - 1)
    done: dict[str, set] = {}
    async for log in db.habit_logs.find({"owner_id": owner_id, "date": {"$gte": iso(first), "$lte": iso(today)}}):
        done.setdefault(log["date"], set()).add(log["habit_id"])
    count = 0
    for n in range(days):
        day = first + timedelta(days=n)
        due = [h for h in habits if scheduled_on(h, day)]
        if due and all(h["_id"] in done.get(iso(day), set()) for h in due):
            count += 1
    return count


async def main_journey(db, owner_id) -> tuple[dict | None, dict | None]:
    """(journey, next stop) for the journey they last worked on."""
    journeys = [j async for j in db.journeys.find({"owner_id": owner_id}) if j.get("status", "active") in ("active", "not_started")]
    if not journeys:
        return None, None
    journeys.sort(key=lambda j: aware(j.get("created_at")) or datetime.min.replace(tzinfo=timezone.utc), reverse=True)
    journey = journeys[0]
    goals = [g async for g in db.goals.find({"owner_id": owner_id, "journey_id": journey["_id"]})]
    milestones = [m async for m in db.milestones.find({"owner_id": owner_id, "journey_id": journey["_id"]})]
    upcoming = next((s for s in stops_for(goals, milestones) if not s.get("completed_on")), None)
    return journey, upcoming


async def main_circle(db, owner_id) -> dict | None:
    ids = [c["circle_id"] async for c in db.circle_members.find({"user_id": owner_id, "status": "active"})]
    if not ids:
        return None
    circles = [c async for c in db.circles.find({"_id": {"$in": ids}})]
    return max(circles, key=lambda c: c.get("member_count", 0)) if circles else None


async def journey_started(db, owner_id, journey: dict) -> bool:
    """Anything done on this journey: a stop reached or a linked habit ticked."""
    done = await db.activity_events.find_one(
        {"owner_id": owner_id, "journey_id": journey["_id"], "type": {"$in": ["milestone_completed", "goal_completed", "journey_completed"]}}
    )
    if done:
        return True
    habit_ids = [h["_id"] async for h in db.habits.find({"owner_id": owner_id, "journey_id": journey["_id"]})]
    return bool(habit_ids and await db.habit_logs.find_one({"habit_id": {"$in": habit_ids}}))


async def state(db, user: dict, now: datetime | None = None) -> str:
    """new, onboarding_incomplete, active, needs_engagement, inactive,
    returning or consistent."""
    now = now or datetime.now(timezone.utc)
    if not user.get("onboarded_at"):
        return "onboarding_incomplete"
    away = (now - (last_active(user) or now)).days
    if away >= LONG_AWAY:
        return "inactive"
    if away >= AWAY:
        return "needs_engagement"
    back = (user.get("welcome_back") or {}).get("at") or user.get("came_back_at")
    if back and now - aware(back) < timedelta(days=AWAY):
        return "returning"
    if await habit_days(db, user["_id"], now.date()) >= CONSISTENT:
        return "consistent"
    created = aware(user.get("created_at"))
    if created and now - created < timedelta(days=AWAY):
        return "new"
    return "active"


# ---------- messages from Becoming ----------


def _quote(text: str) -> str:
    return f"\u201c{text}\u201d"


async def _onboarding(m) -> dict | None:
    user = m.user
    created = aware(user.get("created_at"))
    if user.get("onboarded_at") or not created or not timedelta(days=1) <= m.now - created <= timedelta(days=GIVE_UP):
        return None
    return {
        "key": "onboarding", "what": "setup", "link": "/onboarding",
        "title": "Finish setting up Becoming",
        "body": "A few short questions and you'll have a place to start: who you want to become and what matters most right now.",
    }


async def _away(m, days: int) -> dict | None:
    last = last_active(m.user)
    if not m.user.get("onboarded_at") or last is None:
        return None
    away = (m.now - last).days
    longer = days == LONG_AWAY
    if not (days <= away < (GIVE_UP if longer else LONG_AWAY)):
        return None
    key = f"away{days}:{iso(last.date())}"
    if not longer:
        return {
            "key": key, "what": "away", "link": "/home",
            "title": "A gentle hello from Becoming",
            "body": "It's been a week. Your path is exactly where you left it, and one 10-minute step is enough today.",
        }
    journey, upcoming = await main_journey(m.db, m.user["_id"])
    if journey and upcoming:
        body = f"{_quote(journey['title'])} is waiting, one stop before {_quote(upcoming['title'])}. No catching up needed: pick one small step."
        link = f"/journeys/{journey['_id']}"
    elif journey:
        body = f"{_quote(journey['title'])} is right where you left it. No catching up needed: pick one small step."
        link = f"/journeys/{journey['_id']}"
    else:
        body = "Who you want to become hasn't changed. No catching up needed: start again with one small step."
        link = "/home"
    first = (m.user.get("name") or "").split(" ")[0]
    return {"key": key, "what": "away", "link": link, "title": f"We kept your place, {first}" if first else "We kept your place", "body": body}


async def _first_step(m) -> dict | None:
    async for journey in m.db.journeys.find({"owner_id": m.user["_id"]}):
        if journey.get("status", "active") not in ("active", "not_started"):
            continue
        created = aware(journey.get("created_at"))
        if not created:
            continue
        days = (m.now - created).days
        if not 4 <= days <= 30 or await journey_started(m.db, m.user["_id"], journey):
            continue
        return {
            "key": f"first_step:{journey['_id']}", "what": "check_in", "link": f"/journeys/{journey['_id']}",
            "title": "Your journey is ready for its first step",
            "body": f"{_quote(journey['title'])} was created {days} days ago. Want a 10-minute starter step?",
        }
    return None


async def _no_journey(m) -> dict | None:
    onboarded = aware(m.user.get("onboarded_at"))
    if not onboarded or not timedelta(days=3) <= m.now - onboarded <= timedelta(days=GIVE_UP):
        return None
    if await m.db.journeys.find_one({"owner_id": m.user["_id"]}):
        return None
    return {
        "key": "no_journey", "what": "check_in", "link": "/journeys/new",
        "title": "Turn what you want into a journey",
        "body": "You've said who you want to become. A journey breaks it into stops you can actually reach.",
    }


async def _circle(m) -> dict | None:
    owner = m.user["_id"]
    async for member in m.db.circle_members.find({"user_id": owner, "status": "active"}):
        circle = await m.db.circles.find_one({"_id": member["circle_id"]})
        if not circle:
            continue
        mine = [aware(p["created_at"]) async for p in m.db.posts.find({"circle_id": circle["_id"], "author_id": owner})]
        mine += [aware(c["created_at"]) async for c in m.db.comments.find({"circle_id": circle["_id"], "author_id": owner})]
        since = max(mine) if mine else aware(member.get("joined_at"))
        if since is None or m.now - since < timedelta(days=LONG_AWAY):
            continue
        new = [
            p async for p in m.db.posts.find({"circle_id": circle["_id"], "created_at": {"$gt": since}})
            if p.get("author_id") != owner and not p.get("removed")
        ]
        if len(new) < 3:
            continue
        return {
            "key": f"circle:{circle['_id']}:{iso(since.date())}", "what": "circle", "link": f"/community/circles/{circle['_id']}",
            "title": f"{circle['name']} misses you",
            "body": f"{len(new)} new check-ins since you last joined in. Say hi when you're ready.",
        }
    return None


async def _consistent(m) -> dict | None:
    days = await habit_days(m.db, m.user["_id"], m.today)
    if days < CONSISTENT:
        return None
    if await m.db.reminder_log.find_one({"user_id": m.user["_id"], "what": "achievement", "created_at": {"$gte": m.now - timedelta(days=WINDOW)}}):
        return None
    return {
        "key": f"consistent:{iso(m.today)}", "what": "achievement", "link": "/habits",
        "title": f"You've done your habits {days} of the last {WINDOW} days.",
        "body": "That's the kind of consistency that changes people. Well done.",
    }


# Most useful first. One a day at most.
CHECKS = [_onboarding, lambda m: _away(m, LONG_AWAY), lambda m: _away(m, AWAY), _first_step, _no_journey, _circle, _consistent]
LABELS = {"setup": "Getting started", "away": "Gentle check-in", "check_in": "Gentle check-in", "circle": "Circle", "achievement": "Achievement"}


async def due_message(m) -> dict | None:
    for check in CHECKS:
        message = await check(m)
        if message and not await m.db.reminder_log.find_one({"user_id": m.user["_id"], "key": message["key"]}):
            return message
    return None


async def sent_this_week(db, user_id, now: datetime) -> int:
    return await db.reminder_log.count_documents({"user_id": user_id, "becoming": True, "created_at": {"$gte": now - timedelta(days=7)}})


async def welcome(db, user: dict, now: datetime | None = None) -> dict:
    """What the Welcome back card shows, if anything."""
    now = now or datetime.now(timezone.utc)
    back = user.get("welcome_back") or {}
    at = aware(back.get("at"))
    if not at or now - at > timedelta(days=3):
        return {"show": False}
    journey, upcoming = await main_journey(db, user["_id"])
    circle = await main_circle(db, user["_id"])
    has_habits = bool(await db.habits.find_one({"owner_id": user["_id"], "archived": False}))
    return {
        "show": True,
        "name": (user.get("name") or "").split(" ")[0],
        "days": back.get("days", AWAY),
        "journey": {"id": str(journey["_id"]), "title": journey["title"]} if journey else None,
        "next_stop": upcoming["title"] if upcoming else None,
        "circle": {"id": str(circle["_id"]), "name": circle["name"]} if circle else None,
        "habits": has_habits,
    }


def light_until(today: date) -> str:
    return iso(today + timedelta(days=LIGHT_WEEK - 1))

