"""Welcome back (screens/11-engagement-for-members/WelcomeBack): shown once
when someone returns after a week or more away."""

from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.deps import CurrentUser
from app.services import engagement
from app.services.days import Today

router = APIRouter(prefix="/api/engagement", tags=["Engagement"])


class Choice(BaseModel):
    choice: Literal["step", "lighter", "circle", "look"]


@router.get("/welcome")
async def get_welcome(request: Request, user: CurrentUser):
    db = request.app.state.db
    # Read again: another request arriving at the same moment may have just
    # noted the return.
    fresh = await db.users.find_one({"_id": user["_id"]}) or user
    return await engagement.welcome(db, fresh)


@router.post("/lighter")
async def lighter_week(request: Request, user: CurrentUser, today: Today):
    """'Make my habits lighter for a week', from the 30 Days finish page."""
    until = engagement.light_until(today)
    await request.app.state.db.users.update_one({"_id": user["_id"]}, {"$set": {"light_until": until}})
    return {"light_until": until}


@router.post("/welcome")
async def answer_welcome(data: Choice, request: Request, user: CurrentUser, today: Today):
    """Closes the card for good and does what was picked. Returns where to go."""
    db = request.app.state.db
    shown = await engagement.welcome(db, user)
    changes: dict = {"welcome_back": None}
    link = None
    if data.choice == "lighter":
        changes["light_until"] = engagement.light_until(today)
        link = "/habits"
    elif data.choice == "step" and shown.get("journey"):
        link = f"/journeys/{shown['journey']['id']}"
    elif data.choice == "step":
        link = "/journeys/new"
    elif data.choice == "circle" and shown.get("circle"):
        link = f"/community/circles/{shown['circle']['id']}"
    await db.users.update_one({"_id": user["_id"]}, {"$set": changes})
    return {"link": link, "light_until": changes.get("light_until")}
