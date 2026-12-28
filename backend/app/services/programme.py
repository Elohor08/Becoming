"""30 Days of Becoming (Step 20, screens/11-engagement-for-members/ThirtyDays*).

An optional guided month: four weeks of four steps. Weeks 1–3 tick
themselves off from what the member really does (things done before they
joined count too); week 4 is ticked by the member. One programme document per
member per round; "Plan my next 30 days" starts a new round.

Pace:
- steady: a new week opens every 7 days (30 days).
- gentle: weekdays only; a new week every 8 weekdays (about 6 weeks).
- own: the next week opens when the current one is done.
Pausing stops the days; resuming moves the start forward by the pause.
"""

import asyncio
from datetime import date, datetime, timedelta, timezone

from app.services.days import iso, parse_day

DAYS = 30
PACES = ("steady", "gentle", "own")
HABIT_DAYS = 5  # "Track your habits": ticks on this many days since starting.


def _step(key, title, today, why, link, label, auto=True, minutes=5):
    return {"key": key, "title": title, "today": today, "why": why, "link": link, "label": label, "auto": auto, "minutes": minutes}


WEEKS = [
    {
        "title": "Discover yourself",
        "intro": "This week is about getting to know who you want to become.",
        "steps": [
            _step("profile", "Complete your profile", "Add a photo or a short bio", "A face and a line about you make the community feel like people, not usernames.", "/profile/edit", "Edit my profile"),
            _step("become", "Define who you want to become", "Write down who you're becoming", "One honest sentence gives every later step a direction.", "/my-becoming", "Open My Becoming"),
            _step("priorities", "Pick your development priorities", "Pick the areas that matter most right now", "Two or three areas are enough. You can change them any time.", "/profile/edit", "Choose priorities"),
            _step("vision", "Create your first vision board", "Make a first vision board", "Pictures and words you'll see often keep the why close.", "/vision", "Start a board", minutes=10),
        ],
    },
    {
        "title": "Create your direction",
        "intro": "You've found your direction. This week is about choosing the steps that will carry you.",
        "steps": [
            _step("journey", "Create a development journey", "Turn who you're becoming into a journey", "A journey breaks a big change into stops you can actually reach.", "/journeys/new", "Create a journey", minutes=10),
            _step("goals", "Set personal goals", "Add a goal to your journey", "A goal with a date turns a wish into a plan.", "/journeys", "Open my journeys"),
            _step("habits", "Choose habits that support them", "Choose one habit that moves {journey} forward", "Small and daily beats big and rare. Most people start with 20–45 minutes of practice.", "/habits?new=1", "Choose a habit"),
            _step("circle", "Join a Growth Circle", "Join a Growth Circle", "People working on the same thing make it easier to keep going.", "/community/circles", "Find a circle"),
        ],
    },
    {
        "title": "Take action",
        "intro": "This week is about doing: small steps, often.",
        "steps": [
            _step("work", "Work on your goals", "Finish one task or reach one milestone", "Progress you can see is the best motivation there is.", "/home", "Open Today"),
            _step("track", "Track your habits", f"Tick your habits on {HABIT_DAYS} days", "Ticking them off is how a habit becomes part of you.", "/habits", "Open my habits"),
            _step("discuss", "Join a community discussion", "Post or reply in the community", "Sharing what you're learning helps you and someone else.", "/community", "Open Community"),
            _step("reflect", "Write a reflection", "Write a short reflection", "A few lines about what's working shows you what to keep.", "/journal", "Open my journal"),
        ],
    },
    {
        "title": "Review your growth",
        "intro": "This week is about looking back, and choosing what comes next.",
        "steps": [
            _step("look_back", "Look back at your progress", "Look back at your month", "Seeing how far you've come is part of the work.", "/timeline", "Open my timeline", auto=False),
            _step("celebrate", "Celebrate your milestones", "Celebrate a milestone you reached", "Share it, or just enjoy it. It counts either way.", "/timeline", "Open my timeline", auto=False),
            _step("blocker", "Name what got in the way", "Name what got in the way", "One honest sentence. Only you can see it.", None, "Write it", auto=False, minutes=2),
            _step("next", "Plan your next 30 days", "Plan your next 30 days", "Keep going at your own pace, or start another round.", None, "I'm ready", auto=False, minutes=2),
        ],
    },
]
ALL_KEYS = [s["key"] for w in WEEKS for s in w["steps"]]


def aware(value):
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _weekdays(start: date, end: date) -> int:
    """Weekdays from start to end, both included."""
    if end < start:
        return 0
    return sum(1 for n in range((end - start).days + 1) if (start + timedelta(days=n)).weekday() < 5)


def day_of(doc: dict, today: date) -> int:
    """Which day of the programme it is (1…), with pauses taken out."""
    start = parse_day(doc["start_date"])
    upto = parse_day(doc["paused_on"]) - timedelta(days=1) if doc.get("paused_on") else today
    if doc.get("pace") == "gentle":
        return max(_weekdays(start, upto), 1)
    return max((upto - start).days + 1, 1)


def open_weeks(doc: dict, today: date, done: set) -> int:
    """How many weeks are open (1–4)."""
    if doc.get("pace") == "own":
        weeks = 1
        for week in WEEKS[:3]:
            if all(s["key"] in done for s in week["steps"]):
                weeks += 1
            else:
                break
        return weeks
    per = 8 if doc.get("pace") == "gentle" else 7
    return min(4, (day_of(doc, today) - 1) // per + 1)


async def done_steps(db, user: dict, doc: dict) -> set:
    """Which steps are done. Weeks 1–2 count whenever they happened; week 3
    counts what was done since starting; week 4 is ticked by the member."""
    owner = user["_id"]
    since = aware(doc["started_at"])
    start_day = doc["start_date"]
    found = lambda coll, flt: db[coll].find_one(flt)  # noqa: E731
    queries = {
        "profile_doc": found("profiles", {"user_id": owner}),
        "identity": found("identities", {"owner_id": owner}),
        "vision": found("vision_boards", {"owner_id": owner}),
        "journey": found("journeys", {"owner_id": owner}),
        "goals": found("goals", {"owner_id": owner}),
        "habits": found("habits", {"owner_id": owner}),
        "circle": found("circle_members", {"user_id": owner, "status": {"$in": ["active", "muted"]}}),
        "milestone": found("milestones", {"owner_id": owner, "completed_on": {"$gte": start_day}}),
        "task": found("tasks", {"owner_id": owner, "done_on": {"$gte": start_day}}),
        "post": found("posts", {"author_id": owner, "created_at": {"$gte": since}}),
        "comment": found("comments", {"author_id": owner, "created_at": {"$gte": since}}),
        "reflect": found("journal_entries", {"owner_id": owner, "created_at": {"$gte": since}}),
    }

    async def habit_days():
        return {log["date"] async for log in db.habit_logs.find({"owner_id": owner, "date": {"$gte": start_day}})}

    results = await asyncio.gather(*queries.values(), habit_days())
    got = dict(zip(queries, results[:-1]))
    profile = got["profile_doc"] or {}
    done = set(doc.get("ticked", []))
    checks = {
        "profile": bool(user.get("photo_id") or profile.get("bio")),
        "become": bool(profile.get("statement") or got["identity"]),
        "priorities": bool(profile.get("aspirations") or profile.get("interests")),
        "vision": bool(got["vision"]),
        "journey": bool(got["journey"]),
        "goals": bool(got["goals"]),
        "habits": bool(got["habits"]),
        "circle": bool(got["circle"]),
        "work": bool(got["milestone"] or got["task"]),
        "track": len(results[-1]) >= HABIT_DAYS,
        "discuss": bool(got["post"] or got["comment"]),
        "reflect": bool(got["reflect"]),
    }
    done |= {key for key, value in checks.items() if value}
    return done


def _fill(text: str, journey: str | None) -> str:
    return text.replace("{journey}", f"\u201c{journey}\u201d" if journey else "your journey")


async def view(db, user: dict, doc: dict, today: date, ai_on: bool) -> dict:
    """Everything the programme page shows."""
    done, journey = await asyncio.gather(
        done_steps(db, user, doc), db.journeys.find_one({"owner_id": user["_id"], "status": {"$in": ["active", "not_started"]}})
    )
    weeks_open = open_weeks(doc, today, done)
    journey_title = journey["title"] if journey else None
    day = min(day_of(doc, today), DAYS)
    current = None
    for number, week in enumerate(WEEKS[:weeks_open], start=1):
        for step in week["steps"]:
            if step["key"] not in done:
                current = (number, step)
                break
        if current:
            break
    # Ticking off week 4 is how the member says they're done, even with gaps earlier on.
    finished = all(s["key"] in done for s in WEEKS[3]["steps"]) or bool(doc.get("finished_at"))
    next_opens = None
    if not current and not finished and doc.get("pace") != "own" and not doc.get("paused_on"):
        per = 8 if doc.get("pace") == "gentle" else 7
        target_day = weeks_open * per + 1
        if doc.get("pace") == "gentle":
            when, counted = parse_day(doc["start_date"]), 0
            while True:
                if when.weekday() < 5:
                    counted += 1
                    if counted == target_day:
                        break
                when += timedelta(days=1)
            next_opens = iso(when)
        else:
            next_opens = iso(parse_day(doc["start_date"]) + timedelta(days=target_day - 1))
    # "This week" follows the calendar; today's step may still be catching up on an earlier week.
    this_week = weeks_open
    return {
        "id": str(doc["_id"]),
        "round": doc.get("round", 1),
        "status": "done" if finished else ("paused" if doc.get("paused_on") else "active"),
        "started": doc["start_date"],
        "pace": doc.get("pace", "steady"),
        "reminder": doc.get("reminder", True),
        "day": day,
        "days": DAYS,
        "weeks_open": weeks_open,
        "this_week": this_week,
        "intro": WEEKS[this_week - 1]["intro"],
        "next_opens": next_opens,
        "blocker": doc.get("blocker"),
        "today": (
            {
                "week": current[0],
                "key": current[1]["key"],
                "title": _fill(current[1]["today"], journey_title),
                "why": current[1]["why"],
                "link": current[1]["link"],
                "label": current[1]["label"],
                "auto": current[1]["auto"],
                "minutes": current[1]["minutes"],
                "ai": ai_on and current[1]["key"] == "habits",
            }
            if current
            else None
        ),
        "weeks": [
            {
                "number": number,
                "title": week["title"],
                "open": number <= weeks_open,
                "steps": [{"key": s["key"], "title": s["title"], "done": s["key"] in done, "auto": s["auto"], "link": s["link"]} for s in week["steps"]],
            }
            for number, week in enumerate(WEEKS, start=1)
        ],
    }


async def summary(db, user: dict, doc: dict, today: date) -> dict:
    """The finish page's four numbers, from start to finish (or today)."""
    owner = user["_id"]
    start = doc["start_date"]
    end = iso(aware(doc["finished_at"]).date()) if doc.get("finished_at") else iso(today)
    since = aware(doc["started_at"])
    until = aware(doc.get("finished_at")) or datetime.now(timezone.utc)
    habit_dates = [log["date"] async for log in db.habit_logs.find({"owner_id": owner, "date": {"$gte": start, "$lte": end}})]
    shown_up = set(habit_dates)
    shown_up |= {iso(aware(e["created_at"]).date()) async for e in db.activity_events.find({"owner_id": owner, "created_at": {"$gte": since, "$lte": until}})}
    shown_up |= {t["done_on"] async for t in db.tasks.find({"owner_id": owner, "done_on": {"$gte": start, "$lte": end}})}
    shown_up |= {iso(aware(j["created_at"]).date()) async for j in db.journal_entries.find({"owner_id": owner, "created_at": {"$gte": since, "$lte": until}})}
    total_days = min((parse_day(end) - parse_day(start)).days + 1, DAYS) if doc.get("pace") != "gentle" else DAYS
    return {
        "showed_up": min(len(shown_up), total_days),
        "of_days": total_days,
        "journeys": await db.journeys.count_documents({"owner_id": owner, "created_at": {"$gte": since, "$lte": until}}),
        "checkins": len(habit_dates),
        "milestones": await db.milestones.count_documents({"owner_id": owner, "completed_on": {"$gte": start, "$lte": end}}),
    }


async def cohort(db, doc: dict, this_week: int, today: date) -> dict | None:
    """'214 people started this month, 61 are on week 2 with you.' Only with
    at least 5 people, and never names or faces."""
    month = doc["start_date"][:7]
    others = [p async for p in db.programmes.find({"start_date": {"$gte": f"{month}-01", "$lte": f"{month}-31"}})]
    if len(others) < 5:
        return None
    same = 0
    for other in others:
        per = 8 if other.get("pace") == "gentle" else 7
        if other.get("pace") != "own" and min(4, (day_of(other, today) - 1) // per + 1) == this_week:
            same += 1
    return {"month": parse_day(f"{month}-01").strftime("%B"), "started": len(others), "same_week": same}
