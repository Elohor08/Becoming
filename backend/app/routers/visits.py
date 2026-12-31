"""Visitor tracker (Step 56). The public page sends a visit; the admin
Overview reads the numbers. See services/visitors.py."""

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field

from app.services import admin_access as access
from app.services import visitors
from app.services.rate_limit import rate_limit

router = APIRouter(tags=["Visitors"])


class VisitInput(BaseModel):
    visitor: str = Field(min_length=1, max_length=80)
    event: Literal["landing", "signup_open", "signup_start"]
    source: str | None = Field(default=None, max_length=80)


@router.post("/api/visits", status_code=204, dependencies=[Depends(rate_limit("visits", 60, 60))])
async def add_visit(data: VisitInput, request: Request):
    """Public: no account needed. Anything odd is quietly ignored, so a
    visitor never sees an error from it."""
    visitor = visitors.clean_visitor(data.visitor)
    if visitor and not visitors.is_bot(request.headers.get("user-agent")):
        await visitors.record(request.app.state.db, visitor, data.event, visitors.clean_source(data.source), datetime.now(timezone.utc))


@router.get("/api/admin/visitors")
async def visitor_report(request: Request, user: access.Overview, days: int = 30):
    days = days if days in (7, 30, 90) else 30
    return await visitors.report(request.app.state.db, days, datetime.now(timezone.utc))
