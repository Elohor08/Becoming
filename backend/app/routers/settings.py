"""Settings (PRD 14): privacy defaults, notification choices, your data.

Notification choices live in app/services/prefs.py and decide what the
reminder job and in-app notifications send. "Public profile" is the same switch as "Who can see
your profile" in Edit profile.
"""

import asyncio
from datetime import date, datetime, timezone
from typing import Literal

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field

from app.auth import password_hasher
from app.deps import CurrentUser
from app.services import media
from app.services.age import birth_problem, is_minor
from app.services.prefs import NOTIFICATION_KEYS, PUSH_ONLY, WHEN, merge

router = APIRouter(prefix="/api/settings", tags=["Settings"])

DEFAULT_PRIVACY = {"journeys_public": False, "boards_public": False, "discoverable": True, "partner_requests": True, "messages_from": "everyone", "show_online": True}

# Everything a member owns, for "Download your data" and "Delete account".
OWNED = [
    ("admin_codes", "user_id"),
    ("role_invites", "user_id"),
    ("campaign_deliveries", "user_id"),
    ("programmes", "owner_id"),
    ("badges", "owner_id"),
    ("journeys", "owner_id"),
    ("journey_drafts", "owner_id"),
    ("goals", "owner_id"),
    ("milestones", "owner_id"),
    ("identities", "owner_id"),
    ("habits", "owner_id"),
    ("habit_logs", "owner_id"),
    ("tasks", "owner_id"),
    ("journal_entries", "owner_id"),
    ("weekly_goals", "owner_id"),
    ("month_notes", "owner_id"),
    ("vision_boards", "owner_id"),
    ("vision_images", "owner_id"),
    ("uploads", "owner_id"),
    ("posts", "author_id"),
    ("reactions", "user_id"),
    ("saved_posts", "user_id"),
    ("follows", "follower_id"),
    ("comment_reactions", "user_id"),
    ("circle_members", "user_id"),
    ("join_requests", "user_id"),
    ("notifications", "user_id"),
    ("blocks", "blocker_id"),
    ("reports", "reporter_id"),
    ("messages", "sender_id"),
    ("conversation_members", "user_id"),
    ("partner_checkins", "author_id"),
    ("partner_nudges", "from_id"),
    ("challenge_checkins", "user_id"),
    ("challenge_participants", "user_id"),
    ("event_registrations", "user_id"),
    ("post_views", "user_id"),
    ("ai_settings", "user_id"),
    ("ai_conversations", "owner_id"),
    ("ai_messages", "owner_id"),
    ("ai_saved", "owner_id"),
    ("ai_usage", "owner_id"),
    ("ai_memories", "owner_id"),
    ("ai_memory_forgotten", "owner_id"),
    ("ai_daily", "owner_id"),
    ("ai_reviews", "owner_id"),
    ("reminder_log", "user_id"),
    ("email_outbox", "user_id"),
    ("activity_events", "owner_id"),
    ("year_plans", "owner_id"),
    ("plan_checkins", "owner_id"),
    ("plan_weeks", "owner_id"),
    ("milestone_shares", "owner_id"),
    ("push_subscriptions", "user_id"),
    ("profiles", "user_id"),
    ("user_settings", "user_id"),
]
# Downloaded too, but deleted with more care (see delete_account).
EXPORT_ONLY = [("comments", "author_id"), ("circles", "owner_id")]
# Never included in the download: secrets and security records.
HIDDEN_FIELDS = {"password_hash", "token_version", "username_lower"}


class Channels(BaseModel):
    in_app: bool = True
    email: bool = False
    push: bool = True
    when: str | None = None


HHMM = r"^([01]\d|2[0-3]):[0-5]\d$"


class General(BaseModel):
    quiet_on: bool = True
    quiet_start: str = Field(default="22:00", pattern=HHMM)
    quiet_end: str = Field(default="07:00", pattern=HHMM)
    paused_until: str | None = Field(default=None, pattern=r"^(always|\d{4}-\d{2}-\d{2})$")
    bundle: bool = False
    email_off: bool = False


class Privacy(BaseModel):
    public_profile: bool = True
    journeys_public: bool = False
    boards_public: bool = False
    discoverable: bool = True
    partner_requests: bool = True
    # Who can message me: anyone (strangers arrive as requests), only people
    # I'm connected with, or only people I follow.
    messages_from: Literal["everyone", "connected", "following"] = "everyone"
    # Online dot and "typing…" in chats (Step 46). Off hides theirs from me too.
    show_online: bool = True


class SettingsInput(BaseModel):
    privacy: Privacy
    notifications: dict[str, Channels] = Field(default_factory=dict)
    general: General | None = None


class DeleteInput(BaseModel):
    password: str = Field(min_length=1, max_length=128)


async def settings_out(db, user: dict) -> dict:
    saved = await db.user_settings.find_one({"user_id": user["_id"]}) or {}
    profile = await db.profiles.find_one({"user_id": user["_id"]}) or {}
    privacy = {**DEFAULT_PRIVACY, **(saved.get("privacy") or {})}
    notifications, general = merge(saved)
    return {
        "privacy": {
            "public_profile": profile.get("visibility", "public") == "public",
            **privacy,
            # Under-18s only hear from people they follow (Step 43).
            **({"messages_from": "following"} if is_minor(user) else {}),
        },
        "birth_date": user.get("birth_date"),
        "under_18": is_minor(user),
        "notifications": notifications,
        "general": general,
        "options": WHEN,
        "email": user["email"],
        "pending_email": user.get("pending_email"),
    }


@router.get("")
async def get_settings(user: CurrentUser, request: Request):
    return await settings_out(request.app.state.db, user)


@router.put("")
async def save_settings(data: SettingsInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    privacy = data.privacy.model_dump()
    public_profile = privacy.pop("public_profile")
    before = await db.user_settings.find_one({"user_id": user["_id"]}) or {}
    was_showing = (before.get("privacy") or {}).get("show_online", True) is not False
    if is_minor(user):
        privacy["messages_from"] = "following"
    notifications = {}
    for key in NOTIFICATION_KEYS:
        if key in data.notifications:
            chosen = data.notifications[key].model_dump()
            if key not in WHEN or chosen["when"] not in WHEN[key]:
                chosen["when"] = WHEN[key][0] if key in WHEN else None
            if key in PUSH_ONLY:
                chosen.update(in_app=False, email=False)
            notifications[key] = chosen
    values = {"privacy": privacy, "notifications": notifications, "updated_at": datetime.now(timezone.utc)}
    if data.general is not None:
        values["general"] = data.general.model_dump()
    await db.user_settings.update_one(
        {"user_id": user["_id"]},
        {"$set": values, "$setOnInsert": {"user_id": user["_id"]}},
        upsert=True,
    )
    await db.profiles.update_one(
        {"user_id": user["_id"]},
        {"$set": {"visibility": "public" if public_profile else "private"}, "$setOnInsert": {"user_id": user["_id"]}},
        upsert=True,
    )
    if was_showing != privacy["show_online"]:
        from app.routers.live import refresh_presence  # Avoids an import loop.

        await refresh_presence(db, user["_id"])
    return await settings_out(db, user)


class BirthDateInput(BaseModel):
    birth_date: str = Field(min_length=10, max_length=10)


@router.put("/birth-date")
async def add_birth_date(data: BirthDateInput, user: CurrentUser, request: Request):
    """For members who joined before dates of birth were asked. Once given it
    can't be changed here, so the protections for under-18s can't be
    switched off by editing it; mistakes are fixed by writing to us."""
    db = request.app.state.db
    if user.get("birth_date"):
        raise HTTPException(status_code=409, detail="Your date of birth is already saved. To correct it, write to us from the Privacy page.")
    problem = birth_problem(data.birth_date)
    if problem:
        raise HTTPException(status_code=422, detail=problem)
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"birth_date": data.birth_date}})
    user["birth_date"] = data.birth_date
    return await settings_out(db, user)


async def _leave_community(db, user: dict) -> None:
    """Circles and replies, before everything else goes."""
    from app.routers.circles import remove_circle
    from app.routers.comments import remove_comment
    from app.services.circle_access import recount_members

    # Circles this member owns pass to the longest-serving admin, then
    # moderator, then member. A circle with nobody else in it is deleted.
    rank = {"admin": 0, "moderator": 1, "member": 2}
    async for circle in db.circles.find({"owner_id": user["_id"]}):
        others = [m async for m in db.circle_members.find({"circle_id": circle["_id"], "user_id": {"$ne": user["_id"]}, "status": {"$in": ["active", "muted"]}})]
        if not others:
            await remove_circle(db, circle)
            continue
        heir = min(others, key=lambda m: (rank.get(m["role"], 3), m["joined_at"]))
        await db.circle_members.update_one({"_id": heir["_id"]}, {"$set": {"role": "owner", "status": "active"}})
        await db.circles.update_one({"_id": circle["_id"]}, {"$set": {"owner_id": heir["user_id"]}})
    joined = [m["circle_id"] async for m in db.circle_members.find({"user_id": user["_id"]})]
    await db.circle_members.delete_many({"user_id": user["_id"]})
    for circle_id in joined:
        await recount_members(db, circle_id)

    # Replies on this member's own posts go with the posts.
    own_posts = [p["_id"] async for p in db.posts.find({"author_id": user["_id"]})]
    if own_posts:
        replies = [c["_id"] async for c in db.comments.find({"post_id": {"$in": own_posts}})]
        await db.comment_reactions.delete_many({"comment_id": {"$in": replies}})
        await db.comments.delete_many({"post_id": {"$in": own_posts}})
    # Their replies elsewhere: removed, or blanked where others answered them.
    async for comment in db.comments.find({"author_id": user["_id"], "deleted": {"$ne": True}}):
        await remove_comment(db, comment)
    # Encouragements they gave to replies come off the counts.
    encouraged = [r["comment_id"] async for r in db.comment_reactions.find({"user_id": user["_id"]})]
    await db.comment_reactions.delete_many({"user_id": user["_id"]})
    for comment_id in set(encouraged):
        count = await db.comment_reactions.count_documents({"comment_id": comment_id})
        await db.comments.update_one({"_id": comment_id}, {"$set": {"encourage_count": count}})


def _plain(value):
    """Database values as JSON: ids as text, dates as ISO strings."""
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, dict):
        return {key: _plain(item) for key, item in value.items() if key not in HIDDEN_FIELDS}
    if isinstance(value, list):
        return [_plain(item) for item in value]
    return value


@router.get("/export")
async def export_data(user: CurrentUser, request: Request):
    """Everything you've put into Becoming, as one JSON file."""
    db = request.app.state.db
    data = {"exported_at": datetime.now(timezone.utc).isoformat(), "account": _plain(user)}
    for name, field in OWNED + EXPORT_ONLY:
        data[name] = [_plain(doc) async for doc in db[name].find({field: user["_id"]})]
    return data


@router.post("/delete-account", status_code=status.HTTP_204_NO_CONTENT)
async def delete_account(data: DeleteInput, user: CurrentUser, request: Request):
    """Deletes the account and everything in it, for good. Asks for the
    password again so a borrowed, signed-in phone can't do it."""
    if not password_hasher.verify(data.password, user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="That password isn't right.")
    db = request.app.state.db
    await _leave_community(db, user)
    from app.routers.partners import end_all_for

    await end_all_for(db, user["_id"])
    from app.routers.challenges import forget_creator

    await forget_creator(db, user["_id"])
    # Photos are stored in Cloudinary too: take them away first.
    photos = [d["public_id"] async for d in db.vision_images.find({"owner_id": user["_id"]})]
    files = [(d["public_id"], d.get("resource", "image")) async for d in db.uploads.find({"owner_id": user["_id"]})]
    shared = [d["image_public_id"] async for d in db.milestone_shares.find({"owner_id": user["_id"]}) if d.get("image_public_id")]
    await asyncio.gather(
        *(media.destroy(public_id, kind="upload") for public_id in shared),
        *(media.destroy(public_id) for public_id in photos),
        *(media.destroy(public_id, resource) for public_id, resource in files),
    )
    # Encouragements given to other people's posts come off their counts,
    # and reactions or saves on this member's posts go with the posts.
    encouraged = [r["post_id"] async for r in db.reactions.find({"user_id": user["_id"]})]
    own_posts = [p["_id"] async for p in db.posts.find({"author_id": user["_id"]})]
    await asyncio.gather(
        *(db[name].delete_many({field: user["_id"]}) for name, field in OWNED),
        db.follows.delete_many({"followee_id": user["_id"]}),
        db.blocks.delete_many({"blocked_id": user["_id"]}),
        db.reports.delete_many({"target_user_id": user["_id"]}),
        db.reactions.delete_many({"post_id": {"$in": own_posts}}),
        db.saved_posts.delete_many({"post_id": {"$in": own_posts}}),
        db.auth_tokens.delete_many({"user_id": user["_id"]}),
    )
    for post_id in set(encouraged) - set(own_posts):
        count = await db.reactions.count_documents({"post_id": post_id})
        await db.posts.update_one({"_id": post_id}, {"$set": {"encourage_count": count}})
    await db.users.delete_many({"_id": user["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)
