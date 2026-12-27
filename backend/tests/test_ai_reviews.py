"""Step 17: Growth Insights (weekly and monthly reviews). The app counts; the
fake model only writes the words."""

from datetime import date, datetime, timedelta, timezone

import pytest
from bson import ObjectId

from app.config import settings
from app.services import ai
from tests.test_ai import FakeAI, consent
from tests.test_journeys import h, make_journey, other_member

TODAY = date.today()
WEEK_END = TODAY - timedelta(days=(TODAY.weekday() + 1) % 7)  # Last Sunday (today on a Sunday).
WEEK_START = WEEK_END - timedelta(days=6)

WEEK_ANSWER = {
    "summary": "A steady week. You ticked your reading habit most days and finished a milestone.",
    "attention": "",
    "steps": [
        {"kind": "task", "title": "Publish your portfolio", "detail": "Your next milestone", "journey": "Become a Frontend Developer"},
        {"kind": "habit", "title": "Two short runs", "detail": "A gentle way back"},
        {"kind": "nonsense", "title": "Ignored"},
    ],
    "questions": ["What made this week work?", "What would make next week easier?", "A third one"],
}


@pytest.fixture
def fake(monkeypatch):
    fake_ai = FakeAI(answer=WEEK_ANSWER)
    monkeypatch.setattr(settings, "AI_API_KEY", "test-key")
    monkeypatch.setattr(ai, "generate", fake_ai)
    return fake_ai


def usage(client, auth):
    return client.get("/api/ai/status", headers=h(auth)).json()["usage"]["used"]


def joined_long_ago(db):
    for user in db.users.docs:
        user["created_at"] = datetime.now(timezone.utc) - timedelta(days=90)


def activity(client, db, auth, *, secret=None):
    """A journey, a daily habit ticked on 5 of last week's 7 days, and a milestone finished last week."""
    journey = make_journey(client, auth)
    habit = client.post("/api/habits", json={"title": "Read 20 pages", "frequency": "daily", "journey_id": journey["id"]}, headers=h(auth)).json()
    raw = next(d for d in db.habits.docs if str(d["_id"]) == habit["id"])
    raw["start_date"] = (WEEK_START - timedelta(days=30)).isoformat()
    for offset in (0, 1, 2, 4, 6):
        db.habit_logs.docs.append({"_id": ObjectId(), "habit_id": raw["_id"], "owner_id": raw["owner_id"], "date": (WEEK_START + timedelta(days=offset)).isoformat()})
    milestone = db.milestones.docs[0]
    milestone["completed_on"] = (WEEK_START + timedelta(days=4)).isoformat()
    if secret:
        db.journal_entries.docs.append(
            {"_id": ObjectId(), "owner_id": raw["owner_id"], "kind": "entry", "date": WEEK_START.isoformat(), "body": secret, "title": "Private", "visibility": "private"}
        )
    return journey, habit


def test_new_member_sees_when_the_first_review_comes(client, verified_user, fake):
    data = client.get("/api/ai/reviews/week", headers=h(verified_user)).json()
    assert data["state"] == "first"
    assert date.fromisoformat(data["first_on"]).weekday() == 6  # A Sunday.
    assert client.get("/api/ai/reviews/month", headers=h(verified_user)).json()["state"] == "empty"
    assert fake.calls == []


def test_weekly_numbers_come_from_real_activity(client, db, verified_user, fake):
    joined_long_ago(db)
    activity(client, db, verified_user)
    data = client.get("/api/ai/reviews/week", headers=h(verified_user)).json()
    assert data["start"] == WEEK_START.isoformat() and data["end"] == WEEK_END.isoformat()
    assert data["state"] == "off"  # Becoming AI isn't on, but the numbers still show.
    habits = data["stats"]["habits"]
    assert (habits["tracked"], habits["on_track"], habits["consistency"]) == (1, 1, 71)
    assert habits["most_consistent"] == "Read 20 pages"
    assert [d["pct"] for d in habits["days"]] == [100, 100, 100, 0, 100, 0, 100]
    assert [m["title"] for m in data["stats"]["milestones"]] == ["Finish the React course"]
    assert data["stats"]["journeys_progressed"][0]["title"] == "Become a Frontend Developer"
    assert data["stats"]["categories"][0]["key"] == "career"
    assert fake.calls == []


def test_review_is_written_once_kept_and_counted(client, db, verified_user, fake):
    joined_long_ago(db)
    journey, _ = activity(client, db, verified_user)
    consent(client, verified_user, journeys=True, habits=True)
    assert client.get("/api/ai/reviews/week", headers=h(verified_user)).json()["state"] == "write"

    data = client.post("/api/ai/reviews/week/write", json={}, headers=h(verified_user)).json()
    assert data["state"] == "ready"
    review = data["review"]
    assert review["summary"].startswith("A steady week")
    assert [s["kind"] for s in review["steps"]] == ["task", "habit"]
    assert review["steps"][0]["journey_id"] == journey["id"]
    assert len(review["questions"]) == 2
    assert usage(client, verified_user) == 1
    system = fake.calls[0]["system"]
    assert "Read 20 pages" in system and "done 5 of 7" in system and "Finish the React course" in system

    # Opening it again, or writing without refresh, is free.
    assert client.get("/api/ai/reviews/week", headers=h(verified_user)).json()["review"]["id"] == review["id"]
    client.post("/api/ai/reviews/week/write", json={}, headers=h(verified_user))
    assert len(fake.calls) == 1 and usage(client, verified_user) == 1

    client.post("/api/ai/reviews/week/write", json={"refresh": True}, headers=h(verified_user))
    assert len(fake.calls) == 2 and usage(client, verified_user) == 2


def test_only_allowed_areas_are_shared_and_journals_only_counted(client, db, verified_user, fake):
    joined_long_ago(db)
    activity(client, db, verified_user, secret="my very private words")
    consent(client, verified_user, journeys=True)
    client.post("/api/ai/reviews/week/write", json={}, headers=h(verified_user))
    system = fake.calls[-1]["system"]
    assert "Read 20 pages" not in system  # Habits weren't allowed.
    assert "journal" not in system.lower().split("the facts")[1]

    consent(client, verified_user, journeys=True, habits=True, journal=True)
    client.post("/api/ai/reviews/week/write", json={"refresh": True}, headers=h(verified_user))
    system = fake.calls[-1]["system"]
    assert "Days with a journal entry: 1" in system
    assert "my very private words" not in system


def test_needs_journeys_or_habits(client, db, verified_user, fake):
    joined_long_ago(db)
    activity(client, db, verified_user)
    consent(client, verified_user, journal=True)
    assert client.get("/api/ai/reviews/week", headers=h(verified_user)).json()["state"] == "no_permission"
    assert client.post("/api/ai/reviews/week/write", json={}, headers=h(verified_user)).status_code == 409
    assert fake.calls == []


def test_failures_are_not_counted(client, db, verified_user, fake):
    joined_long_ago(db)
    activity(client, db, verified_user)
    consent(client, verified_user, journeys=True, habits=True)
    fake.error = ai.AIResting("busy")
    assert client.post("/api/ai/reviews/week/write", json={}, headers=h(verified_user)).status_code == 503
    assert usage(client, verified_user) == 0
    assert client.get("/api/ai/reviews/week", headers=h(verified_user)).json()["state"] == "write"


def test_limit_applies(client, db, verified_user, fake, monkeypatch):
    joined_long_ago(db)
    activity(client, db, verified_user)
    consent(client, verified_user, journeys=True, habits=True)
    monkeypatch.setattr(settings, "AI_DAILY_MESSAGES", 0)
    assert client.post("/api/ai/reviews/week/write", json={}, headers=h(verified_user)).status_code == 429


def test_save_and_add_a_step(client, db, verified_user, fake):
    joined_long_ago(db)
    journey, _ = activity(client, db, verified_user)
    consent(client, verified_user, journeys=True, habits=True)
    review = client.post("/api/ai/reviews/week/write", json={}, headers=h(verified_user)).json()["review"]
    step = review["steps"][0]

    saved = client.post(f"/api/ai/reviews/{review['id']}/steps/{step['id']}/save", headers=h(verified_user))
    assert saved.status_code == 201
    assert saved.json()["source_title"].startswith("Weekly growth review · ")
    assert client.get("/api/ai/reviews/week", headers=h(verified_user)).json()["review"]["steps"][0]["status"] == "saved"

    # Removing it from Saved recommendations makes it new again.
    client.delete(f"/api/ai/saved/{saved.json()['id']}", headers=h(verified_user))
    assert client.get("/api/ai/reviews/week", headers=h(verified_user)).json()["review"]["steps"][0]["status"] == "new"

    task = client.post("/api/tasks", json={"title": step["title"], "journey_id": journey["id"]}, headers=h(verified_user)).json()
    added = client.post(
        "/api/ai/suggestions/added",
        json={"review_id": review["id"], "suggestion_id": step["id"], "kind": "task", "object_id": task["id"]},
        headers=h(verified_user),
    )
    assert added.status_code == 200, added.text
    after = client.get("/api/ai/reviews/week", headers=h(verified_user)).json()["review"]["steps"][0]
    assert after["status"] == "added" and after["added_id"] == task["id"]


def test_reviews_are_private(client, db, verified_user, outbox, fake):
    other = other_member(client, outbox)
    joined_long_ago(db)
    activity(client, db, verified_user)
    consent(client, verified_user, journeys=True, habits=True)
    review = client.post("/api/ai/reviews/week/write", json={}, headers=h(verified_user)).json()["review"]
    assert client.post(f"/api/ai/reviews/{review['id']}/steps/{review['steps'][0]['id']}/save", headers=h(other)).status_code == 404
    assert client.get("/api/ai/reviews/week", headers=h(other)).json()["stats"]["milestones"] == []


def test_months_and_bad_periods(client, db, verified_user, fake):
    joined_long_ago(db)
    activity(client, db, verified_user)
    consent(client, verified_user, journeys=True, habits=True)
    task = client.post("/api/tasks", json={"title": "Update my CV"}, headers=h(verified_user)).json()
    client.patch(f"/api/tasks/{task['id']}/done", json={"done": True}, headers=h(verified_user))  # Something this month, even on the 1st.
    month = client.get("/api/ai/reviews/month", headers=h(verified_user)).json()
    assert month["start"] == TODAY.replace(day=1).isoformat()
    assert month["first_look"] is True
    assert len(month["periods"]) >= 3
    assert month["stats"]["tasks_done"] == 1
    fake.answer = {"summary": "A good month so far.", "steps": [{"kind": "goal", "title": "Start applying for roles", "detail": "Ready now"}]}
    written = client.post("/api/ai/reviews/month/write", json={}, headers=h(verified_user)).json()
    assert written["review"]["summary"] == "A good month so far." and written["review"]["final"] is False
    assert "first look" in fake.calls[-1]["system"]

    tomorrow_monday = WEEK_END + timedelta(days=1)
    assert client.get(f"/api/ai/reviews/week?start={(tomorrow_monday + timedelta(days=7)).isoformat()}", headers=h(verified_user)).status_code == 422
    assert client.get(f"/api/ai/reviews/week?start={(WEEK_START + timedelta(days=1)).isoformat()}", headers=h(verified_user)).status_code == 422
    assert client.get(f"/api/ai/reviews/month?start={TODAY.replace(day=1) + timedelta(days=40)}", headers=h(verified_user)).status_code == 422
