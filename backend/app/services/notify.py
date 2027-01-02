"""In-app notifications (Notifications.html).

Each notification stores ids and a short snippet, never the private text of
anything else. Names are looked up when the list is read, so a renamed or
deleted account shows correctly.

Who gets what follows Settings → Reminders and notifications: "In-app" for
this list, "Email" for an email (queued in app/services/outbox.py, so quiet
hours, pause and the daily summary apply). Messages about a moderator's
action on you are always delivered in the app: they're about your account.
Reminders (habits, deadlines, reviews, challenges) are sent by
app/services/reminders.py.

Encouragements on the same post or reply are grouped while unread:
"Tunde and 3 others encouraged your post".
"""

from datetime import datetime, timezone

from app.services import push
from app.services.blocks import is_blocked
from app.services.prefs import load

# kind → (Settings key that controls it, or None for always; filter tab)
KINDS = {
    "post_encouraged": ("encouragements", "people"),
    "comment_encouraged": ("encouragements", "people"),
    "post_reply": ("comments", "people"),
    # Someone reposted your post to their followers (Step 64).
    "post_reposted": ("encouragements", "people"),
    "comment_reply": ("comments", "people"),
    "new_follower": ("followers", "people"),
    # Someone joined from your invite link (Step 44).
    "invite_joined": ("followers", "people"),
    "join_request": ("circles", "circles"),
    "request_approved": ("circles", "circles"),
    "role_changed": ("circles", "circles"),
    "mod_action": (None, "circles"),
    "content_removed": (None, "circles"),
    "partner_invite": ("accountability", "people"),
    "partner_accepted": ("accountability", "people"),
    "partner_checkin": ("accountability", "people"),
    "partner_nudge": ("accountability", "people"),
    "partner_might_need": ("accountability", "people"),
    # Reminders and journey updates (Step 18). Tab "you": shown under All.
    "next_stop": ("milestones", "you"),
    "milestone_cheer": ("encouragements", "people"),
    "habit_reminder": ("reminders", "you"),
    "deadline": ("deadlines", "you"),
    "weekly_reflection": ("weekly_summary", "you"),
    "monthly_review": ("monthly_review", "you"),
    "challenge_prompt": ("challenges", "you"),
    # Encouragement from Becoming (Step 19, engagement.py).
    "becoming": ("becoming", "you"),
    # From the Becoming team (Step 23, admin tools). Always delivered.
    "role_invite": (None, "circles"),
    "team_warning": (None, "you"),
    "community_status": (None, "circles"),
    "report_returned": (None, "circles"),
    # Campaigns and announcements (Step 24, services/campaigns.py writes these itself).
    "team_message": ("becoming", "you"),
    # Circle activities and events (Step 28).
    "circle_announcement": ("circles", "circles"),
    "event_new": ("events", "circles"),
    "event_reminder": ("events", "circles"),
    "event_message": ("events", "circles"),
    "event_cancelled": ("events", "circles"),
    "plan_checkin": ("plan", "you"),
    "quarter_done": ("plan", "you"),
}

# What the email says when someone chose email for these. Circle activity
# goes out as one daily digest instead (reminders.py).
EMAILS = {
    "post_reply": ("{name} replied to your post", "{name} replied to your post{quote}"),
    "comment_reply": ("{name} replied to you", "{name} replied to your comment{quote}"),
    "new_follower": ("{name} followed you", "{name} started following you on Becoming."),
    "post_encouraged": ("{name} encouraged your post", "{name} encouraged your post."),
    "post_reposted": ("{name} reposted your post", "{name} shared your post with the community."),
    "comment_encouraged": ("{name} encouraged your reply", "{name} encouraged your reply."),
    "partner_invite": ("{name} invited you to be partners", "{name} invited you to be accountability partners."),
    "partner_accepted": ("{name} is now your partner", "{name} accepted your accountability partner invitation."),
    "partner_checkin": ("{name} wrote a check-in", "{name} wrote a check-in{quote}"),
    "partner_nudge": ("{name} nudged you", "{name} nudged you{quote}"),
    "next_stop": ("Your next stop is ready", "Your next stop is ready: {snippet}"),
    "milestone_cheer": ("{name} cheered you on", "{name} cheered you on for {snippet}."),
}
EMAIL_LINKS = {"new_follower": "/notifications", "partner_invite": "/community/connections"}
# What a push says: (title, line). Fill-ins: {name} (who did it), {snippet},
# and anything in `extra` ({title}, {month}...). Unknown fill-ins are blank.
PUSH = {
    "post_encouraged": ("{name} encouraged your post", "{snippet}"),
    "post_reposted": ("{name} reposted your post", "{snippet}"),
    "comment_encouraged": ("{name} encouraged your reply", "{snippet}"),
    "post_reply": ("{name} replied to your post", "{snippet}"),
    "comment_reply": ("{name} replied to you", "{snippet}"),
    "new_follower": ("{name} followed you", "See who's walking alongside you."),
    "invite_joined": ("{name} joined Becoming from your invite", "You now follow each other."),
    "join_request": ("{name} asked to join your circle", "{snippet}"),
    "request_approved": ("You're in", "Your request to join {snippet} was approved."),
    "role_changed": ("Your circle role changed", "{snippet}"),
    "mod_action": ("A note from your circle's moderators", "{snippet}"),
    "content_removed": ("Something you posted was removed", "{snippet}"),
    "partner_invite": ("{name} invited you to be partners", "{snippet}"),
    "partner_accepted": ("{name} is now your partner", "You can see each other's progress."),
    "partner_checkin": ("{name} wrote a check-in", "{snippet}"),
    "partner_nudge": ("{name} nudged you", "{snippet}"),
    "partner_might_need": ("{name} might need some encouragement", "{snippet}"),
    "next_stop": ("Your next stop is ready", "{snippet}"),
    "milestone_cheer": ("{name} cheered you on", "{snippet}"),
    "deadline": ("Coming up", "{snippet}"),
    "challenge_prompt": ("Day {day} of {title}", "Check in when you've done today's step."),
    "role_invite": ("You've been invited to help run Becoming", "{snippet}"),
    "team_warning": ("A message from the Becoming team", "{snippet}"),
    "community_status": ("An update about your circle", "{snippet}"),
    "report_returned": ("An update on your report", "{snippet}"),
    "circle_announcement": ("{name} posted an announcement", "{snippet}"),
    "event_new": ("New event: {snippet}", "{circle}"),
    "event_reminder": ("{title} starts {when}", "{circle}"),
    "event_message": ("{name} sent a message about {title}", "{snippet}"),
    "event_cancelled": ("Event cancelled", "{snippet}"),
    "plan_checkin": ("Your {month} check-in is ready", "15 minutes to look back and adjust your plan."),
    "quarter_done": ("Quarter {quarter} is done", "See what you reached and start Q{next}."),
}


class _Blank(dict):
    def __missing__(self, key):
        return ""


async def _push(db, user_id, kind: str, actor_id, data: dict, group) -> None:
    if not await push.has_devices(db, user_id):
        return
    actor = await db.users.find_one({"_id": actor_id}, {"name": 1}) if actor_id is not None else None
    fill = _Blank({**(data.get("extra") or {}), "name": (actor or {}).get("name") or "Someone", "snippet": data.get("snippet") or ""})
    title, line = PUSH.get(kind, ("Becoming", "{snippet}"))
    link = data.get("link") or EMAIL_LINKS.get(kind) or (f"/community/posts/{data['post_id']}" if data.get("post_id") else "/notifications")
    tag = f"{kind}:{group}" if group is not None else None
    await push.push(db, user_id, KINDS[kind][0], title.format_map(fill).strip(), line.format_map(fill).strip() or None, link, tag=tag)


GROUPED = {"post_encouraged", "post_reposted", "comment_encouraged", "milestone_cheer", "join_request", "partner_checkin"}
MAX_ACTORS = 5
SNIPPET = 90


def snippet(text: str | None) -> str | None:
    text = " ".join((text or "").split())
    if not text:
        return None
    return text if len(text) <= SNIPPET else text[: SNIPPET - 1].rstrip() + "…"


async def _wants(db, user_id, kind: str) -> bool:
    setting = KINDS[kind][0]
    if setting is None:
        return True
    notifications, _ = await load(db, user_id)
    return notifications.get(setting, {}).get("in_app", True)


async def _email(db, user_id, kind: str, actor_id, data: dict) -> None:
    from app.services.outbox import queue_email  # Avoids an import loop.

    if kind not in EMAILS:
        return
    actor = await db.users.find_one({"_id": actor_id}) if actor_id is not None else None
    name = (actor or {}).get("name") or "Someone"
    quote = f": \u201c{data['snippet']}\u201d" if data.get("snippet") else "."
    subject, line = EMAILS[kind]
    link = data.get("link") or EMAIL_LINKS.get(kind) or (f"/community/posts/{data['post_id']}" if data.get("post_id") else "/notifications")
    if data.get("partnership_id") and kind in ("partner_accepted", "partner_checkin", "partner_might_need"):
        link = f"/community/connections/partners/{data['partnership_id']}"
    fill = {"name": name, "quote": quote, "snippet": data.get("snippet") or ""}
    await queue_email(db, user_id, KINDS[kind][0], subject.format(**fill), line.format(**fill), link)


async def notify(db, user_id, kind: str, actor_id=None, *, group=None, **data) -> None:
    """Tells user_id something happened. Never notifies you about yourself,
    or about someone either of you blocked."""
    if actor_id is not None and actor_id == user_id:
        return
    if actor_id is not None and await is_blocked(db, user_id, actor_id):
        return
    if KINDS[kind][0] is not None:
        await _email(db, user_id, kind, actor_id, data)
    await _push(db, user_id, kind, actor_id, data, group)
    if not await _wants(db, user_id, kind):
        return
    now = datetime.now(timezone.utc)
    if kind in GROUPED and group is not None:
        existing = await db.notifications.find_one({"user_id": user_id, "kind": kind, "group": group, "read": False})
        if existing:
            actors = [a for a in existing.get("actor_ids", []) if a != actor_id]
            actors = ([actor_id] + actors)[:MAX_ACTORS] if actor_id is not None else actors
            others = existing.get("count", 1) + (0 if actor_id in existing.get("actor_ids", []) else 1)
            await db.notifications.update_one(
                {"_id": existing["_id"]}, {"$set": {"actor_ids": actors, "count": others, "created_at": now, **data}}
            )
            return
    await db.notifications.insert_one(
        {
            "user_id": user_id,
            "kind": kind,
            "tab": KINDS[kind][1],
            "group": group,
            "actor_ids": [actor_id] if actor_id is not None else [],
            "count": 1,
            "read": False,
            "created_at": now,
            **data,
        }
    )


async def take_back(db, user_id, kind: str, actor_id, group) -> None:
    """Un-encouraging soon after: the person drops out of an unread group."""
    existing = await db.notifications.find_one({"user_id": user_id, "kind": kind, "group": group, "read": False})
    if not existing or actor_id not in existing.get("actor_ids", []):
        return
    actors = [a for a in existing["actor_ids"] if a != actor_id]
    if not actors:
        await db.notifications.delete_many({"_id": existing["_id"]})
    else:
        await db.notifications.update_one({"_id": existing["_id"]}, {"$set": {"actor_ids": actors, "count": max(existing.get("count", 1) - 1, len(actors))}})
