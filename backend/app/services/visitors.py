"""Visitor tracker (Step 56): how people find Becoming and how far they get.

No cookies and no names. Each browser makes a random code and keeps it on
the device, so one person visiting five times counts once. A share link
like becominghq.vercel.app/?from=whatsapp says where they came from; the
first place a browser came from is the one that counts.

Stored in `visits`, one document per visitor and thing, written once:
- "<code>:first"        first time we saw this browser, and where from
- "<code>:<event>"      landing, signup_open, signup_start
- "<code>:day:<date>"   seen on that day (for visits per day)
New accounts keep the code (users.visitor_id) and the place (came_from),
so the rest of the path comes from the members themselves.
"""

import re
from datetime import datetime, timedelta, timezone

EVENTS = ("landing", "signup_open", "signup_start")
VISITOR_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
BOTS = re.compile(r"bot|crawl|spider|slurp|headless|lighthouse|preview", re.I)

STEPS = [
    ("visited", "Visited Becoming"),
    ("signup_open", "Opened sign-up"),
    ("signup_start", "Started filling it in"),
    ("account", "Created an account"),
    ("verified", "Confirmed their email"),
    ("setup", "Finished setup"),
    ("journey", "Made a first journey"),
]

# Ready-made share links for the admin page.
CHANNELS = ["whatsapp", "instagram", "x", "linkedin", "tiktok", "facebook"]
CHANNEL_LABELS = {"whatsapp": "WhatsApp", "instagram": "Instagram", "x": "X", "linkedin": "LinkedIn", "tiktok": "TikTok", "facebook": "Facebook", "direct": "Direct / unknown"}


def clean_visitor(value) -> str | None:
    return value if isinstance(value, str) and VISITOR_RE.match(value) else None


def clean_source(value) -> str | None:
    """"WhatsApp Status!" becomes "whatsapp-status"; nothing usable is None."""
    if not isinstance(value, str):
        return None
    text = re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")[:30]
    return text or None


def source_label(source: str) -> str:
    return CHANNEL_LABELS.get(source) or source.replace("-", " ").capitalize()


def is_bot(user_agent: str | None) -> bool:
    return not user_agent or bool(BOTS.search(user_agent))


async def _once(db, _id: str, doc: dict) -> None:
    await db.visits.update_one({"_id": _id}, {"$setOnInsert": doc}, upsert=True)


async def record(db, visitor: str, event: str, source: str | None, now: datetime) -> None:
    await _once(db, f"{visitor}:first", {"visitor": visitor, "event": "first", "source": source or "direct", "created_at": now})
    await _once(db, f"{visitor}:{event}", {"visitor": visitor, "event": event, "created_at": now})
    day = now.date().isoformat()
    await _once(db, f"{visitor}:day:{day}", {"visitor": visitor, "event": "day", "day": day, "created_at": now})


async def report(db, days: int, now: datetime) -> dict:
    """Everyone whose first visit was in the last `days` days, and how far
    they got. A later step counts the earlier ones as done too (someone can
    sign up from an invite page without opening the usual one)."""
    since = now - timedelta(days=days)
    firsts = {d["visitor"]: d.get("source") or "direct" async for d in db.visits.find({"event": "first", "created_at": {"$gte": since}}, {"visitor": 1, "source": 1})}
    cohort = list(firsts)

    async def did(event: str) -> set:
        return {d["visitor"] async for d in db.visits.find({"event": event, "created_at": {"$gte": since}}, {"visitor": 1})} & firsts.keys()

    opened, started = await did("signup_open"), await did("signup_start")
    users = [u async for u in db.users.find({"visitor_id": {"$in": cohort}}, {"_id": 1, "visitor_id": 1, "email_verified": 1, "onboarded_at": 1})] if cohort else []
    by_id = {u["_id"]: u["visitor_id"] for u in users}
    journeys = {by_id[d["owner_id"]] async for d in db.journeys.find({"owner_id": {"$in": list(by_id)}}, {"owner_id": 1})} if by_id else set()

    reached = {
        "visited": set(cohort),
        "signup_open": opened,
        "signup_start": started,
        "account": {u["visitor_id"] for u in users},
        "verified": {u["visitor_id"] for u in users if u.get("email_verified")},
        "setup": {u["visitor_id"] for u in users if u.get("onboarded_at")},
        "journey": journeys,
    }
    keys = [key for key, _ in STEPS]
    for i in range(len(keys) - 2, -1, -1):  # Later steps imply earlier ones.
        reached[keys[i]] |= reached[keys[i + 1]]
    total = len(cohort)
    funnel = [
        {"key": key, "label": label, "count": len(reached[key]), "share": round(len(reached[key]) / total * 100) if total else 0}
        for key, label in STEPS
    ]

    # Visits per day: different people seen each day.
    start = (now - timedelta(days=days - 1)).date()
    per_day: dict[str, set] = {}
    async for d in db.visits.find({"event": "day", "created_at": {"$gte": datetime.combine(start, datetime.min.time(), tzinfo=timezone.utc)}}, {"visitor": 1, "day": 1}):
        per_day.setdefault(d["day"], set()).add(d["visitor"])
    series = []
    for n in range(days):
        day = start + timedelta(days=n)
        series.append({"date": day.isoformat(), "visitors": len(per_day.get(day.isoformat(), ()))})

    # Where they came from, most visitors first.
    sources: dict[str, dict] = {}
    for visitor, source in firsts.items():
        row = sources.setdefault(source, {"source": source, "label": source_label(source), "visitors": 0, "accounts": 0})
        row["visitors"] += 1
        if visitor in reached["account"]:
            row["accounts"] += 1
    places = sorted(sources.values(), key=lambda r: (-r["visitors"], r["label"]))

    return {"days": days, "total": total, "funnel": funnel, "series": series, "sources": places, "channels": CHANNELS}
