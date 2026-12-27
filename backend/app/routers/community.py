"""The community feed and Explore (PRD 18, 20.5).

The feed is short on purpose. It holds the last two weeks, at most 50 posts,
and then says "You're all caught up" instead of scrolling for ever.

"Relevant to me" ranks by what you're working on, not by popularity. A post
moves up when you follow its author, or when it's about one of your
development categories (your interests and your journeys' categories).
Newer posts come first among equals. The number of encouragements never
changes the order.
"""

import asyncio
import math
from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Query, Request

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.routers.posts import posts_out
from app.services.circle_access import banned_circle_ids, my_circle_ids
from app.services.blocks import blocked_ids
from app.services.people import discoverable, following_ids, hidden_from_discovery, profiles_of, visible_users
from app.topics import TOPICS, topics_of

router = APIRouter(prefix="/api/community", tags=["Community"])

WINDOW = timedelta(days=14)
MAX_FEED = 50
CANDIDATES = 300


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def my_categories(db, user: dict) -> set:
    profile = (await profiles_of(db, [user["_id"]])).get(user["_id"]) or {}
    categories = set(profile.get("interests", []))
    categories |= {j["category"] async for j in db.journeys.find({"owner_id": user["_id"]})}
    return categories


@router.get("/feed")
async def feed(request: Request, user: CurrentUser, view: Literal["relevant", "following", "circles"] = "relevant"):
    db = request.app.state.db
    since = datetime.now(timezone.utc) - WINDOW
    followed, mine, circles = await asyncio.gather(following_ids(db, user["_id"]), my_categories(db, user), my_circle_ids(db, user["_id"]))
    if view == "circles":
        flt = {"circle_id": {"$in": list(circles)}, "created_at": {"$gte": since}}
    elif view == "following":
        flt = {"author_id": {"$in": list(followed | {user["_id"]})}, "created_at": {"$gte": since}}
    else:
        flt = {"created_at": {"$gte": since}}
    candidates = [p async for p in db.posts.find(flt).sort("created_at", -1).limit(CANDIDATES)]
    # Circle posts reach members only; public posts follow the author's profile.
    blocked = await blocked_ids(db, user["_id"])
    in_circles = [p for p in candidates if p.get("circle_id") and p["circle_id"] in circles and p["author_id"] not in blocked]
    public = [p for p in candidates if not p.get("circle_id") and (p.get("visibility") == "public" or p["author_id"] == user["_id"])]

    shown = await visible_users(db, [p["author_id"] for p in public], user["_id"])
    # Someone who asked not to be suggested only reaches you if you follow them.
    hidden = await hidden_from_discovery(db, [a for a in shown if a not in followed and a != user["_id"]])
    keep = {p["_id"] for p in in_circles} | {p["_id"] for p in public if p["author_id"] in shown and p["author_id"] not in hidden}
    posts = [p for p in candidates if p["_id"] in keep]

    if view == "relevant":
        author_profiles = await profiles_of(db, [p["author_id"] for p in posts])
        now = datetime.now(timezone.utc)

        def score(post: dict) -> float:
            weight = 1.0
            if post["author_id"] in followed or post["author_id"] == user["_id"]:
                weight += 3
            if post.get("circle_id"):
                weight += 3  # From one of your circles.
            if post.get("category") in mine:
                weight += 2
            elif mine & set((author_profiles.get(post["author_id"]) or {}).get("interests", [])):
                weight += 1
            hours = max((now - _aware(post["created_at"])).total_seconds() / 3600, 0)
            return weight / math.pow(hours + 2, 1.3)

        posts.sort(key=score, reverse=True)
    return {"view": view, "posts": await posts_out(db, posts[:MAX_FEED], user)}


@router.get("/discussions")
async def discussions(request: Request, user: CurrentUser):
    """Conversations in your circles, most recently active first."""
    db = request.app.state.db
    circles = await my_circle_ids(db, user["_id"])
    if not circles:
        return {"posts": [], "has_circles": False}
    blocked = await blocked_ids(db, user["_id"])
    posts = [
        p async for p in db.posts.find({"circle_id": {"$in": list(circles)}}).sort("last_activity_at", -1).limit(MAX_FEED) if p["author_id"] not in blocked
    ]
    return {"posts": await posts_out(db, posts, user), "has_circles": True}


@router.get("/explore")
async def explore(request: Request, user: CurrentUser, category: str | None = Query(default=None)):
    """Counts for Explore: people by development interest and by journey
    topic. Only public, discoverable members are counted."""
    db = request.app.state.db
    by_interest: dict = {key: set() for key in CATEGORIES}
    async for p in db.profiles.find({"visibility": {"$ne": "private"}, "interests": {"$in": list(CATEGORIES)}}):
        for key in p.get("interests", []):
            if key in by_interest:
                by_interest[key].add(p["user_id"])

    by_topic: dict = {t["key"]: set() for t in TOPICS}
    async for j in db.journeys.find({"visibility": "public"}).limit(5000):
        for key in topics_of(j["title"]):
            by_topic[key].add(j["owner_id"])

    everyone = set().union(*by_interest.values(), *by_topic.values())
    allowed = set(await discoverable(db, list(everyone), user["_id"]))

    banned = await banned_circle_ids(db, user["_id"])
    circles_by_interest: dict = {}
    circles_by_topic: dict = {}
    async for c in db.circles.find({}).limit(5000):
        if c["_id"] in banned:
            continue
        circles_by_interest[c["category"]] = circles_by_interest.get(c["category"], 0) + 1
        for key in c.get("topic_keys", []):
            circles_by_topic[key] = circles_by_topic.get(key, 0) + 1

    mine: dict = {}
    async for j in db.journeys.find({"owner_id": user["_id"]}):
        for key in topics_of(j["title"]):
            mine.setdefault(key, j["title"])

    return {
        "interests": [
            {"key": key, "people": len(ids & allowed), "circles": circles_by_interest.get(key, 0)}
            for key, ids in by_interest.items()
            if not category or key == category
        ],
        "topics": [
            {"key": t["key"], "label": t["label"], "category": t["category"], "people": len(by_topic[t["key"]] & allowed), "circles": circles_by_topic.get(t["key"], 0), "yours": mine.get(t["key"])}
            for t in TOPICS
            if not category or t["category"] == category
        ],
    }
