"""Community posts (PRD 20): progress, questions, lessons and wins.

Who sees a post:
- Its author, always.
- Anyone signed in, for a public post, while the author's profile is public.
  When an author makes their profile private, their posts disappear from
  the community until they make it public again.
- Members of the circle, for a post shared to a Growth Circle. Circle posts
  never appear anywhere outside the circle.

A check-in is a circle post marked with the week it belongs to.

A post can carry up to four pictures (Step 64; older posts have one), one
link, and a connected journey, which must
be one of the author's public journeys. It can also carry one of the
author's habits (Step 63): the card shows only its name, how often it's done
and the current streak, worked out each time the post is shown. Sharing a completed milestone makes a
"Celebrating a win" post with the milestone attached. The journey and
milestone cards are worked out each time a post is shown, so they vanish if
the journey is made private or the milestone is un-completed.

Reposting (Step 64): a public post can be reposted, with or without a few
words of your own. The repost is a new post that points at the original
(repost_of); it shows the original as a small card for as long as the
viewer may see it. Reposting a repost reposts the original. Each person
reposts a post once; deleting the repost takes it back.
"""

import asyncio
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, field_validator
from pymongo.errors import DuplicateKeyError

from app.deps import CurrentUser
from app.routers.uploads import owned_upload, remove_upload_id
from app.services.circle_access import is_member, load_circle, membership, require_can_post, require_open
from app.services.days import Today, iso
from app.services.owned import object_id
from app.services.blocks import blocked_ids, is_blocked
from app.services.notify import notify, snippet, take_back
from app.services.people import person_cards, visible_users
from app.services.progress import progress_by_journey

router = APIRouter(prefix="/api/posts", tags=["Posts"])

PostType = Literal["progress", "advice", "lesson", "win", "resource", "question", "new_journey"]
MAX_POSTS_PER_HOUR = 20
MAX_PICTURES = 4


class PostInput(BaseModel):
    type: PostType
    body: str = Field(default="", max_length=2000)
    link: str | None = Field(default=None, max_length=300)
    image_upload_id: str | None = None
    # Up to four pictures (Step 64). image_upload_id still works alone.
    image_upload_ids: list[str] = Field(default_factory=list, max_length=MAX_PICTURES)
    # Repost a public post (Step 64). The words are optional then.
    repost_of: str | None = None
    journey_id: str | None = None
    milestone_id: str | None = None
    # Share progress on a habit (Step 63).
    habit_id: str | None = None
    # Share to a Growth Circle instead of publicly.
    circle_id: str | None = None
    # A weekly check-in (circle posts only).
    checkin: bool = False

    @field_validator("body")
    @classmethod
    def tidy_body(cls, value: str) -> str:
        return value.strip()

    @field_validator("link")
    @classmethod
    def check_link(cls, value: str | None) -> str | None:
        value = (value or "").strip()
        if not value:
            return None
        if any(c.isspace() for c in value) or "<" in value or ">" in value or '"' in value:
            raise ValueError("Use a web address without spaces.")
        if not value.lower().startswith(("http://", "https://")):
            if ":" in value.split("/")[0]:
                raise ValueError("Use a normal web address.")
            value = f"https://{value}"
        return value


async def can_see_post(db, post: dict, viewer: dict) -> bool:
    if post["author_id"] == viewer["_id"]:
        return True
    if await is_blocked(db, post["author_id"], viewer["_id"]):
        return False
    if post.get("circle_id"):
        return is_member(await membership(db, post["circle_id"], viewer["_id"]))
    if post.get("visibility") != "public":
        return False
    return post["author_id"] in await visible_users(db, [post["author_id"]], viewer["_id"])


async def get_visible_post(db, post_id: str, viewer: dict) -> dict:
    post = await db.posts.find_one({"_id": object_id(post_id, "post")})
    if not post or not await can_see_post(db, post, viewer):
        raise HTTPException(status_code=404, detail="We couldn't find that post.")
    return post


async def visible_posts(db, posts: list[dict], viewer: dict) -> list[dict]:
    """The posts the viewer may see, keeping their order (see can_see_post)."""
    from app.services.circle_access import my_circle_ids

    mine, shown, blocked = await asyncio.gather(
        my_circle_ids(db, viewer["_id"]),
        visible_users(db, [p["author_id"] for p in posts if not p.get("circle_id")], viewer["_id"]),
        blocked_ids(db, viewer["_id"]),
    )
    out = []
    for post in posts:
        if post["author_id"] == viewer["_id"]:
            out.append(post)
        elif post.get("circle_id"):
            if post["circle_id"] in mine and post["author_id"] not in blocked:
                out.append(post)
        elif post.get("visibility") == "public" and post["author_id"] in shown:
            out.append(post)
    return out


def _utc(value: datetime) -> datetime:
    """Marked as UTC so browsers show the right local time."""
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def posts_out(db, posts: list[dict], viewer: dict, top_replies: bool = False, _inner: bool = False) -> list[dict]:
    """Posts as pages show them, with a handful of queries however many.
    With top_replies, each post carries its most encouraged reply."""
    if not posts:
        return []
    ids = [p["_id"] for p in posts]
    # Reposts carry the original as a card, while the viewer may see it.
    originals: dict = {}
    original_ids = list({p["repost_of"] for p in posts if p.get("repost_of")}) if not _inner else []
    if original_ids:
        found = [d async for d in db.posts.find({"_id": {"$in": original_ids}})]
        shown = await visible_posts(db, found, viewer)
        originals = {o["id"]: o for o in await posts_out(db, shown, viewer, _inner=True)}
    mine_reposted = {
        d["repost_of"] async for d in db.posts.find({"author_id": viewer["_id"], "repost_of": {"$in": ids}})
    }
    journey_ids = list({p["journey_id"] for p in posts if p.get("journey_id")})
    milestone_ids = [p["milestone_id"] for p in posts if p.get("milestone_id")]
    circle_ids = list({p["circle_id"] for p in posts if p.get("circle_id")})
    habit_ids = list({p["habit_id"] for p in posts if p.get("habit_id")})
    replied = [p["_id"] for p in posts if p.get("reply_count")] if top_replies else []

    async def docs(collection, flt, wanted):
        return [d async for d in collection.find(flt)] if wanted else []

    # Independent lookups run together: each is a trip to the database.
    authors, reactions, saves, journey_docs, milestone_docs, circle_docs, reply_docs, blocked = await asyncio.gather(
        person_cards(db, [p["author_id"] for p in posts], viewer["_id"]),
        docs(db.reactions, {"post_id": {"$in": ids}, "user_id": viewer["_id"]}, True),
        docs(db.saved_posts, {"post_id": {"$in": ids}, "user_id": viewer["_id"]}, True),
        docs(db.journeys, {"_id": {"$in": journey_ids}, "visibility": "public"}, journey_ids),
        docs(db.milestones, {"_id": {"$in": milestone_ids}, "completed_on": {"$ne": None}}, milestone_ids),
        docs(db.circles, {"_id": {"$in": circle_ids}}, circle_ids),
        docs(db.comments, {"post_id": {"$in": replied}, "parent_id": None, "deleted": {"$ne": True}, "encourage_count": {"$gte": 1}}, replied),
        blocked_ids(db, viewer["_id"]),
    )
    reply_docs = [r for r in reply_docs if r["author_id"] not in blocked]
    habit_cards = await _habit_cards(db, habit_ids) if habit_ids else {}
    circles = {c["_id"]: c for c in circle_docs}
    best: dict = {}
    for reply in reply_docs:
        current = best.get(reply["post_id"])
        if not current or reply.get("encourage_count", 0) > current.get("encourage_count", 0):
            best[reply["post_id"]] = reply
    reply_authors = await person_cards(db, [r["author_id"] for r in best.values()], viewer["_id"]) if best else {}
    encouraged = {r["post_id"] for r in reactions}
    saved = {s["post_id"] for s in saves}
    journeys = {j["_id"]: j for j in journey_docs}
    milestones = {m["_id"]: m for m in milestone_docs}
    by_owner: dict = {}
    for j in journeys.values():
        by_owner.setdefault(j["owner_id"], []).append(j["_id"])
    progress: dict = {}
    for part in await asyncio.gather(*(progress_by_journey(db, owner_id, owned) for owner_id, owned in by_owner.items())):
        progress.update(part)

    out = []
    for post in posts:
        author = authors.get(post["author_id"])
        if not author:
            continue
        journey = journeys.get(post.get("journey_id"))
        journey_card = None
        if journey and journey["owner_id"] == post["author_id"]:
            stops = progress.get(journey["_id"], {})
            journey_card = {
                "title": journey["title"],
                "category": journey["category"],
                "stops_reached": stops.get("stops_reached", 0),
                "stops_total": stops.get("stops_total", 0),
            }
        milestone = milestones.get(post.get("milestone_id"))
        circle = circles.get(post.get("circle_id"))
        top = best.get(post["_id"])
        out.append(
            {
                "id": str(post["_id"]),
                "type": post["type"],
                "body": post["body"],
                "link": post.get("link"),
                "image_id": str(picture_ids(post)[0]) if picture_ids(post) else None,
                "image_ids": [str(i) for i in picture_ids(post)],
                # Step 64. None when not a repost; {"missing": True} when the
                # original was deleted or the viewer can't see it any more.
                "repost": (originals.get(str(post["repost_of"])) or {"missing": True}) if post.get("repost_of") and not _inner else None,
                "repost_count": post.get("repost_count", 0),
                "reposted": post["_id"] in mine_reposted,
                "visibility": post.get("visibility", "public"),
                "category": post.get("category"),
                "author": author,
                "journey": journey_card,
                # Only shown while its journey is public, like the journey card.
                "milestone": {"title": milestone["title"]} if milestone and journey_card else None,
                # Only the author's own habit, so a card can't be borrowed.
                "habit": _public_card(habit_cards.get(post.get("habit_id")), post["author_id"]),
                "encourage_count": post.get("encourage_count", 0),
                "encouraged": post["_id"] in encouraged,
                "saved": post["_id"] in saved,
                "is_mine": post["author_id"] == viewer["_id"],
                "circle": {"id": str(circle["_id"]), "name": circle["name"], "colour": circle.get("colour", "blue")} if circle else None,
                "checkin": bool(post.get("checkin_week")),
                # Pinned by the circle's admins (Step 28): announcements,
                # discussions and the introductions thread.
                "pinned": bool(post.get("pinned_at")),
                "kind": post.get("kind"),
                "reply_count": post.get("reply_count", 0),
                "top_reply": {"author": reply_authors.get(top["author_id"], {}).get("name"), "body": top["body"]} if top and top["author_id"] in reply_authors else None,
                "created_at": _utc(post["created_at"]),
                "edited": bool(post.get("edited_at")),
            }
        )
    return out


def _public_card(card: dict | None, author_id) -> dict | None:
    if not card or card["owner"] != author_id:
        return None
    return {k: v for k, v in card.items() if k != "owner"}


async def _habit_cards(db, habit_ids: list) -> dict:
    """Name, schedule and current streak of shared habits (Step 63)."""
    from app.routers.habits import _streaks, done_dates
    from app.routers.journeys import schedule_label
    from app.services.days import today_in

    habits = [h async for h in db.habits.find({"_id": {"$in": habit_ids}, "archived": False})]
    if not habits:
        return {}
    owners = {u["_id"]: u async for u in db.users.find({"_id": {"$in": list({h["owner_id"] for h in habits})}}, {"timezone": 1})}
    cards = {}
    for habit in habits:
        today = today_in((owners.get(habit["owner_id"]) or {}).get("timezone"))
        start = date.fromisoformat(habit.get("start_date") or iso(today))
        ticks = (await done_dates(db, [habit["_id"]], min(start, today - timedelta(days=400)), today)).get(habit["_id"], set())
        streak = _streaks(habit, ticks, today)
        cards[habit["_id"]] = {
            "owner": habit["owner_id"],
            "title": habit["title"],
            "schedule": schedule_label(habit),
            "category": habit.get("category"),
            "streak": streak["current"],
            "unit": streak["unit"],
        }
    return cards


@router.post("", status_code=status.HTTP_201_CREATED)
async def create_post(data: PostInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    now = datetime.now(timezone.utc)
    circle = None
    if data.circle_id:
        circle, member = await load_circle(db, data.circle_id, user)
        require_can_post(member)
        require_open(circle)
    elif data.checkin:
        raise HTTPException(status_code=422, detail="Check-ins belong to a Growth Circle.")
    if data.checkin and not circle.get("weekly_checkins"):
        raise HTTPException(status_code=422, detail="This circle doesn't hold weekly check-ins.")
    recent = await db.posts.count_documents({"author_id": user["_id"], "created_at": {"$gte": now - timedelta(hours=1)}})
    if recent >= MAX_POSTS_PER_HOUR:
        raise HTTPException(status_code=429, detail="You've posted a lot this hour. Take a breather and try again later.")

    original = await _repost_target(db, data.repost_of, user) if data.repost_of else None
    if original and circle:
        raise HTTPException(status_code=422, detail="Reposts go to everyone, not to a circle.")
    if not data.body and not original:
        raise HTTPException(status_code=422, detail="Write something to post.")

    milestone = None
    journey_id = data.journey_id
    if data.milestone_id:
        milestone = await db.milestones.find_one({"_id": object_id(data.milestone_id, "milestone"), "owner_id": user["_id"]})
        if not milestone:
            raise HTTPException(status_code=404, detail="We couldn't find that milestone.")
        if not milestone.get("completed_on"):
            raise HTTPException(status_code=422, detail="Complete the milestone before sharing it.")
        journey_id = str(milestone["journey_id"])

    journey = None
    if journey_id:
        journey = await db.journeys.find_one({"_id": object_id(journey_id, "journey"), "owner_id": user["_id"]})
        if not journey:
            raise HTTPException(status_code=404, detail="We couldn't find that journey.")
        if journey.get("visibility", "private") != "public":
            raise HTTPException(status_code=422, detail=f"“{journey['title']}” is private. Make it public to share it.")

    habit = None
    if data.habit_id:
        habit = await db.habits.find_one({"_id": object_id(data.habit_id, "habit"), "owner_id": user["_id"], "archived": False})
        if not habit:
            raise HTTPException(status_code=404, detail="We couldn't find that habit.")

    raw_ids = list(dict.fromkeys(data.image_upload_ids or ([data.image_upload_id] if data.image_upload_id else [])))
    if len(raw_ids) > MAX_PICTURES:
        raise HTTPException(status_code=422, detail=f"A post can have up to {MAX_PICTURES} pictures.")
    images = []
    for raw_id in raw_ids:
        image = await owned_upload(db, raw_id, user, "post")
        if image.get("resource") == "raw":
            raise HTTPException(status_code=422, detail="Choose a picture: a JPG, PNG or HEIC.")
        if await post_with_image(db, image["_id"]):
            raise HTTPException(status_code=422, detail="That picture is already on another post. Upload it again.")
        images.append(image["_id"])

    doc = {
        "author_id": user["_id"],
        "type": data.type,
        "body": data.body,
        "link": data.link,
        "image_upload_id": images[0] if images else None,
        "image_upload_ids": images,
        "repost_of": original["_id"] if original else None,
        "journey_id": journey["_id"] if journey else None,
        "milestone_id": milestone["_id"] if milestone else None,
        "habit_id": habit["_id"] if habit else None,
        "category": journey["category"] if journey else (habit.get("category") if habit else (circle["category"] if circle else None)),
        "visibility": "circle" if circle else "public",
        "circle_id": circle["_id"] if circle else None,
        # Weeks start on Monday, in the member's own time zone.
        "checkin_week": iso(today - timedelta(days=today.weekday())) if data.checkin else None,
        "encourage_count": 0,
        "reply_count": 0,
        "created_at": now,
        "last_activity_at": now,
    }
    if original:
        doc["type"] = original["type"]
        doc["category"] = doc["category"] or original.get("category")
    doc["_id"] = (await db.posts.insert_one(doc)).inserted_id
    if original:
        await db.posts.update_one({"_id": original["_id"]}, {"$inc": {"repost_count": 1}})
        await notify(
            db, original["author_id"], "post_reposted", user["_id"], group=original["_id"],
            post_id=original["_id"], snippet=snippet(original["body"]),
        )
    return (await posts_out(db, [doc], user))[0]


async def _repost_target(db, raw_id: str, user: dict) -> dict:
    """The public post being reposted: reposting a repost reposts the original."""
    original = await get_visible_post(db, raw_id, user)
    if original.get("repost_of"):
        original = await get_visible_post(db, str(original["repost_of"]), user)
    if original.get("circle_id") or original.get("visibility") != "public":
        raise HTTPException(status_code=422, detail="Only public posts can be reposted.")
    if original["author_id"] == user["_id"]:
        raise HTTPException(status_code=422, detail="This is your own post. Share it again with a new post instead.")
    if await db.posts.find_one({"author_id": user["_id"], "repost_of": original["_id"]}):
        raise HTTPException(status_code=409, detail="You've already reposted this.")
    return original


def picture_ids(post: dict) -> list:
    """A post's pictures: older posts keep one in image_upload_id."""
    ids = post.get("image_upload_ids") or []
    if not ids and post.get("image_upload_id"):
        ids = [post["image_upload_id"]]
    return ids


async def post_with_image(db, upload_id) -> dict | None:
    return await db.posts.find_one({"image_upload_id": upload_id}) or await db.posts.find_one({"image_upload_ids": upload_id})


class PostEdit(BaseModel):
    """Only the words and the link change; the picture and journey stay."""

    body: str = Field(min_length=1, max_length=2000)
    link: str | None = Field(default=None, max_length=300)

    tidy_body = field_validator("body")(PostInput.tidy_body.__func__)
    check_link = field_validator("link")(PostInput.check_link.__func__)


@router.patch("/{post_id}")
async def edit_post(post_id: str, data: PostEdit, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await db.posts.find_one({"_id": object_id(post_id, "post"), "author_id": user["_id"]})
    if not post:
        raise HTTPException(status_code=404, detail="We couldn't find that post.")
    if post.get("circle_id"):
        circle, member = await load_circle(db, str(post["circle_id"]), user)
        require_can_post(member)
        require_open(circle)
    if not data.body and not post.get("repost_of"):
        raise HTTPException(status_code=422, detail="Write something to post.")
    changes = {"body": data.body, "link": data.link}
    if any(post.get(k) != v for k, v in changes.items()):
        changes["edited_at"] = datetime.now(timezone.utc)
        await db.posts.update_one({"_id": post["_id"]}, {"$set": changes})
        post.update(changes)
    return (await posts_out(db, [post], user))[0]


@router.get("/saved")
async def saved_posts(user: CurrentUser, request: Request):
    db = request.app.state.db
    saves = [s async for s in db.saved_posts.find({"user_id": user["_id"]}).sort("created_at", -1).limit(100)]
    found = {p["_id"]: p async for p in db.posts.find({"_id": {"$in": [s["post_id"] for s in saves]}})} if saves else {}
    posts = [found[s["post_id"]] for s in saves if s["post_id"] in found]
    return await posts_out(db, await visible_posts(db, posts, user), user)


@router.get("/{post_id}")
async def get_post(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await get_visible_post(db, post_id, user)
    return (await posts_out(db, [post], user))[0]


async def remove_post(db, post: dict) -> None:
    """Deletes a post with its replies, reactions, saves and picture."""
    await db.notifications.delete_many({"post_id": post["_id"]})
    reply_ids = [c["_id"] async for c in db.comments.find({"post_id": post["_id"]})]
    if reply_ids:
        await db.comment_reactions.delete_many({"comment_id": {"$in": reply_ids}})
        await db.comments.delete_many({"post_id": post["_id"]})
    await db.reactions.delete_many({"post_id": post["_id"]})
    await db.saved_posts.delete_many({"post_id": post["_id"]})
    await db.post_views.delete_many({"post_id": post["_id"]})
    await db.posts.delete_many({"_id": post["_id"]})
    for upload_id in picture_ids(post):
        await remove_upload_id(db, upload_id, post["author_id"])
    if post.get("repost_of"):
        left = await db.posts.count_documents({"repost_of": post["repost_of"]})
        await db.posts.update_one({"_id": post["repost_of"]}, {"$set": {"repost_count": left}})
    # Reposts of this post stay, showing that the original is gone.


@router.delete("/{post_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_post(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await db.posts.find_one({"_id": object_id(post_id, "post"), "author_id": user["_id"]})
    if not post:
        raise HTTPException(status_code=404, detail="We couldn't find that post.")
    await remove_post(db, post)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _count(db, post_id) -> int:
    return await db.reactions.count_documents({"post_id": post_id})


@router.put("/{post_id}/encourage")
async def encourage(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await get_visible_post(db, post_id, user)
    try:
        await db.reactions.insert_one({"post_id": post["_id"], "user_id": user["_id"], "kind": "encourage", "created_at": datetime.now(timezone.utc)})
        await notify(
            db, post["author_id"], "post_encouraged", user["_id"], group=post["_id"],
            post_id=post["_id"], circle_id=post.get("circle_id"), snippet=snippet(post["body"]),
        )
    except DuplicateKeyError:
        pass
    count = await _count(db, post["_id"])
    await db.posts.update_one({"_id": post["_id"]}, {"$set": {"encourage_count": count}})
    return {"encouraged": True, "encourage_count": count}


@router.delete("/{post_id}/encourage")
async def unencourage(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await get_visible_post(db, post_id, user)
    await db.reactions.delete_many({"post_id": post["_id"], "user_id": user["_id"]})
    await take_back(db, post["author_id"], "post_encouraged", user["_id"], post["_id"])
    count = await _count(db, post["_id"])
    await db.posts.update_one({"_id": post["_id"]}, {"$set": {"encourage_count": count}})
    return {"encouraged": False, "encourage_count": count}


@router.put("/{post_id}/save")
async def save(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post = await get_visible_post(db, post_id, user)
    try:
        await db.saved_posts.insert_one({"post_id": post["_id"], "user_id": user["_id"], "created_at": datetime.now(timezone.utc)})
    except DuplicateKeyError:
        pass
    return {"saved": True}


@router.delete("/{post_id}/save")
async def unsave(post_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    post_oid = object_id(post_id, "post")
    # Unsaving works even if the post is no longer visible.
    await db.saved_posts.delete_many({"post_id": post_oid, "user_id": user["_id"]})
    return {"saved": False}
