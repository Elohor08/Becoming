import os

os.environ.setdefault("JWT_SECRET_KEY", "test-secret-only-for-automated-tests-0123456789")

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app import auth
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
from app.routers.circle_activities import members_router as circle_events_router, router as circle_activities_router
from app.routers.plan import router as plan_router
from app.routers.shares import router as shares_router
from app.routers.push import router as push_router
from app.routers.search import router as search_router
from app.routers.invites import router as invites_router
from app.routers.live import router as live_router
from app.routers.notifications import router as notifications_router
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
from app.routers.reports import router as reports_router
from app.services import rate_limit
from tests.fakedb import FakeDB


class Outbox:
    """Catches emails instead of sending them, and keeps the link tokens."""

    def __init__(self):
        self.sent = []

    def last_token(self, kind):
        return next(item["token"] for item in reversed(self.sent) if item["kind"] == kind)

    def count(self, kind):
        return sum(1 for item in self.sent if item["kind"] == kind)


@pytest.fixture
def outbox(monkeypatch):
    box = Outbox()

    async def verification(to, name, token):
        box.sent.append({"kind": "verify", "to": to, "token": token})

    async def reset(to, name, token):
        box.sent.append({"kind": "reset", "to": to, "token": token})

    async def email_change(to, name, token):
        box.sent.append({"kind": "email_change", "to": to, "token": token})

    async def email_change_notice(to, name, new_email, done):
        box.sent.append({"kind": "email_changed" if done else "email_change_notice", "to": to, "new_email": new_email})

    monkeypatch.setattr(auth, "send_verification_email", verification)
    monkeypatch.setattr(auth, "send_reset_email", reset)
    monkeypatch.setattr(auth, "send_email_change_email", email_change)
    monkeypatch.setattr(auth, "send_email_change_notice", email_change_notice)

    async def guide(to, name):
        box.sent.append({"kind": "guide", "to": to})

    monkeypatch.setattr(auth, "send_guide_email", guide)

    from app.services import email as mail

    async def earlier_guide(to, name, letter):
        box.sent.append({"kind": "guide", "to": to, "subject": letter["subject"], "message": letter["message"]})

    monkeypatch.setattr(mail, "send_earlier_guide_email", earlier_guide)

    async def new_sign_in(to, name, device, when):
        box.sent.append({"kind": "new_sign_in", "to": to, "device": device})

    async def failed_logins(to, name):
        box.sent.append({"kind": "failed_logins", "to": to})

    monkeypatch.setattr(auth, "send_new_sign_in_email", new_sign_in)
    monkeypatch.setattr(auth, "send_failed_logins_email", failed_logins)
    return box


@pytest.fixture
def db():
    return FakeDB()


@pytest.fixture
def client(db, outbox, monkeypatch):
    from app.config import settings

    # Rate limits are tested on their own (test_login_is_rate_limited).
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", False)
    # Tests never reach a real AI provider (tests/test_ai.py uses a fake).
    monkeypatch.setattr(settings, "AI_API_KEY", None)
    rate_limit.reset_all()
    app = FastAPI()
    from app.services.security import add_headers

    app.middleware("http")(add_headers)
    app.include_router(auth.router)
    app.include_router(onboarding_router)
    for extra in (journeys_router, journey_drafts_router, today_router, habits_router, tasks_router, journal_router, goals_router, milestones_router, identities_router, weekly_goals_router, month_notes_router, profile_router, timeline_router, settings_router, my_data_router, visits_router, vision_router, uploads_router, follows_router, posts_router, community_router, circles_router, comments_router, circle_admin_router, circle_activities_router, circle_events_router, plan_router, shares_router, push_router, search_router, invites_router, live_router, notifications_router, reports_router, messages_router, partners_router, challenges_router, ai_router, ai_memory_router, ai_assist_router, ai_reviews_router, jobs_router, unsubscribe_router, engagement_router, programmes_router, showing_up_router, admin_router, admin_communities_router, admin_roles_router, admin_reports_router, role_invites_router, admin_engagement_router, admin_comms_router, team_messages_router, admin_automations_router, admin_analytics_router):
        app.include_router(extra)
    app.state.db = db
    return TestClient(app)


def register(client, username="adaeze", email="adaeze@example.com", name="Adaeze Okafor", password="password123", birth_date="1995-05-01"):
    response = client.post(
        "/auth/register",
        json={"name": name, "username": username, "email": email, "password": password, "birth_date": birth_date},
    )
    assert response.status_code == 201, response.text
    return response.json()


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def verified_user(client, outbox):
    """A registered account whose email is confirmed. Returns its auth headers."""
    data = register(client)
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    return bearer(data["access_token"])
