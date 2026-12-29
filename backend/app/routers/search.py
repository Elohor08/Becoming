"""Search (Step 39): the search box at the top of every page.

No screen was designed for it. It looks through people, Growth Circles and
challenges (with the same rules as Explore, the circle directory and the
challenge list, so nothing private or blocked shows up), and through the
member's own journeys, habits, tasks, journal and vision boards, which only
they can see.
"""

import asyncio
import re

from fastapi import APIRouter, Query, Request

from app.deps import CurrentUser
from app.routers.challenges import _visible as visible_challenges
from app.routers.challenges import card as challenge_card
from app.routers.challenges import ensure_starters
from app.routers.circles import directory
from app.routers.follows import search_people
from app.routers.journal import list_entries
from app.services.days import today_in

router = APIRouter(prefix="/api/search", tags=["Search"])

PER_GROUP = 5
JOURNEY_NOTE = {"completed": " · finished", "archived": " · archived", "paused": " · paused"}


def _short(text: str | None, size: int = 90) -> str | None:
    text = " ".join((text or "").split())
    if not text:
        return None
    return text if len(text) <= size else text[: size - 1].rstrip() + "…"


@router.get("")
async def search(request: Request, user: CurrentUser, q: str = Query(default="", max_length=80)):
    q = " ".join(q.split())
    if len(q) < 2:
        return {"q": q, "people": [], "circles": [], "challenges": [], "yours": []}
    db = request.app.state.db
    pattern = {"$regex": re.escape(q), "$options": "i"}
    mine = {"owner_id": user["_id"], "title": pattern}

    async def people():
        return (await search_people(request, user, q=q, interest=None, topic=None))[:PER_GROUP + 1]

    async def circles():
        found = await directory(request, user, tab="all", q=q, category=None, topic=None)
        return found["circles"][:PER_GROUP]

    async def challenges():
        await ensure_starters(db)
        rule = re.compile(re.escape(q), re.I)
        docs = [d for d in await visible_challenges(db, user) if rule.search(d.get("title") or "")][:PER_GROUP]
        parts = {p["challenge_id"]: p async for p in db.challenge_participants.find({"user_id": user["_id"], "challenge_id": {"$in": [d["_id"] for d in docs]}})}
        today = today_in(user.get("timezone"))
        return list(await asyncio.gather(*(challenge_card(db, d, user, parts.get(d["_id"]), today) for d in docs)))

    async def journeys():
        return [
            {"kind": "journey", "id": str(j["_id"]), "title": j["title"], "detail": "Journey" + JOURNEY_NOTE.get(j.get("status"), ""), "link": f"/journeys/{j['_id']}"}
            async for j in db.journeys.find(mine).limit(PER_GROUP)
        ]

    async def habits():
        return [
            {"kind": "habit", "id": str(h["_id"]), "title": h["title"], "detail": "Habit" + (" · paused" if h.get("paused") else ""), "link": f"/habits/{h['_id']}"}
            async for h in db.habits.find({**mine, "archived": False}).limit(PER_GROUP)
        ]

    async def tasks():
        return [
            {"kind": "task", "id": str(t["_id"]), "title": t["title"], "detail": "Task · done" if t.get("done_on") else "Task", "link": "/tasks"}
            async for t in db.tasks.find(mine).limit(PER_GROUP)
        ]

    async def journal():
        entries = await list_entries(user, request, q=q, tag=None)
        return [
            {
                "kind": "journal",
                "id": e["id"],
                "title": e["title"] or _short(e["excerpt"], 60) or "Journal entry",
                "detail": f"Journal · {e['date']}",
                "link": f"/journal/{e['id']}",
            }
            for e in entries[:PER_GROUP]
        ]

    async def boards():
        return [
            {"kind": "vision", "id": str(b["_id"]), "title": b["title"], "detail": "Vision board", "link": f"/vision/{b['_id']}"}
            async for b in db.vision_boards.find(mine).limit(PER_GROUP)
        ]

    found = await asyncio.gather(people(), circles(), challenges(), journeys(), habits(), tasks(), journal(), boards())
    people_found, circles_found, challenges_found, *yours = found
    return {
        "q": q,
        "people": people_found[:PER_GROUP],
        "more_people": len(people_found) > PER_GROUP,
        "circles": circles_found,
        "challenges": challenges_found,
        "yours": [item for group in yours for item in group],
    }
