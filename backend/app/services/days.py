"""Dates in the member's own time zone.

"Today" means today where the person is, not on the server. The browser sends
its IANA time zone (e.g. "Africa/Lagos") in the X-Timezone header; we remember
the last one we saw so jobs that run without a request (reminders, later) know
it too. Dates are stored as "YYYY-MM-DD" strings, which sort correctly.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Annotated
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import Depends, Header, HTTPException, Request

from app.deps import get_current_user

DEFAULT_TZ = "UTC"


def zone(name: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(name or DEFAULT_TZ)
    except (ZoneInfoNotFoundError, ValueError):
        return ZoneInfo(DEFAULT_TZ)


def today_in(tz_name: str | None, now: datetime | None = None) -> date:
    now = now or datetime.now(timezone.utc)
    if now.tzinfo is None:  # MongoDB hands back UTC times without a zone.
        now = now.replace(tzinfo=timezone.utc)
    return now.astimezone(zone(tz_name)).date()


def iso(day: date) -> str:
    return day.isoformat()


def parse_day(value: str) -> date:
    try:
        return date.fromisoformat(value)
    except (TypeError, ValueError):
        raise HTTPException(status_code=422, detail="Use a date like 2027-01-31.")


def last_days(end: date, count: int) -> list[date]:
    """`count` days ending with `end`, oldest first."""
    return [end - timedelta(days=offset) for offset in range(count - 1, -1, -1)]


async def get_today(
    request: Request,
    user: Annotated[dict, Depends(get_current_user)],
    x_timezone: Annotated[str | None, Header()] = None,
) -> date:
    tz_name = user.get("timezone")
    if x_timezone and x_timezone != tz_name:
        try:
            ZoneInfo(x_timezone)
        except (ZoneInfoNotFoundError, ValueError):
            pass
        else:
            tz_name = x_timezone
            await request.app.state.db.users.update_one({"_id": user["_id"]}, {"$set": {"timezone": tz_name}})
            user["timezone"] = tz_name
    return today_in(tz_name)


Today = Annotated[date, Depends(get_today)]
