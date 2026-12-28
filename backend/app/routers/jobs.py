"""Background jobs, triggered from outside (the free Render plan can't run
timers). .github/workflows/reminders.yml calls POST /api/jobs/tick every 15
minutes with the X-Jobs-Secret header, which must match JOBS_SECRET."""

import hmac

from fastapi import APIRouter, Header, HTTPException, Request, status

from app.config import settings
from app.services import campaigns, reminders
from app.services.admin_stats import refresh_states

router = APIRouter(prefix="/api/jobs", tags=["Jobs"])


@router.post("/tick")
async def tick(request: Request, x_jobs_secret: str | None = Header(default=None)):
    if not settings.JOBS_SECRET:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Jobs aren't set up.")
    if not x_jobs_secret or not hmac.compare_digest(x_jobs_secret, settings.JOBS_SECRET):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not allowed.")
    # Team messages first, so their emails go out with this run's.
    sent = await campaigns.run_due(request.app.state.db)
    result = await reminders.run(request.app.state.db)
    result["campaign_messages"] = sent
    # Engagement states for the admin tools, a few hundred members a run.
    result["states"] = await refresh_states(request.app.state.db, limit=500)
    return result
