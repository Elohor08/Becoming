"""Groups of members the Becoming team can reach (AdminEngagement.html,
AdminComms.html "To").

Built from dates, states and memberships only: never from anything a member
wrote. Suspended and deleted accounts are never in a group.

Follow-up groups (the cards on Engagement and follow-up):
- gone_quiet: 7 to 13 days without activity (engagement state needs_engagement)
- inactive: 14 days or more
- onboarding_incomplete: signed up, didn't finish onboarding
- no_journey: finished onboarding, never started a journey
- stopped_circle: joined in a Growth Circle before, nothing for 3 weeks
- came_back: returned after a week or more away
- highly_engaged: habits on 21 of the last 28 days

Other audiences for messages: everyone, newly registered, people doing
30 Days of Becoming, members of one circle, people in one challenge.
"""

import asyncio
from datetime import datetime, timedelta, timezone

from app.services.prefs import merge
from app.services.suspension import suspended

def described(rules: dict) -> dict:
    """FOLLOW_UPS with the day counts from the engagement rules (rules.py)."""
    numbers = {
        "quiet_from": rules["active_days"] + 1, "quiet_to": rules["inactive_days"] - 1, "inactive": rules["inactive_days"],
        "back": rules["returning_away"], "consistent": rules["consistent_days"],
    }
    return {k: {**v, "hint": v["hint"].format(**numbers), "about": v["about"].format(**numbers)} for k, v in FOLLOW_UPS.items()}


FOLLOW_UPS = {
    "gone_quiet": {"label": "Gone quiet", "hint": "{quiet_from}–{quiet_to} days without activity", "tone": "coral", "about": "No activity for {quiet_from}–{quiet_to} days. Reaching people now works best."},
    "inactive": {"label": "Inactive", "hint": "{inactive}+ days without activity", "tone": "grey", "about": "Away for {inactive} days or more. Keep it short and kind."},
    "onboarding_incomplete": {"label": "Onboarding incomplete", "hint": "Signed up, didn't finish setting up", "tone": "amber", "about": "They started but didn't finish setting up Becoming."},
    "no_journey": {"label": "No active journey", "hint": "Finished onboarding, never started a journey", "tone": "coral", "about": "They know who they want to become but haven't started a journey yet."},
    "stopped_circle": {"label": "Stopped joining in", "hint": "No Growth Circle activity for 3 weeks", "tone": "coral", "about": "They used to post or reply in a Growth Circle. Nothing for 3 weeks."},
    "came_back": {"label": "Came back", "hint": "Returned after {back}+ days. Welcome them", "tone": "violet", "about": "Back after {back} days or more away. A warm welcome helps them stay."},
    "highly_engaged": {"label": "Highly engaged", "hint": "Habits on {consistent} of the last 28 days. Celebrate them", "tone": "navy", "about": "Showing up again and again. A thank you goes a long way."},
}
STATE_OF = {
    "gone_quiet": "needs_engagement",
    "inactive": "inactive",
    "onboarding_incomplete": "onboarding_incomplete",
    "came_back": "returning",
    "highly_engaged": "consistent",
}
OTHER = {
    "everyone": "All members",
    "new": "Newly registered",
    "thirty_days": "30 Days of Becoming",
    "circle": "Members of a circle",
    "challenge": "People in a challenge",
    "campaign_rest": "Haven't come back after a campaign",
}
FIELDS = {
    "name": 1, "username": 1, "last_active_at": 1, "created_at": 1, "engagement_state": 1, "onboarded_at": 1,
    "suspended_at": 1, "suspended_until": 1, "deleted": 1, "email_verified": 1, "timezone": 1, "avatar_url": 1,
}
RECENT_DAYS = 3  # Anyone who got another Becoming message this recently is skipped.
CIRCLE_QUIET = 21


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def _all(cursor) -> list:
    return [doc async for doc in cursor]


def label(key: str, ref_name: str | None = None) -> str:
    if key in FOLLOW_UPS:
        return FOLLOW_UPS[key]["label"]
    if key == "campaign_rest" and ref_name:
        return f"Not back after \u201c{ref_name}\u201d"
    if key in ("circle", "challenge") and ref_name:
        return f"{'Members of' if key == 'circle' else 'In the challenge'} {ref_name}"
    return OTHER.get(key, key)


async def _ids_for(db, key: str, ref, now: datetime) -> list | None:
    """User ids for groups that aren't a plain state; None means 'use a user query'."""
    if key == "no_journey":
        owners = {j["owner_id"] for j in await _all(db.journeys.find({}, {"owner_id": 1}))}
        onboarded = await _all(db.users.find({"onboarded_at": {"$ne": None}}, {"_id": 1}))
        return [u["_id"] for u in onboarded if u["_id"] not in owners]
    if key == "stopped_circle":
        recent, earlier = now - timedelta(days=CIRCLE_QUIET), now - timedelta(days=120)
        members, posts_new, comments_new, posts_old, comments_old = await asyncio.gather(
            _all(db.circle_members.find({"status": {"$in": ["active", "muted"]}}, {"user_id": 1})),
            _all(db.posts.find({"circle_id": {"$ne": None}, "created_at": {"$gte": recent}}, {"author_id": 1})),
            _all(db.comments.find({"circle_id": {"$ne": None}, "created_at": {"$gte": recent}}, {"author_id": 1})),
            _all(db.posts.find({"circle_id": {"$ne": None}, "created_at": {"$gte": earlier, "$lt": recent}}, {"author_id": 1})),
            _all(db.comments.find({"circle_id": {"$ne": None}, "created_at": {"$gte": earlier, "$lt": recent}}, {"author_id": 1})),
        )
        in_circle = {m["user_id"] for m in members}
        lately = {r["author_id"] for r in posts_new + comments_new}
        before = {r["author_id"] for r in posts_old + comments_old}
        return list((in_circle & before) - lately)
    if key == "thirty_days":
        docs = await _all(db.programmes.find({"finished_at": None}, {"owner_id": 1, "hidden": 1}))
        return list({d["owner_id"] for d in docs if not d.get("hidden")})
    if key == "circle":
        docs = await _all(db.circle_members.find({"circle_id": ref, "status": {"$in": ["active", "muted"]}}, {"user_id": 1}))
        return [d["user_id"] for d in docs]
    if key == "challenge":
        docs = await _all(db.challenge_participants.find({"challenge_id": ref}, {"user_id": 1}))
        return [d["user_id"] for d in docs]
    if key == "campaign_rest":
        docs = await _all(db.campaign_deliveries.find({"campaign_id": ref, "status": "sent", "came_back_at": None}, {"user_id": 1}))
        return [d["user_id"] for d in docs]
    return None


async def members(db, key: str, ref=None, now: datetime | None = None) -> list[dict]:
    """The members in a group, most recently active first."""
    now = now or _now()
    if key in STATE_OF:
        query = {"engagement_state": STATE_OF[key]}
    elif key == "new":
        query = {"engagement_state": "new"}
    elif key == "everyone":
        query = {}
    else:
        ids = await _ids_for(db, key, ref, now)
        if ids is None:
            return []
        query = {"_id": {"$in": ids}}
    users = await _all(db.users.find(query, FIELDS))
    out = [u for u in users if not u.get("deleted") and not suspended(u)]
    floor = datetime.min.replace(tzinfo=timezone.utc)
    out.sort(key=lambda u: _aware(u.get("last_active_at")) or floor, reverse=True)
    return out


async def counts(db, now: datetime | None = None) -> dict[str, int]:
    now = now or _now()
    keys = list(FOLLOW_UPS)
    found = await asyncio.gather(*(members(db, k, None, now) for k in keys))
    return {k: len(v) for k, v in zip(keys, found)}


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def reach(db, users: list[dict], now: datetime | None = None) -> dict:
    """Who can be reached, and how, for a list of members.

    Returns {user_id: {"in_app", "email", "opted_out", "email_off", "recent"}}.
    "Opted out of follow-ups" means both in-app and email are off for
    "Encouragement from Becoming" in their notification settings.
    """
    now = now or _now()
    ids = [u["_id"] for u in users]
    settings_docs, recent_logs = await asyncio.gather(
        _all(db.user_settings.find({"user_id": {"$in": ids}})),
        _all(db.reminder_log.find({"user_id": {"$in": ids}, "becoming": True, "created_at": {"$gte": now - timedelta(days=RECENT_DAYS)}}, {"user_id": 1})),
    )
    by_user = {s["user_id"]: s for s in settings_docs}
    recent = {r["user_id"] for r in recent_logs}
    out = {}
    for u in users:
        notifications, general = merge(by_user.get(u["_id"]))
        choice = notifications.get("becoming", {})
        email_off = bool(general.get("email_off")) or not choice.get("email")
        in_app = bool(choice.get("in_app"))
        email = not email_off and bool(u.get("email_verified"))
        out[u["_id"]] = {
            "in_app": in_app,
            "email": email,
            "opted_out": not in_app and not choice.get("email"),
            "email_off": email_off,
            "recent": u["_id"] in recent,
        }
    return out


def summary(users: list[dict], reachable: dict) -> dict:
    total = len(users)
    opted = sum(1 for u in users if reachable[u["_id"]]["opted_out"])
    recent = sum(1 for u in users if not reachable[u["_id"]]["opted_out"] and reachable[u["_id"]]["recent"])
    return {
        "total": total,
        "reachable": total - opted,
        "opted_out": opted,
        "recent": recent,
        "will_receive": total - opted - recent,
        "in_app": sum(1 for u in users if reachable[u["_id"]]["in_app"]),
        "email": sum(1 for u in users if reachable[u["_id"]]["email"]),
        "email_off": sum(1 for u in users if not reachable[u["_id"]]["opted_out"] and reachable[u["_id"]]["email_off"]),
    }
