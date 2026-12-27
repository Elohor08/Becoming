"""Reporting a post, reply, member or circle (PRD 21.3).

Reports about something inside a circle go to that circle's moderators
(Moderation.html). Everything else waits for the Becoming team's review
queue (the admin console, Phase 6). The person reported is never told who
reported them.
"""

from datetime import datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.routers.posts import get_visible_post
from app.services.circle_access import is_member, load_circle, membership
from app.services.owned import object_id
from app.services.people import find_member

router = APIRouter(prefix="/api/reports", tags=["Reports"])

REASONS = {
    "spam": "Spam or selling",
    "harassment": "Harassment or bullying",
    "hate": "Hate or discrimination",
    "false_info": "False or misleading",
    "off_topic": "Off-topic",
    "fake_account": "Fake account",
    "self_harm": "Someone may be at risk",
    "other": "Something else",
}
PER_DAY = 20


class ReportInput(BaseModel):
    target_type: Literal["post", "comment", "member", "circle"]
    target_id: str = Field(min_length=1, max_length=64)
    reason: Literal["spam", "harassment", "hate", "false_info", "off_topic", "fake_account", "self_harm", "other"]
    details: str | None = Field(default=None, max_length=500)
    # For a member reported from inside a circle.
    circle_id: str | None = None

    @field_validator("details")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return (value or "").strip() or None


@router.post("", status_code=status.HTTP_201_CREATED)
async def report(data: ReportInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    since = datetime.now(timezone.utc) - timedelta(days=1)
    if await db.reports.count_documents({"reporter_id": user["_id"], "created_at": {"$gte": since}}) >= PER_DAY:
        raise HTTPException(status_code=429, detail="You've sent a lot of reports today. Our team will look at them; try again tomorrow.")

    circle_id = None
    if data.target_type == "post":
        post = await get_visible_post(db, data.target_id, user)
        target_id, target_user, circle_id = post["_id"], post["author_id"], post.get("circle_id")
    elif data.target_type == "comment":
        comment = await db.comments.find_one({"_id": object_id(data.target_id, "reply"), "deleted": {"$ne": True}})
        if not comment:
            raise HTTPException(status_code=404, detail="We couldn't find that reply.")
        await get_visible_post(db, str(comment["post_id"]), user)
        target_id, target_user, circle_id = comment["_id"], comment["author_id"], comment.get("circle_id")
    elif data.target_type == "member":
        member = await find_member(db, data.target_id)
        if not member:
            raise HTTPException(status_code=404, detail="We couldn't find anyone with that username.")
        target_id = target_user = member["_id"]
        if data.circle_id:
            circle, mine = await load_circle(db, data.circle_id, user)
            if not is_member(mine) or not await membership(db, circle["_id"], member["_id"]):
                raise HTTPException(status_code=404, detail="That person isn't in this circle.")
            circle_id = circle["_id"]
    else:
        circle, _ = await load_circle(db, data.target_id, user)
        target_id, target_user = circle["_id"], circle["owner_id"]

    if target_user == user["_id"]:
        raise HTTPException(status_code=422, detail="You can't report your own posts or account.")

    now = datetime.now(timezone.utc)
    existing = await db.reports.find_one(
        {"reporter_id": user["_id"], "target_type": data.target_type, "target_id": target_id, "status": "open"}
    )
    if existing:
        await db.reports.update_one({"_id": existing["_id"]}, {"$set": {"reason": data.reason, "details": data.details, "updated_at": now}})
    else:
        await db.reports.insert_one(
            {
                "reporter_id": user["_id"],
                "target_type": data.target_type,
                "target_id": target_id,
                "target_user_id": target_user,
                "circle_id": circle_id,
                "reason": data.reason,
                "details": data.details,
                "status": "open",
                "created_at": now,
            }
        )
    who = "the circle's moderators" if circle_id else "the Becoming team"
    return {"message": f"Thanks for telling us. {who[0].upper() + who[1:]} will review it. They won't see who reported it."}
