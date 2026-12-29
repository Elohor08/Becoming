"""Circle events: online or in person, with registration (CommActivities.html).

An event belongs to one circle. Members register (optionally answering one
yes/no question, like "Will you bring a portfolio?"). The online link is only
shown to people who registered and to the circle's staff. Registered members
get a reminder the day before and an hour before (Settings → "Workshops and
events"), sent by app/services/reminders.py.
"""

from datetime import datetime, timedelta, timezone

DEFAULT_LENGTH = timedelta(hours=2)
DAY_BEFORE = timedelta(hours=24)
HOUR_BEFORE = timedelta(minutes=75)


def utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def ends(ev: dict) -> datetime:
    return utc(ev.get("ends_at")) or utc(ev["starts_at"]) + DEFAULT_LENGTH


def status(ev: dict, now: datetime) -> str:
    if ev.get("cancelled_at"):
        return "cancelled"
    if now < utc(ev["starts_at"]):
        return "scheduled"
    return "live" if now <= ends(ev) else "finished"


async def counts(db, event_ids: list) -> dict:
    """{event_id: (registered, said yes to the question)}."""
    out: dict = {}
    async for r in db.event_registrations.find({"event_id": {"$in": event_ids}}):
        reg, yes = out.get(r["event_id"], (0, 0))
        out[r["event_id"]] = (reg + 1, yes + (1 if r.get("answer") is True else 0))
    return out


async def host_names(db, events: list[dict]) -> dict:
    ids = list({h for ev in events for h in ev.get("hosts", [])})
    return {u["_id"]: u["name"] async for u in db.users.find({"_id": {"$in": ids}})}


def out(ev: dict, now: datetime, registered: int, yes: int, hosts: dict, mine: dict | None = None, staff: bool = False) -> dict:
    full = bool(ev.get("spots")) and registered >= ev["spots"]
    return {
        "id": str(ev["_id"]),
        "title": ev["title"],
        "description": ev.get("description"),
        "mode": ev["mode"],
        "starts_at": utc(ev["starts_at"]),
        "ends_at": utc(ev.get("ends_at")),
        "place": ev.get("place"),
        # The joining link is for people who registered, and the hosts.
        "link": ev.get("link") if (mine or staff) else None,
        "spots": ev.get("spots"),
        "registered": registered,
        "said_yes": yes,
        "full": full,
        "question": ev.get("question"),
        "hosts": [hosts[h] for h in ev.get("hosts", []) if h in hosts],
        "host_ids": [str(h) for h in ev.get("hosts", [])],
        "status": status(ev, now),
        "mine": {"answer": mine.get("answer"), "registered_at": utc(mine["created_at"])} if mine else None,
    }


async def upcoming(db, circle_id, now: datetime, limit: int = 10) -> list[dict]:
    """Events that haven't finished, soonest first."""
    rows = [ev async for ev in db.circle_events.find({"circle_id": circle_id, "cancelled_at": None})]
    rows = [ev for ev in rows if ends(ev) >= now]
    rows.sort(key=lambda ev: utc(ev["starts_at"]))
    return rows[:limit]
