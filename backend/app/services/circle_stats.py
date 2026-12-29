"""Numbers for the people who run a Growth Circle (CommOverview.html,
CommAnalytics.html, ModeratorHome.html).

Counts only, and only from this circle: joins, posts, replies, check-ins,
reports and challenge sign-ups. Nothing comes from anyone's journeys,
journal or messages. "Active" here means posting or replying in the circle.
"""

import asyncio
import re
from datetime import date, datetime, timedelta, timezone

from app.services import events as ev_service
from app.services.days import iso, parse_day
from app.services.notify import snippet
from app.services.people import person_cards

WEEKS = 14
MAX_DOCS = 20000
WELCOME_DAYS = 7
DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _day(value: datetime) -> date:
    return _utc(value).date()


def _start(day: date) -> datetime:
    return datetime(day.year, day.month, day.day, tzinfo=timezone.utc)


def _month(day: date, shift: int = 0) -> date:
    total = day.year * 12 + day.month - 1 + shift
    return date(total // 12, total % 12 + 1, 1)


def _pct(now: int, before: int) -> int | None:
    return round((now - before) / before * 100) if before else None


def rules_list(rules: str | None) -> list[str]:
    lines = [re.sub(r"^\s*(\d+[.)]|[-*•])\s*", "", line).strip() for line in (rules or "").splitlines()]
    return [line for line in lines if line]


async def _all(cursor) -> list:
    return [d async for d in cursor]


async def _load(db, circle_id) -> dict:
    members, posts, comments = await asyncio.gather(
        _all(db.circle_members.find({"circle_id": circle_id})),
        _all(db.posts.find({"circle_id": circle_id}).limit(MAX_DOCS)),
        _all(db.comments.find({"circle_id": circle_id}).limit(MAX_DOCS)),
    )
    # Who did something in the circle, and on which day.
    acts = [(d["author_id"], _day(d["created_at"])) for d in posts + comments]
    return {
        "members": [m for m in members if m.get("status") != "banned"],
        "posts": posts,
        "comments": [c for c in comments if not c.get("deleted")],
        "acts": acts,
    }


def _active(acts, first: date, last: date) -> set:
    return {uid for uid, day in acts if first <= day <= last}


def _joined(m: dict) -> date:
    return _day(m["joined_at"])


async def open_report_count(db, circle_id) -> int:
    return len({(r["target_type"], r["target_id"]) async for r in db.reports.find({"circle_id": circle_id, "status": "open"})})


async def _to_welcome(db, data: dict, today: date, viewer_id) -> list[dict]:
    """New members (this week) who haven't posted in the circle yet."""
    posted = {p["author_id"] for p in data["posts"]}
    since = today - timedelta(days=WELCOME_DAYS - 1)
    rows = [
        m for m in data["members"]
        if m["role"] == "member" and _joined(m) >= since and m["user_id"] not in posted and m["user_id"] != viewer_id
    ]
    rows.sort(key=lambda m: _utc(m["joined_at"]), reverse=True)
    return rows


def _weeks(created: date, today: date, count: int = WEEKS) -> list[date]:
    """Week ends, oldest first, not before the week the circle started."""
    ends = [today - timedelta(days=7 * i) for i in range(count - 1, -1, -1)]
    kept = [d for d in ends if d >= created - timedelta(days=6)]
    return kept if len(kept) >= 2 else ends[-2:]


async def _coming_up(db, circle: dict, today: date, data: dict) -> list[dict]:
    items = []
    if circle.get("weekly_checkins"):
        weekday = circle.get("checkin_day", 5)
        saturday = today + timedelta(days=(weekday - today.weekday()) % 7)
        number = (saturday - _day(circle["created_at"])).days // 7 + 1
        monday = today - timedelta(days=today.weekday())
        last_monday = monday - timedelta(days=7)
        checked = {p["author_id"] for p in data["posts"] if p.get("checkin_week") == iso(last_monday)}
        active = _active(data["acts"], last_monday, monday - timedelta(days=1))
        items.append(
            {
                "kind": "checkin",
                "date": iso(saturday),
                "title": f"{DAYS[weekday]} check-in #{max(1, number)}",
                "detail": f"Group check-in · {len(checked)} of {len(active | checked)} joined last week" if active | checked else "Group check-in",
            }
        )
    async for ch in db.challenges.find({"circle_id": circle["_id"]}):
        if not ch.get("start_date"):
            continue
        start = parse_day(ch["start_date"])
        end = start + timedelta(days=ch["days"] - 1)
        if end < today:
            continue
        joined = await db.challenge_participants.count_documents({"challenge_id": ch["_id"]})
        running = start <= today
        items.append(
            {
                "kind": "challenge",
                "id": str(ch["_id"]),
                "date": iso(today if running else start),
                "title": ch["title"] if running else f"{ch['title']} starts",
                "detail": f"Challenge · {'running, ' if running else ''}{joined} joined",
            }
        )
    now = datetime.now(timezone.utc)
    rows = await ev_service.upcoming(db, circle["_id"], now, limit=4)
    numbers = await ev_service.counts(db, [e["_id"] for e in rows])
    for e in rows:
        reg = numbers.get(e["_id"], (0, 0))[0]
        items.append(
            {
                "kind": "event",
                "id": str(e["_id"]),
                "date": iso(ev_service.utc(e["starts_at"]).date()),
                "starts_at": ev_service.utc(e["starts_at"]),
                "title": e["title"],
                "detail": f"{'Online event' if e['mode'] == 'online' else 'In person'} · {reg} registered",
            }
        )
    items.sort(key=lambda i: i["date"])
    return items[:4]


async def overview(db, circle: dict, viewer_id, today: date) -> dict:
    cid = circle["_id"]
    data = await _load(db, cid)
    members, acts = data["members"], data["acts"]
    month = _month(today)
    last_month = _month(today, -1)
    week_ago = today - timedelta(days=6)

    talk = data["posts"] + data["comments"]
    this_month = sum(1 for d in talk if _day(d["created_at"]) >= month)
    before = sum(1 for d in talk if last_month <= _day(d["created_at"]) < month)
    active = _active(acts, week_ago, today)
    active_before = _active(acts, week_ago - timedelta(days=7), week_ago - timedelta(days=1))
    pending = await _all(db.join_requests.find({"circle_id": cid, "status": "pending"}).sort("created_at", 1))
    reports = await open_report_count(db, cid)
    welcome = await _to_welcome(db, data, today, viewer_id)

    growth = [
        {
            "date": iso(end),
            "members": sum(1 for m in members if _joined(m) <= end),
            "active": len(_active(acts, end - timedelta(days=6), end)),
        }
        for end in _weeks(_day(circle["created_at"]), today)
    ]

    top = sorted((p for p in data["posts"] if p.get("reply_count")), key=lambda p: (-p["reply_count"], -_utc(p["created_at"]).timestamp()))[:3]
    if not top:
        top = sorted(data["posts"], key=lambda p: _utc(p["created_at"]), reverse=True)[:3]
    authors = {u["_id"]: u["name"] async for u in db.users.find({"_id": {"$in": [p["author_id"] for p in top]}})}

    return {
        "stats": {
            "members": len(members),
            "new_this_month": sum(1 for m in members if _joined(m) >= month),
            "active_week": len(active),
            "active_change": len(active) - len(active_before),
            "requests": len(pending),
            "posts_comments": len(talk),
            "posts_change": _pct(this_month, before),
            "reports": reports,
        },
        "growth": growth,
        "discussions": [
            {
                "id": str(p["_id"]),
                "title": snippet(p.get("body")) or "A post",
                "author": authors.get(p["author_id"], "A former member"),
                "replies": p.get("reply_count", 0),
                "checkin": bool(p.get("checkin_week")),
                "pinned": bool(p.get("pinned_at")),
            }
            for p in top
        ],
        "waiting": {
            "requests": len(pending),
            "oldest_request": _utc(pending[0]["created_at"]) if pending else None,
            "reports": reports,
            "welcome": len(welcome),
        },
        "coming_up": await _coming_up(db, circle, today, data),
    }


async def analytics(db, circle: dict, months: int, today: date) -> dict:
    """months: 3 or 6, or 0 for since the circle started."""
    cid = circle["_id"]
    data = await _load(db, cid)
    members, acts = data["members"], data["acts"]
    created = _day(circle["created_at"])
    start = created if not months else max(created, _month(today, -(months - 1)))
    month = _month(today)
    talk = data["posts"] + data["comments"]
    in_period = [d for d in talk if _day(d["created_at"]) >= start]
    this_month = sum(1 for d in talk if _day(d["created_at"]) >= month)
    before = sum(1 for d in talk if _month(today, -1) <= _day(d["created_at"]) < month)
    monthly = _active(acts, today - timedelta(days=29), today)
    at_start = sum(1 for m in members if _joined(m) < start)

    # Challenges run in this circle.
    challenges = await _all(db.challenges.find({"circle_id": cid}))
    counts = await asyncio.gather(*(db.challenge_participants.count_documents({"challenge_id": c["_id"]}) for c in challenges))
    biggest = max(zip(counts, [c["title"] for c in challenges]), default=(0, None))
    checkins = sum(1 for p in data["posts"] if p.get("checkin_week") and _day(p["created_at"]) >= today - timedelta(days=29))
    event_ids = [e["_id"] async for e in db.circle_events.find({"circle_id": cid})]
    since = _start(today - timedelta(days=29))
    registrations = await db.event_registrations.count_documents({"event_id": {"$in": event_ids}, "created_at": {"$gte": since}}) if event_ids else 0

    weeks = (today - start).days // 7 + 1
    ends = _weeks(created, today, max(2, min(weeks, 53)))
    series = []
    for end in ends:
        first = end - timedelta(days=6)
        quiet_since = end - timedelta(days=29)
        recent = _active(acts, quiet_since, end)
        series.append(
            {
                "date": iso(end),
                "active": len(_active(acts, first, end)),
                "new": sum(1 for m in members if first <= _joined(m) <= end),
                "inactive": sum(1 for m in members if _joined(m) <= quiet_since and m["user_id"] not in recent),
            }
        )

    # Retention: of the people who joined in the first month of the period
    # that had anyone join, how many were active 1, 2 and 3 months later.
    cohort_month, cohort = None, []
    m = _month(start)
    while m < month:
        people = [x["user_id"] for x in members if _month(_joined(x)) == m]
        if people:
            cohort_month, cohort = m, people
            break
        m = _month(m, 1)
    retention = []
    if cohort:
        for after in (1, 2, 3):
            first = _month(cohort_month, after)
            if first > today:
                retention.append({"after": after, "pct": None})
                continue
            last = min(today, _month(cohort_month, after + 1) - timedelta(days=1))
            kept = _active(acts, first, last) & set(cohort)
            retention.append({"after": after, "pct": round(len(kept) / len(cohort) * 100)})

    return {
        "start": iso(start),
        "since_start": not months or start == created,
        "tiles": {
            "members": len(members),
            "members_growth": _pct(len(members), at_start),
            "monthly_active": len(monthly),
            "monthly_share": round(len(monthly) / len(members) * 100) if members else 0,
            "posts_comments": len(in_period),
            "posts_change": _pct(this_month, before),
            "challenge_people": sum(counts),
            "challenge_label": biggest[1] if biggest[0] else None,
            "checkins": checkins,
            "registrations": registrations,
        },
        "series": series,
        "retention": {"month": iso(cohort_month) if cohort_month else None, "joined": len(cohort), "rows": retention},
    }


async def moderator_home(db, circle: dict, me: dict, user: dict, today: date) -> dict:
    cid = circle["_id"]
    data = await _load(db, cid)
    month = _start(_month(today))
    handled = await db.moderation_actions.count_documents({"circle_id": cid, "moderator_id": user["_id"], "created_at": {"$gte": month}})
    welcome = await _to_welcome(db, data, today, user["_id"])
    cards = await person_cards(db, [m["user_id"] for m in welcome[:6]], user["_id"])
    owner = await db.users.find_one({"_id": circle.get("owner_id")}) if circle.get("owner_id") else None
    return {
        "first_name": (user.get("name") or "").split(" ")[0],
        "role": me["role"],
        "owner_name": (owner or {}).get("name"),
        "open_reports": await open_report_count(db, cid),
        "handled_this_month": handled,
        "to_welcome": len(welcome),
        "welcome": [
            {"person": cards[m["user_id"]], "joined_at": _utc(m["joined_at"])}
            for m in welcome[:6]
            if m["user_id"] in cards
        ],
        "rules": rules_list(circle.get("rules")),
        "can_announce": me["role"] in ("owner", "admin") or bool(circle.get("mods_announce")),
    }


async def waiting(db, circle_id) -> int:
    """Join requests plus things reported, for the community switcher."""
    requests = await db.join_requests.count_documents({"circle_id": circle_id, "status": "pending"})
    return requests + await open_report_count(db, circle_id)
