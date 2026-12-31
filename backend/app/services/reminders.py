"""The reminder job (Step 18). A free scheduled GitHub Action calls
POST /api/jobs/tick every 15 minutes; each run sends what has come due in
each member's own time zone, then sends waiting emails (outbox.py).

- Daily habits: 7:30 AM and/or 8 PM, for habits due today and not ticked.
  A habit with its own reminder time is reminded at that time instead.
- Deadlines: 9 AM, 3 days and/or 1 day before a goal or milestone is due.
- Weekly reflection: Sunday 6 PM (or the time chosen).
- Monthly growth review: the 1st, 9 AM.
- Challenges: 9 AM, if they haven't checked in today.
- Growth Circle digest: one email at 6 PM about new posts in their circles.
- Encouragement from Becoming (Step 19, engagement.py): from 10 AM, at most
  one a day and two a week. Since Step 25 these are "automations" admins can
  turn off, re-time and reword (automations.py), within the message limits
  in rules.py (per week, quiet hours, stop after unanswered messages). During a "lighter week" habit reminders come
  once, in the evening.
- 30 Days of Becoming (Step 20): 7:30 AM, today's step, in the app only,
  for members who kept the programme's daily reminder on.

Every reminder is written to reminder_log first (unique per member and
key), so two runs at once, or a run repeated, never send it twice. A run
that's late still sends within LATE of the time; after that it's skipped.
"""

from datetime import date, datetime, time, timedelta, timezone

from pymongo.errors import DuplicateKeyError

from app.routers.habits import scheduled_on
from app.services import automations, engagement, push
from app.services import events as ev_service
from app.services import rules as platform
from app.services.days import iso, parse_day, zone
from app.services.outbox import queue_email, send_due
from app.services.prefs import is_paused, merge
from app.services.suspension import suspended

LATE = timedelta(hours=3)
MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
WEEKLY = {"sun_18": (6, time(18, 0)), "sun_20": (6, time(20, 0)), "mon_08": (0, time(8, 0))}
MORNING, EVENING, NINE, DIGEST = time(7, 30), time(20, 0), time(9, 0), time(18, 0)


def _due(local: datetime, at: time) -> bool:
    start = local.replace(hour=at.hour, minute=at.minute, second=0, microsecond=0)
    return start <= local < start + LATE


def _names(titles: list[str]) -> str:
    quoted = [f"\u201c{t}\u201d" for t in titles[:3]]
    if len(titles) > 3:
        return ", ".join(quoted) + f" and {len(titles) - 3} more"
    return quoted[0] if len(quoted) == 1 else ", ".join(quoted[:-1]) + " and " + quoted[-1]


class Member:
    """One member during one run: their choices, and a way to send."""

    def __init__(self, db, user: dict, settings_doc: dict | None, now: datetime, plan: dict | None = None):
        self.db, self.user, self.now = db, user, now
        plan = plan or {}
        self.automations = plan.get("automations", [])  # The ones that are on (automations.running).
        self.limits = plan.get("limits", platform.DEFAULT_LIMITS)
        self.monthly = plan.get("monthly")
        self.notifications, self.general = merge(settings_doc)
        self.local = now.astimezone(zone(user.get("timezone")))
        self.today = self.local.date()
        self.sent = 0

    def on(self, key: str) -> bool:
        choice = self.notifications.get(key, {})
        return bool(choice.get("in_app") or (choice.get("email") and not self.general.get("email_off")))

    async def once(self, key: str, **about) -> bool:
        """True the first time this reminder is claimed."""
        try:
            await self.db.reminder_log.insert_one({"user_id": self.user["_id"], "key": key, "created_at": self.now, **about})
            return True
        except DuplicateKeyError:
            return False

    async def send(self, setting: str, kind: str, *, link: str, subject: str, line: str, extra: dict, channels: dict | None = None, button: str | None = None, anytime: bool = False) -> None:
        """channels: an automation's own channels; the member's choice still decides.
        anytime: the member set this time themselves, so quiet hours don't hold it."""
        channels = channels or {"in_app": True, "email": True}
        choice = self.notifications.get(setting, {})
        if choice.get("in_app") and channels.get("in_app"):
            await self.db.notifications.insert_one(
                {
                    "user_id": self.user["_id"],
                    "kind": kind,
                    "tab": "you",
                    "group": None,
                    "actor_ids": [],
                    "count": 1,
                    "read": False,
                    "link": link,
                    "extra": extra,
                    "created_at": self.now,
                }
            )
        if channels.get("email"):
            await queue_email(self.db, self.user["_id"], setting, subject, line, link, now=self.now, button=button, anytime=anytime)
        if channels.get("push", channels.get("in_app")):
            await push.push(self.db, self.user, setting, subject, line, link, tag=kind, notifications=self.notifications, general=self.general, now=self.now, anytime=anytime)
        self.sent += 1


# ---------- each kind ----------


async def _habits(m: Member) -> None:
    when = m.notifications["reminders"]["when"]
    light = engagement.light_week(m.user, m.today)
    if light:
        when = "evening"
    slots = [("am", MORNING)] if when in ("both", "morning") else []
    slots += [("pm", EVENING)] if when in ("both", "evening") else []
    habits = [
        h async for h in m.db.habits.find({"owner_id": m.user["_id"], "archived": False})
        if h.get("frequency") != "weekly" and scheduled_on(h, m.today)
    ]
    if not habits:
        return
    done = {log["habit_id"] async for log in m.db.habit_logs.find({"owner_id": m.user["_id"], "date": iso(m.today)})}
    own = [h for h in habits if h.get("reminder")]
    general = [h for h in habits if light or not h.get("reminder")]

    for slot, at in slots:
        if not _due(m.local, at) or not await m.once(f"habits:{iso(m.today)}:{slot}"):
            continue
        left = [h["title"] for h in general if h["_id"] not in done]
        if not left:
            continue
        evening = slot == "pm"
        line = (f"Still to do today: {_names(left)}." if evening else f"Today: {_names(left)}.")
        subject = f"{len(left)} {'habit' if len(left) == 1 else 'habits'} {'left' if evening else 'for'} today"
        await m.send("reminders", "habit_reminder", link="/home", subject=subject, line=line, extra={"titles": left[:3], "count": len(left), "slot": slot})

    for habit in [] if light else own:
        try:
            hours, minutes = (int(x) for x in habit["reminder"].split(":"))
        except (ValueError, AttributeError):
            continue
        if habit["_id"] in done or not _due(m.local, time(hours, minutes)):
            continue
        if await m.once(f"habit:{habit['_id']}:{iso(m.today)}"):
            await m.send(
                "reminders", "habit_reminder", link="/home", subject=f"Time for {habit['title']}",
                line=f"It's time for \u201c{habit['title']}\u201d.", extra={"titles": [habit["title"]], "count": 1, "slot": "own"}, anytime=True,
            )


async def _deadlines(m: Member) -> None:
    if not _due(m.local, NINE):
        return
    offsets = [3, 1] if m.notifications["deadlines"]["when"] == "3_and_1" else [1]
    days = {iso(m.today + timedelta(days=n)): n for n in offsets}
    owner = m.user["_id"]
    items = [("goal", g, g["deadline"], f"/goals/{g['_id']}") async for g in m.db.goals.find({"owner_id": owner, "deadline": {"$in": list(days)}}) if not g.get("completed_on")]
    items += [
        ("milestone", x, x["due_date"], f"/goals/{x['goal_id']}")
        async for x in m.db.milestones.find({"owner_id": owner, "due_date": {"$in": list(days)}})
        if not x.get("completed_on")
    ]
    for what, doc, due, link in items:
        n = days[due]
        if not await m.once(f"deadline:{doc['_id']}:{n}"):
            continue
        when = "tomorrow" if n == 1 else f"in {n} days"
        await m.send(
            "deadlines", "deadline", link=link, subject=f"\u201c{doc['title']}\u201d is due {when}",
            line=f"Your {what} \u201c{doc['title']}\u201d is due {when}.", extra={"title": doc["title"], "days": n, "type": what},
        )


async def _ai_on(m: Member) -> bool:
    saved = await m.db.ai_settings.find_one({"user_id": m.user["_id"]}) or {}
    return bool(saved.get("consented_at"))


async def _has_something(m: Member) -> bool:
    owner = m.user["_id"]
    return bool(await m.db.habits.find_one({"owner_id": owner, "archived": False}) or await m.db.journeys.find_one({"owner_id": owner}))


async def _weekly(m: Member) -> None:
    weekday, at = WEEKLY.get(m.notifications["weekly_summary"]["when"], WEEKLY["sun_18"])
    if m.today.weekday() != weekday or not _due(m.local, at):
        return
    # The week being looked back on: the one ending this Sunday (or yesterday, on a Monday).
    ends = m.today if weekday == 6 else m.today - timedelta(days=1)
    if not await _has_something(m) or not await m.once(f"weekly:{iso(ends)}"):
        return
    from app.routers.plan import weekly_question_on

    if await weekly_question_on(m.db, m.user["_id"], m.today):
        # Year plan with the weekly plan question on (Step 38).
        await m.send(
            "weekly_summary", "weekly_reflection", link="/plan/week", subject="Look back on your week and plan the next one",
            line="Five minutes: see how this week went, then choose what would make next week a win.", extra={"plan": True},
        )
        return
    link = "/companion/insights" if await _ai_on(m) else "/habits"
    await m.send(
        "weekly_summary", "weekly_reflection", link=link, subject="A short look back at your week",
        line="Your week is ready for a short look back: what went well, and one thing to carry into next week.", extra={},
    )


async def _monthly(m: Member) -> None:
    if m.today.day != 1 or not _due(m.local, NINE):
        return
    last = m.today - timedelta(days=1)
    month = MONTHS[last.month - 1]
    a = m.monthly or automations.merge(None, "monthly_review")
    if not a["on"]:
        return
    if not await _has_something(m) or not await m.once(f"monthly:{last:%Y-%m}", automation="monthly_review"):
        return
    start = iso(last.replace(day=1))
    link = f"/companion/insights?view=month&start={start}" if await _ai_on(m) else "/timeline"
    message = await automations.worded(
        m, a, {"title": f"Your {month} review is ready", "body": f"Your {month} in one page is ready: what you finished, what you kept up and what's next.", "link": link, "month": month}
    )
    await m.send(
        "monthly_review", "monthly_review", link=message["link"], subject=message["title"], line=message["body"],
        extra={"month": month, "title": message["title"], "body": message["body"], "automation": "monthly_review"},
        channels=message["channels"], button=message.get("button"),
    )


async def _challenges(m: Member) -> None:
    if not _due(m.local, NINE):
        return
    async for part in m.db.challenge_participants.find({"user_id": m.user["_id"]}):
        if part.get("reminders") is False or not part.get("start_date"):
            continue
        challenge = await m.db.challenges.find_one({"_id": part["challenge_id"]})
        if not challenge:
            continue
        start = parse_day(part["start_date"])
        day = (m.today - start).days + 1
        if not 1 <= day <= challenge["days"]:
            continue
        if await m.db.challenge_checkins.find_one({"challenge_id": challenge["_id"], "user_id": m.user["_id"], "day": day}):
            continue
        if not await m.once(f"challenge:{challenge['_id']}:{iso(m.today)}"):
            continue
        await m.send(
            "challenges", "challenge_prompt", link=f"/community/challenges/{challenge['_id']}",
            subject=f"Day {day} of {challenge['title']}", line=f"Day {day} of \u201c{challenge['title']}\u201d: check in when you've done today's step.",
            extra={"title": challenge["title"], "day": day},
        )


def _clock(moment: datetime) -> str:
    hour = moment.hour % 12 or 12
    return f"{hour}:{moment.minute:02d} {'AM' if moment.hour < 12 else 'PM'}".replace(":00 ", " ")


async def _events(m: Member) -> None:
    """Events you registered for: a reminder the day before and an hour before."""
    async for reg in m.db.event_registrations.find({"user_id": m.user["_id"]}):
        ev = await m.db.circle_events.find_one({"_id": reg["event_id"], "cancelled_at": None})
        if not ev:
            continue
        start = ev_service.utc(ev["starts_at"])
        left = start - m.now
        if left <= timedelta(0) or left > ev_service.DAY_BEFORE:
            continue
        which = "hour" if left <= ev_service.HOUR_BEFORE else "day"
        if reg.get(f"reminded_{which}") or (which == "day" and reg.get("reminded_hour")):
            continue
        await m.db.event_registrations.update_one({"_id": reg["_id"]}, {"$set": {f"reminded_{which}": m.now}})
        local = start.astimezone(zone(m.user.get("timezone")))
        if which == "hour":
            when = "in about an hour" if left > timedelta(minutes=40) else "soon"
        else:
            day = "today" if local.date() == m.today else "tomorrow" if local.date() == m.today + timedelta(days=1) else local.strftime("%A")
            when = f"{day} at {_clock(local)}"
        circle = await m.db.circles.find_one({"_id": ev["circle_id"]}) or {}
        await m.send(
            "events", "event_reminder", link=f"/community/circles/{ev['circle_id']}",
            subject=f"{ev['title']}: {when}", line=f"“{ev['title']}” in {circle.get('name', 'your circle')} starts {when}.",
            extra={"title": ev["title"], "when": when, "circle_id": str(ev["circle_id"]), "circle": circle.get("name"), "event_id": str(ev["_id"])},
        )


async def _plan(m: Member) -> None:
    """Year plan: the monthly check-in on the first Saturday of a month (from
    February), and the end of a quarter on the first day of the next."""
    from app.routers.plan import active_plan, current_quarter, first_saturday

    if not _due(m.local, NINE):
        return
    year, plan = await active_plan(m.db, m.user["_id"], m.today)
    if not plan or m.today.year != year:
        return
    last = m.today.replace(day=1) - timedelta(days=1)
    if plan.get("monthly_checkin", True) and m.today.month > 1 and m.today == first_saturday(year, m.today.month):
        month = f"{last:%Y-%m}"
        done = await m.db.plan_checkins.find_one({"owner_id": m.user["_id"], "month": month})
        if not done and await m.once(f"plan_checkin:{month}"):
            name = MONTHS[last.month - 1]
            await m.send(
                "plan", "plan_checkin", link="/plan/checkin", subject=f"Your {name} check-in",
                line=f"15 minutes to look back at {name} and adjust your plan.", extra={"month": name},
            )
    q = current_quarter(year, m.today)
    if q > 1 and m.today == date(year, (q - 1) * 3 + 1, 1) and (q - 1) not in plan.get("closed_quarters", []):
        if await m.once(f"quarter_done:{year}:{q - 1}"):
            await m.send(
                "plan", "quarter_done", link="/plan/quarter", subject=f"Quarter {q - 1} is done",
                line=f"A quarter of your year, walked. See what you reached and start Q{q}.", extra={"quarter": q - 1, "next": q},
            )


async def _circle_digest(m: Member) -> None:
    """Email only: the in-app list already shows replies as they happen."""
    choice = m.notifications["circles"]
    if not choice.get("email") or m.general.get("email_off") or not _due(m.local, DIGEST):
        return
    circles = {c["circle_id"] async for c in m.db.circle_members.find({"user_id": m.user["_id"], "status": {"$in": ["active", "muted"]}})}
    if not circles:
        return
    since = m.now - timedelta(days=1)
    counts: dict = {}
    async for post in m.db.posts.find({"circle_id": {"$in": list(circles)}, "created_at": {"$gte": since}}):
        if post.get("author_id") != m.user["_id"] and not post.get("removed"):
            counts[post["circle_id"]] = counts.get(post["circle_id"], 0) + 1
    if not counts or not await m.once(f"circles:{iso(m.today)}"):
        return
    names = {c["_id"]: c["name"] async for c in m.db.circles.find({"_id": {"$in": list(counts)}})}
    parts = [f"{n} new {'post' if n == 1 else 'posts'} in {names.get(c, 'a circle')}" for c, n in sorted(counts.items(), key=lambda x: -x[1])]
    await queue_email(m.db, m.user["_id"], "circles", "New in your Growth Circles", "Since yesterday: " + "; ".join(parts) + ".", "/community", now=m.now)
    m.sent += 1


async def _becoming(m: Member) -> None:
    """One automated message from Becoming, if one is due and the limits allow."""
    now_local = m.local.time()
    if platform.in_quiet(m.limits, now_local):
        return
    if now_local < engagement.SEND_AT and not (m.automations and m.automations[0]["key"] == "welcome"):
        return
    if await m.db.reminder_log.find_one({"user_id": m.user["_id"], "becoming": True, "created_at": {"$gte": m.now - timedelta(hours=20)}}):
        return
    if await engagement.sent_this_week(m.db, m.user["_id"], m.now) >= m.limits["per_week"]:
        return
    # Stop after this many in a row with no visit in between.
    since = engagement.last_active(m.user)
    unanswered = {"user_id": m.user["_id"], "becoming": True}
    if since:
        unanswered["created_at"] = {"$gt": since}
    if await m.db.reminder_log.count_documents(unanswered) >= m.limits["stop_after"]:
        return
    if now_local < engagement.SEND_AT:
        m.automations = [a for a in m.automations if a["key"] == "welcome"]  # Only the welcome goes out early.
    message = await engagement.due_message(m)
    if not message or not await m.once(message["key"], becoming=True, what=message["what"], automation=message["automation"]):
        return
    await m.send(
        "becoming", "becoming", link=message["link"], subject=message["title"], line=message["body"],
        extra={
            "title": message["title"], "body": message["body"], "what": message["what"], "label": engagement.LABELS[message["what"]],
            "automation": message["automation"], **({"button": message["button"]} if message.get("button") else {}),
        },
        channels=message.get("channels"), button=message.get("button"),
    )


async def _thirty(m: Member) -> None:
    from app.services import programme  # Avoids an import loop.

    if not _due(m.local, MORNING):
        return
    docs = [d async for d in m.db.programmes.find({"owner_id": m.user["_id"]}).sort("round", -1).limit(1)]
    doc = docs[0] if docs else None
    if not doc or doc.get("finished_at") or doc.get("paused_on") or not doc.get("reminder", True):
        return
    data = await programme.view(m.db, m.user, doc, m.today, False)
    step = data["today"]
    if data["status"] != "active" or not step or not await m.once(f"thirty:{iso(m.today)}"):
        return
    await m.db.notifications.insert_one(
        {
            "user_id": m.user["_id"], "kind": "thirty_days", "tab": "you", "group": None, "actor_ids": [], "count": 1,
            "read": False, "link": "/thirty-days", "extra": {"day": data["day"], "title": step["title"]}, "created_at": m.now,
        }
    )
    await push.push(m.db, m.user, None, f"Day {data['day']} of 30 Days of Becoming", step["title"], "/thirty-days", tag="thirty_days", notifications=m.notifications, general=m.general, now=m.now)
    m.sent += 1


async def _might_need(m: Member) -> None:
    """'Tell my partner when I might need one': after 6 PM on a day with a
    missed planned habit, the partner hears about it once."""
    from app.routers.partners import MIGHT_NEED_AFTER, _share, missed_today, nudge_prefs  # Avoids an import loop.
    from app.services.notify import notify

    if not _due(m.local, time(MIGHT_NEED_AFTER, 0)):
        return
    async for p in m.db.partnerships.find({"user_ids": m.user["_id"], "status": "active"}):
        if not nudge_prefs(p, m.user["_id"])["tell"] or not _share(p, m.user["_id"])["habits"]:
            continue
        if not await missed_today(m.db, m.user, m.today):
            continue
        if not await m.once(f"might_need:{p['_id']}:{iso(m.today)}"):
            continue
        partner = next(u for u in p["user_ids"] if u != m.user["_id"])
        await notify(m.db, partner, "partner_might_need", m.user["_id"], partnership_id=p["_id"])
        m.sent += 1


async def run(db, now: datetime | None = None) -> dict:
    """One run of the job. Safe to call twice: nothing is sent twice."""
    now = now or datetime.now(timezone.utc)
    reminded = members = 0
    settings_docs = {s["user_id"]: s async for s in db.user_settings.find({})}
    saved = await platform.load(db)
    every = await automations.load_all(db)
    plan = {"automations": await automations.running(db), "limits": saved["limits"], "monthly": next(a for a in every if a["key"] == "monthly_review")}
    async for user in db.users.find({"email_verified": True}):
        if user.get("deleted") or suspended(user):
            continue
        m = Member(db, user, settings_docs.get(user["_id"]), now, plan)
        if is_paused(m.general, m.today):
            continue
        members += 1
        for kind, setting in ((_habits, "reminders"), (_deadlines, "deadlines"), (_weekly, "weekly_summary"), (_monthly, "monthly_review"), (_challenges, "challenges"), (_events, "events"), (_plan, "plan"), (_becoming, "becoming")):
            if m.on(setting):
                await kind(m)
        await _circle_digest(m)
        await _thirty(m)
        await _might_need(m)
        reminded += m.sent
    emails = await send_due(db, now)
    return {"members": members, "reminders": reminded, "emails": emails}
