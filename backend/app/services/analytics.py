"""Analytics (Step 26: AdminAnalytics.html). How people use Becoming over
time, from activity dates and counts only: never from what anyone wrote.

"Active" means doing something (admin_stats.active_days): a habit ticked, a
task done, a journal entry, a circle post or reply, a challenge check-in, a
milestone or goal reached. Opening the app alone doesn't count.

Results are kept in analytics_cache for an hour, because a year of activity
takes a few seconds to count.
"""

import asyncio
from datetime import date, datetime, timedelta, timezone

from app.services.admin_stats import active_days
from app.services.days import iso

CACHE_FOR = timedelta(hours=1)
JOURNEY_EVENTS = ["milestone_completed", "goal_completed", "journey_completed", "journey_started", "goal_created"]
FEATURES = [
    ("journeys", "Journeys"),
    ("habits", "Habits"),
    ("vision", "Vision boards"),
    ("circles", "Growth Circles"),
    ("journal", "Journal"),
    ("ai", "Becoming AI companion"),
    ("challenges", "Challenges"),
    ("partners", "Accountability partners"),
]
FUNNEL = [
    ("Created account", 1),
    ("Told us about themselves", 3),
    ("Picked growth areas", 4),
    ('"Who do you want to become?"', 5),
    ("Set what they're working towards", 6),
    ("Joined a circle or skipped", 7),
]
MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def _utc(day: date) -> datetime:
    return datetime.combine(day, datetime.min.time(), tzinfo=timezone.utc)


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def month_starts(today: date, months: int) -> list[date]:
    """The first day of each of the last `months` months, oldest first."""
    out = []
    y, m = today.year, today.month
    for _ in range(months):
        out.append(date(y, m, 1))
        y, m = (y, m - 1) if m > 1 else (y - 1, 12)
    return list(reversed(out))


def month_end(start: date) -> date:
    nxt = date(start.year + (start.month == 12), start.month % 12 + 1, 1)
    return nxt - timedelta(days=1)


def label(start: date) -> str:
    return MONTHS[start.month - 1]


async def _users(cursor, field: str) -> set:
    return {row[field] async for row in cursor if row.get(field) is not None}


async def feature_users(db, start: date, end: date) -> dict[str, set]:
    """Who used each feature between start and end (inclusive)."""
    span = {"$gte": iso(start), "$lte": iso(end)}
    moments = {"$gte": _utc(start), "$lt": _utc(end + timedelta(days=1))}
    found = await asyncio.gather(
        _users(db.activity_events.find({"type": {"$in": JOURNEY_EVENTS}, "created_at": moments}, {"owner_id": 1}), "owner_id"),
        _users(db.journeys.find({"created_at": moments}, {"owner_id": 1}), "owner_id"),
        _users(db.habit_logs.find({"date": span}, {"owner_id": 1}), "owner_id"),
        _users(db.vision_boards.find({"updated_at": moments}, {"owner_id": 1}), "owner_id"),
        _users(db.posts.find({"created_at": moments}, {"author_id": 1}), "author_id"),
        _users(db.comments.find({"created_at": moments}, {"author_id": 1}), "author_id"),
        _users(db.journal_entries.find({"date": span}, {"owner_id": 1}), "owner_id"),
        _users(db.ai_usage.find({"day": span}, {"owner_id": 1}), "owner_id"),
        _users(db.challenge_checkins.find({"date": span}, {"user_id": 1}), "user_id"),
        _users(db.partner_checkins.find({"created_at": moments}, {"author_id": 1}), "author_id"),
    )
    events, journeys, habits, vision, posts, comments, journal, ai, challenges, partners = found
    return {
        "journeys": events | journeys, "habits": habits, "vision": vision, "circles": posts | comments,
        "journal": journal, "ai": ai, "challenges": challenges, "partners": partners,
    }


def _active_series(days: dict[str, set], starts: list[date], today: date) -> list[dict]:
    """Per month: monthly active (anyone active that month), weekly active
    (average over its weeks) and daily active (average over its days so far)."""
    out = []
    for start in starts:
        end = min(month_end(start), today)
        monthly: set = set()
        daily = []
        weeks: dict[date, set] = {}
        n = (end - start).days + 1
        for i in range(n):
            day = start + timedelta(days=i)
            who = days.get(iso(day), set())
            monthly |= who
            daily.append(len(who))
            weeks.setdefault(day - timedelta(days=day.weekday()), set()).update(who)
        out.append({
            "date": iso(start),
            "monthly": len(monthly),
            "weekly": round(sum(len(w) for w in weeks.values()) / len(weeks)) if weeks else 0,
            "daily": round(sum(daily) / n) if n else 0,
            "_users": monthly,
        })
    return out


async def build(db, months: int, compare: bool, today: date) -> dict:
    starts = month_starts(today, months * (2 if compare else 1))
    first = starts[0]
    days, signups = await asyncio.gather(
        active_days(db, first, today),
        _all(db.users.find({"created_at": {"$gte": _utc(first)}, "deleted": {"$ne": True}}, {"created_at": 1, "onboarding_step": 1, "onboarded_at": 1})),
    )
    series = _active_series(days, starts, today)
    current, previous = series[-months:], series[:-months] if compare else []
    joined: dict[str, list] = {}
    for u in signups:
        at = _aware(u.get("created_at"))
        if at:
            joined.setdefault(iso(at.date().replace(day=1)), []).append(u)

    def regs(start: date) -> int:
        return len(joined.get(iso(start), []))

    # Feature adoption: the last 30 days, as a share of everyone active in them.
    since = today - timedelta(days=29)
    used = await feature_users(db, since, today)
    active30: set = set()
    for i in range(30):
        active30 |= days.get(iso(since + timedelta(days=i)), set())
    base = active30.union(*used.values())
    adoption = [
        {"key": k, "label": text, "users": len(used[k]), "pct": round(len(used[k]) / len(base) * 100) if base else 0}
        for k, text in FEATURES
    ]
    adoption.sort(key=lambda a: -a["pct"])

    # Onboarding: this month's sign-ups (last month's too, early in a month).
    month_start = today.replace(day=1)
    cohort_start = month_start if (today - month_start).days >= 6 else (month_start - timedelta(days=1)).replace(day=1)
    cohort = [u for u in signups if _aware(u.get("created_at")) and _aware(u["created_at"]).date() >= cohort_start]
    owners = {j["owner_id"] async for j in db.journeys.find({"owner_id": {"$in": [u["_id"] for u in cohort]}}, {"owner_id": 1})} if cohort else set()
    funnel = []
    for text, step in FUNNEL:
        n = sum(1 for u in cohort if u.get("onboarded_at") or (u.get("onboarding_step") or 1) >= step)
        funnel.append({"label": text, "count": n})
    funnel.append({"label": "Started first journey", "count": sum(1 for u in cohort if u["_id"] in owners)})
    total = len(cohort)
    drops = [funnel[i - 1]["count"] - funnel[i]["count"] for i in range(1, len(funnel))]
    biggest = drops.index(max(drops)) + 1 if total and max(drops) > 0 else None
    for i, row in enumerate(funnel):
        row["pct"] = round(row["count"] / total * 100) if total else 0
        row["biggest"] = i == biggest

    # Retention: of each month's sign-ups, the share active in each later month.
    by_month = {s["date"]: s["_users"] for s in series}
    keys = [iso(s) for s in starts[-months:]]
    retention = []
    for i, key in enumerate(keys):
        people = {u["_id"] for u in joined.get(key, [])}
        row = {"date": key, "joined": len(people), "months": []}
        if people:
            row["months"].append(100)
            for later in keys[i + 1:]:
                row["months"].append(round(len(people & by_month.get(later, set())) / len(people) * 100))
        retention.append(row)

    community = await _community(db, starts[-months], today)
    return {
        "months": months,
        "compare": compare,
        "active": [{k: v for k, v in s.items() if k != "_users"} for s in current],
        "active_before": [{k: v for k, v in s.items() if k != "_users"} for s in previous],
        "registrations": [{"date": iso(s), "count": regs(s)} for s in starts[-months:]],
        "registrations_before": [{"date": iso(s), "count": regs(s)} for s in starts[:-months]] if compare else [],
        "adoption": adoption,
        "active_30": len(base),
        "funnel": funnel,
        "funnel_month": iso(cohort_start),
        "retention": retention,
        "community": community,
        "totals": {
            "monthly_active": current[-1]["monthly"] if current else 0,
            "monthly_active_before": previous[-1]["monthly"] if previous else None,
            "registrations": sum(regs(s) for s in starts[-months:]),
            "registrations_before": sum(regs(s) for s in starts[:-months]) if compare else None,
        },
    }


async def _all(cursor) -> list:
    return [doc async for doc in cursor]


async def _community(db, start: date, today: date) -> dict:
    """The four tiles: circle posts and replies, challenge participants, 30
    Days of Becoming and journeys completed, for the period and this month."""
    period = {"$gte": _utc(start)}
    month = {"$gte": _utc(today.replace(day=1))}
    last_month_start = (today.replace(day=1) - timedelta(days=1)).replace(day=1)
    last_month = {"$gte": _utc(last_month_start), "$lt": _utc(today.replace(day=1))}
    counts = await asyncio.gather(
        db.posts.count_documents({"created_at": period, "removed": {"$ne": True}}),
        db.comments.count_documents({"created_at": period}),
        db.posts.count_documents({"created_at": month, "removed": {"$ne": True}}),
        db.comments.count_documents({"created_at": month}),
        db.posts.count_documents({"created_at": last_month, "removed": {"$ne": True}}),
        db.comments.count_documents({"created_at": last_month}),
        db.challenge_participants.count_documents({"joined_at": period}),
        db.challenge_participants.count_documents({"joined_at": month}),
        db.programmes.count_documents({"started_at": period}),
        db.programmes.count_documents({"finished_at": period}),
        db.activity_events.count_documents({"type": "journey_completed", "created_at": period}),
        db.activity_events.count_documents({"type": "journey_completed", "created_at": month}),
    )
    posts, replies, posts_m, replies_m, posts_lm, replies_lm, joined, joined_m, started, finished, done, done_m = counts
    live = 0
    async for c in db.challenges.find({}, {"start_date": 1, "days": 1}):
        try:
            first = date.fromisoformat(c["start_date"])
        except (KeyError, TypeError, ValueError):
            continue
        if first <= today < first + timedelta(days=c.get("days") or 0):
            live += 1
    this_month, before = posts_m + replies_m, posts_lm + replies_lm
    return {
        "posts": posts + replies,
        "posts_month": this_month,
        "posts_change": round((this_month - before) / before * 100) if before else None,
        "challenge_joins": joined,
        "challenge_joins_month": joined_m,
        "live_challenges": live,
        "thirty_started": started,
        "thirty_finished": finished,
        "journeys_completed": done,
        "journeys_completed_month": done_m,
    }


async def report(db, months: int, compare: bool, today: date | None = None, fresh: bool = False) -> dict:
    """The analytics page, from the cache when it's less than an hour old."""
    today = today or datetime.now(timezone.utc).date()
    key = f"{months}:{int(compare)}:{iso(today)}"
    now = datetime.now(timezone.utc)
    if not fresh:
        saved = await db.analytics_cache.find_one({"_id": key})
        if saved and now - _aware(saved["computed_at"]) < CACHE_FOR:
            return {**saved["data"], "computed_at": _aware(saved["computed_at"])}
    data = await build(db, months, compare, today)
    await db.analytics_cache.update_one({"_id": key}, {"$set": {"data": data, "computed_at": now}}, upsert=True)
    return {**data, "computed_at": now}
