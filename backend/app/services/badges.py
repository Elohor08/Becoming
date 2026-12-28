"""Showing up and badges (Step 21, screens/11-engagement-for-members/
Consistency and BadgeEarned).

A day counts when the member does at least one step: a habit, a task or a
journal line (the same rule as Today's "This week"). Badges are for showing
up, never for being perfect, and are kept once earned. They're worked out
from what's already recorded, so a member who has been here a while gets the
ones they've earned without a flood of celebrations (the first check marks
everything as seen).
"""

from datetime import date, datetime, timedelta, timezone

from pymongo.errors import DuplicateKeyError

from app.services.days import iso, parse_day
from app.services.progress import stops_for

MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

# key: (name, what it's for, what the pop-up says)
BADGES = {
    "first_step": ("First step", "Ticked your first habit", "You ticked your first habit. Every path starts with one step."),
    "ten_days": ("10 days in a month", "Showed up 10 days in one month", "You showed up on 10 days in {month}. That's a rhythm starting."),
    "steady_month": ("Steady month", "Showed up 20 days in one month", "You showed up on 20 days in {month}. Not every day, and that's fine. This is what steady looks like."),
    "first_milestone": ("First milestone", "Reached a stop on a journey", "You reached your first stop on a journey. Look how far the path goes now."),
    "halfway": ("Halfway there", "Half of a journey's stops reached", "You're halfway along \u201c{title}\u201d. The second half is where it gets yours."),
    "came_back": ("Came back", "Returned after a break. That takes courage.", "You came back after a break. That takes courage, and it counts."),
    "circle_regular": ("Circle regular", "4 weekly check-ins in a row", "Four weekly check-ins in a row in your Growth Circle. People notice who shows up."),
    "three_months": ("Three steady months", "20+ days for 3 months", "Three months in a row of 20 days or more. This is who you are now."),
    "summit": ("Summit", "Finished a whole journey", "You finished \u201c{title}\u201d. Every stop, reached."),
    "good_partner": ("Good partner", "Cheered your partner 10 times", "You've cheered your partner on 10 times. Good partners make the hard days lighter."),
}
ORDER = list(BADGES)


def aware(value):
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def month_key(day: str) -> str:
    return day[:7]


def month_name(key: str) -> str:
    return MONTHS[int(key[5:7]) - 1]


async def showed_up(db, owner_id, start: date, end: date) -> set[str]:
    from app.routers.today import showed_up_dates  # Avoids an import loop.

    return await showed_up_dates(db, {"_id": owner_id}, start, end)


async def earn_now(db, user: dict, today: date) -> dict:
    """{key: {"on": date, "month"?: "YYYY-MM", "title"?: str}} for every badge
    the member has earned, worked out from their records."""
    owner = user["_id"]
    earned: dict = {}

    first = [log async for log in db.habit_logs.find({"owner_id": owner}).sort("date", 1).limit(1)]
    if first:
        earned["first_step"] = {"on": first[0]["date"]}

    days = await showed_up(db, owner, date(2000, 1, 1), today)
    per_month: dict[str, list[str]] = {}
    for day in sorted(days):
        per_month.setdefault(month_key(day), []).append(day)
    for key, need in (("ten_days", 10), ("steady_month", 20)):
        for month in sorted(per_month):
            if len(per_month[month]) >= need:
                earned[key] = {"on": per_month[month][need - 1], "month": month}
                break
    steady = [m for m in sorted(per_month) if len(per_month[m]) >= 20]
    for index in range(len(steady) - 2):
        a, b, c = steady[index : index + 3]
        if _next_month(a) == b and _next_month(b) == c:
            earned["three_months"] = {"on": per_month[c][19], "month": c}
            break

    milestones = [m async for m in db.milestones.find({"owner_id": owner})]
    dated = sorted(m["completed_on"] for m in milestones if isinstance(m.get("completed_on"), str))
    if dated:
        earned["first_milestone"] = {"on": dated[0]}

    async for journey in db.journeys.find({"owner_id": owner}):
        if journey.get("status") == "completed" and "summit" not in earned:
            earned["summit"] = {"on": journey.get("completed_on") or iso(today), "title": journey["title"]}
        if "halfway" in earned:
            continue
        goals = [g async for g in db.goals.find({"owner_id": owner, "journey_id": journey["_id"]})]
        stops = stops_for(goals, [m for m in milestones if m.get("journey_id") == journey["_id"]])
        reached = sorted(s["completed_on"] for s in stops if isinstance(s.get("completed_on"), str))
        if len(stops) >= 2 and len(reached) * 2 >= len(stops):
            earned["halfway"] = {"on": reached[(len(stops) + 1) // 2 - 1], "title": journey["title"]}

    came = aware(user.get("came_back_at"))
    if came:
        earned["came_back"] = {"on": iso(came.date())}

    weeks = sorted({p["checkin_week"] async for p in db.posts.find({"author_id": owner, "checkin_week": {"$ne": None}}) if p.get("checkin_week")})
    run = 1
    for index in range(1, len(weeks)):
        run = run + 1 if (parse_day(weeks[index]) - parse_day(weeks[index - 1])).days == 7 else 1
        if run >= 4:
            earned["circle_regular"] = {"on": weeks[index]}
            break

    cheers = [n async for n in db.partner_nudges.find({"from_id": owner}).sort("created_at", 1)]
    if len(cheers) >= 10:
        earned["good_partner"] = {"on": iso(aware(cheers[9]["created_at"]).date())}
    return earned


def _next_month(key: str) -> str:
    year, month = int(key[:4]), int(key[5:7])
    return f"{year + (month == 12)}-{(month % 12) + 1:02d}"


async def update(db, user: dict, today: date) -> list[dict]:
    """Stores newly earned badges. The very first check marks them all as
    already seen, so long-time members aren't flooded with celebrations."""
    first_check = not user.get("badges_checked")
    have = {b["key"] async for b in db.badges.find({"owner_id": user["_id"]})}
    new = []
    for key, info in (await earn_now(db, user, today)).items():
        if key in have:
            continue
        doc = {
            "owner_id": user["_id"],
            "key": key,
            "earned_on": info["on"],
            "month": info.get("month"),
            "title": info.get("title"),
            "seen": first_check,
            "on_profile": False,
            "created_at": datetime.now(timezone.utc),
        }
        try:
            await db.badges.insert_one(doc)
            new.append(doc)
        except DuplicateKeyError:
            pass
    if first_check:
        await db.users.update_one({"_id": user["_id"]}, {"$set": {"badges_checked": True}})
    return new


def badge_out(key: str, doc: dict | None) -> dict:
    name, why, _ = BADGES[key]
    return {
        "key": key,
        "name": name,
        "why": why,
        "earned": bool(doc),
        "earned_on": doc["earned_on"] if doc else None,
        "month": doc.get("month") if doc else None,
        "on_profile": bool(doc and doc.get("on_profile")),
    }


def celebration(doc: dict) -> dict:
    name, _, line = BADGES[doc["key"]]
    month = month_name(doc["month"]) if doc.get("month") else ""
    return {
        "key": doc["key"],
        "name": name,
        "line": line.format(month=month, title=doc.get("title") or "your journey"),
    }


def by_month(days: set[str], today: date, count: int = 4) -> list[dict]:
    """The last `count` months, oldest first, with the best one marked."""
    months = []
    first = today.replace(day=1)
    for n in range(count - 1, -1, -1):
        year, month = first.year, first.month - n
        while month < 1:
            month += 12
            year -= 1
        key = f"{year}-{month:02d}"
        months.append({"month": key, "name": MONTHS[month - 1], "days": sum(1 for d in days if d.startswith(key))})
    finished = [m for m in months[:-1] if m["days"]]
    best = max(finished, key=lambda m: m["days"]) if finished else None
    for m in months:
        m["best"] = m is best
    months[-1]["so_far"] = True
    months[-1]["of_days"] = today.day
    return months


def days_in_month(today: date) -> int:
    nxt = (today.replace(day=28) + timedelta(days=4)).replace(day=1)
    return (nxt - timedelta(days=1)).day
