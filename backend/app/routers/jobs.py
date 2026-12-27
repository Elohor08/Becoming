"""Background jobs, triggered from outside (the free Render plan can't run
timers). .github/workflows/reminders.yml calls POST /api/jobs/tick every 15
minutes with the X-Jobs-Secret header, which must match JOBS_SECRET."""

import hmac

from fastapi import APIRouter, Header, HTTPException, Request, status

from app.config import settings
from app.services import reminders

router = APIRouter(prefix="/api/jobs", tags=["Jobs"])


@router.post("/tick")
async def tick(request: Request, x_jobs_secret: str | None = Header(default=None)):
    if not settings.JOBS_SECRET:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Jobs aren't set up.")
    if not x_jobs_secret or not hmac.compare_digest(x_jobs_secret, settings.JOBS_SECRET):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed.")
    return await reminders.run(request.app.state.db)
