
from fastapi import FastAPI, Request
from pymongo.errors import PyMongoError
from fastapi.middleware.cors import CORSMiddleware

from app.auth import router as auth_router
from app.config import settings
from app.database import lifespan
from app.routers.goals import router as goals_router
from app.routers.habits import router as habits_router
from app.routers.identities import router as identities_router
from app.routers.journal import router as journal_router
from app.routers.journeys import router as journeys_router
from app.routers.journey_drafts import router as journey_drafts_router
from app.routers.milestones import router as milestones_router
from app.routers.onboarding import router as onboarding_router
from app.routers.tasks import router as tasks_router
from app.routers.month_notes import router as month_notes_router
from app.routers.today import router as today_router
from app.routers.weekly_goals import router as weekly_goals_router
from app.routers.profile import router as profile_router
from app.routers.settings import router as settings_router
from app.routers.my_data import router as my_data_router
from app.routers.visits import router as visits_router
from app.routers.timeline import router as timeline_router
from app.routers.uploads import router as uploads_router
from app.routers.vision import router as vision_router
from app.routers.follows import router as follows_router
from app.routers.posts import router as posts_router
from app.routers.community import router as community_router
from app.routers.circles import router as circles_router
from app.routers.comments import router as comments_router
from app.routers.circle_admin import router as circle_admin_router
from app.routers.plan import router as plan_router
from app.routers.shares import router as shares_router
from app.routers.push import router as push_router
from app.routers.search import router as search_router
from app.routers.invites import router as invites_router
from app.routers.live import router as live_router
from app.routers.circle_activities import members_router as circle_events_router, router as circle_activities_router
from app.routers.notifications import router as notifications_router
from app.routers.reports import router as reports_router
from app.routers.messages import router as messages_router
from app.routers.partners import router as partners_router
from app.routers.challenges import router as challenges_router
from app.routers.ai import router as ai_router
from app.routers.ai_memory import router as ai_memory_router
from app.routers.ai_reviews import router as ai_reviews_router
from app.routers.jobs import router as jobs_router
from app.routers.unsubscribe import router as unsubscribe_router
from app.routers.engagement import router as engagement_router
from app.routers.programmes import router as programmes_router
from app.routers.showing_up import router as showing_up_router
from app.routers.admin import router as admin_router
from app.routers.admin_communities import router as admin_communities_router
from app.routers.admin_reports import router as admin_reports_router
from app.routers.admin_roles import member_router as role_invites_router
from app.routers.admin_roles import router as admin_roles_router
from app.routers.admin_engagement import router as admin_engagement_router
from app.routers.admin_comms import member_router as team_messages_router
from app.routers.admin_comms import router as admin_comms_router
from app.routers.admin_automations import router as admin_automations_router
from app.routers.admin_analytics import router as admin_analytics_router
from app.routers.ai_assist import router as ai_assist_router

app = FastAPI(
    title="Becoming API",
    description="Backend API for the Becoming habit tracker.",
    version="0.1.0",
    lifespan=lifespan,
)
from app.services.security import add_headers  # noqa: E402

app.middleware("http")(add_headers)
app.include_router(auth_router)
app.include_router(onboarding_router)
app.include_router(journeys_router)
app.include_router(journey_drafts_router)
app.include_router(today_router)
app.include_router(habits_router)
app.include_router(tasks_router)
app.include_router(journal_router)
app.include_router(goals_router)
app.include_router(milestones_router)
app.include_router(identities_router)
app.include_router(weekly_goals_router)
app.include_router(month_notes_router)
app.include_router(profile_router)
app.include_router(timeline_router)
app.include_router(settings_router)
app.include_router(my_data_router)
app.include_router(visits_router)
app.include_router(vision_router)
app.include_router(uploads_router)
app.include_router(follows_router)
app.include_router(posts_router)
app.include_router(community_router)
app.include_router(circles_router)
app.include_router(comments_router)
app.include_router(circle_admin_router)
app.include_router(circle_activities_router)
app.include_router(circle_events_router)
app.include_router(plan_router)
app.include_router(shares_router)
app.include_router(push_router)
app.include_router(search_router)
app.include_router(invites_router)
app.include_router(live_router)
app.include_router(notifications_router)
app.include_router(reports_router)
app.include_router(messages_router)
app.include_router(partners_router)
app.include_router(challenges_router)
app.include_router(ai_router)
app.include_router(ai_memory_router)
app.include_router(ai_reviews_router)
app.include_router(jobs_router)
app.include_router(unsubscribe_router)
app.include_router(engagement_router)
app.include_router(programmes_router)
app.include_router(showing_up_router)
app.include_router(admin_router)
app.include_router(admin_communities_router)
app.include_router(admin_roles_router)
app.include_router(admin_reports_router)
app.include_router(admin_engagement_router)
app.include_router(admin_comms_router)
app.include_router(admin_automations_router)
app.include_router(admin_analytics_router)
app.include_router(team_messages_router)
app.include_router(role_invites_router)
app.include_router(ai_assist_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)



@app.get("/")
async def root():
    return {
        "message": "Welcome to the Becoming API",
        "docs": "/docs",
    }


@app.get("/health")
async def health(request: Request):
    try:
        await request.app.state.db.command("ping")
        return {
            "status": "ok",
            "database": "connected",
        }
    except PyMongoError:
        return {
            "status": "error",
            "database": "unavailable",
        }
