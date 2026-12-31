"""Step 16: Becoming AI inside journeys, habits, vision boards, the journal and Today.
The AI provider is always faked here."""

from datetime import date, timedelta

import pytest

from app.config import settings
from app.services import ai
from tests.test_ai import FakeAI, consent
from tests.test_journeys import h, make_journey, other_member
from tests.test_vision import item, new_board, save


@pytest.fixture
def fake(monkeypatch):
    fake_ai = FakeAI()
    monkeypatch.setattr(settings, "AI_API_KEY", "test-key")
    monkeypatch.setattr(ai, "generate", fake_ai)
    return fake_ai


def usage(client, auth):
    return client.get("/api/ai/status", headers=h(auth)).json()["usage"]["used"]


def later(days):
    return (date.today() + timedelta(days=days)).isoformat()


DRAFT = {
    "title": "Become a Frontend Developer",
    "description": "Build real projects and land a first role.",
    "category": "career",
    "goals": [
        {
            "title": "Build confident React skills",
            "deadline": later(60),
            "milestones": [
                {"title": "Finish the course", "due_date": later(30), "steps": "modules, mini-app"},
                {"title": "Way too far", "due_date": "2099-01-01"},
            ],
        },
        {"title": "x", "milestones": []},
    ],
    "habits": [
        {"title": "Code for 45 minutes", "frequency": "daily", "minutes": 45},
        {"title": "Build something", "frequency": "one_day", "day": "saturday"},
        {"title": "Read one article", "frequency": "weekdays"},
        {"title": "Pair once a week", "frequency": "times_per_week", "times": 1},
    ],
    "learning": ["React docs", ""],
}


def test_journey_draft_needs_consent_then_drafts(client, verified_user, fake):
    body = {"text": "I want to become a frontend developer", "time_per_week": "6-8", "level": "basics", "target": "6"}
    assert client.post("/api/ai/assist/journey-draft", json=body, headers=h(verified_user)).status_code == 409
    consent(client, verified_user, journeys=True)
    fake.answer = DRAFT
    response = client.post("/api/ai/assist/journey-draft", json={**body, "ideas": ["Give a talk at a meetup"]}, headers=h(verified_user))
    assert response.status_code == 200, response.text
    draft = response.json()["draft"]
    assert draft["title"] == "Become a Frontend Developer" and draft["category"] == "career"
    assert draft["start_date"] == date.today().isoformat()
    assert [g["title"] for g in draft["goals"]] == ["Build confident React skills"]  # "x" is too short.
    stops = draft["goals"][0]["milestones"]
    assert stops[0] == {"title": "Finish the course", "due_date": later(30), "steps": "modules, mini-app"}
    assert stops[1]["due_date"] is None  # Past the target: dropped.
    habits = {x["title"]: x for x in draft["habits"]}
    assert habits["Code for 45 minutes"]["label"] == "Daily · 45 min"
    assert habits["Build something"]["frequency"] == "days" and habits["Build something"]["days"] == [5]
    assert habits["Read one article"]["days"] == [0, 1, 2, 3, 4]
    assert habits["Pair once a week"]["frequency"] == "weekly" and habits["Pair once a week"]["label"] == "Once a week"
    assert draft["learning"] == ["React docs"]
    sent = fake.calls[-1]
    assert "6 to 8 hours" in sent["system"] and "Give a talk at a meetup" in sent["messages"][0]["text"]
    assert usage(client, verified_user) == 1


def test_saving_a_draft_keeps_dates_and_steps(client, verified_user):
    journey = make_journey(
        client, verified_user,
        goals=[{"title": "Learn React", "deadline": later(60), "milestones": [{"title": "Finish the course", "due_date": later(30), "description": "modules, mini-app"}]}],
    )
    detail = client.get(f"/api/journeys/{journey['id']}", headers=h(verified_user)).json()
    assert detail["goals"][0]["deadline"] == later(60)
    stop = detail["stops"][0]
    assert stop["due_date"] == later(30) and stop["description"] == "modules, mini-app"


def test_suggest_for_a_journey_shares_only_that_journey(client, verified_user, fake, outbox):
    journey = make_journey(client, verified_user)
    consent(client, verified_user)  # Nothing else allowed.
    fake.answer = {
        "intro": "You've started well.",
        "goals": [{"title": "Publish the portfolio", "detail": "Next stop.", "deadline": later(20), "milestones": ["Draft", "Deploy", "Share"]}],
        "habits": [{"title": "Review code", "frequency": "one_day", "day": "sunday", "minutes": 10}],
    }
    response = client.post(f"/api/ai/assist/journeys/{journey['id']}/suggest", json={}, headers=h(verified_user))
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["goals"][0]["milestones"] == ["Draft", "Deploy"]  # At most two.
    assert data["habits"][0]["label"] == "Sundays · 10 min"
    system = fake.calls[-1]["system"]
    assert "Become a Frontend Developer" in system and "Learn the basics" in system
    assert "(Nothing shared yet.)" in system
    # Only habits.
    fake.answer = {"intro": "", "goals": [{"title": "Ignored goal"}], "habits": [{"title": "Practise daily", "frequency": "daily"}]}
    only = client.post(f"/api/ai/assist/journeys/{journey['id']}/suggest", json={"only": "habits"}, headers=h(verified_user)).json()
    assert only["goals"] == [] and only["habits"][0]["title"] == "Practise daily"
    # Someone else's journey.
    tunde = other_member(client, outbox)
    consent(client, tunde)
    assert client.post(f"/api/ai/assist/journeys/{journey['id']}/suggest", json={}, headers=tunde).status_code == 404


def test_vision_assist_uses_only_the_aspiration(client, verified_user, fake):
    board = new_board(client, verified_user)
    save(client, verified_user, board, [item("a1", text="Speak at a dev meetup"), item("q1", kind="affirmation", text="Secret board words")])
    consent(client, verified_user)
    fake.answer = {"affirmations": ["“My experience is worth sharing.”", "I speak clearly.", "", "Extra", "Too many"]}
    response = client.post(f"/api/ai/assist/vision/{board['id']}/items/a1", json={"mode": "affirmations"}, headers=h(verified_user))
    assert response.status_code == 200, response.text
    assert response.json()["affirmations"] == ["My experience is worth sharing.", "I speak clearly."]
    system = fake.calls[-1]["system"]
    assert "Speak at a dev meetup" in system and "Secret board words" not in system
    assert client.post(f"/api/ai/assist/vision/{board['id']}/items/q1", json={"mode": "clarify"}, headers=h(verified_user)).status_code == 404
    fake.answer = {"clarify": ""}
    empty = client.post(f"/api/ai/assist/vision/{board['id']}/items/a1", json={"mode": "clarify"}, headers=h(verified_user))
    assert empty.status_code == 502
    assert usage(client, verified_user) == 1  # The failed one didn't count.


def test_journal_reflection_shares_one_entry_and_stores_nothing(client, verified_user, fake):
    entry = client.post("/api/journal", json={"title": "A week of finishing things", "body": "I finished the certification. I nearly gave up on Wednesday."}, headers=h(verified_user)).json()
    client.post("/api/journal", json={"title": "Other", "body": "another private entry nobody should see"}, headers=h(verified_user))
    short = client.post("/api/journal", json={"title": "Short", "body": "Tired."}, headers=h(verified_user)).json()
    consent(client, verified_user)
    fake.answer = {
        "summary": "You finished something hard.",
        "lessons": ["Telling a partner my deadline helps me finish."],
        "question": "What would protecting one run look like?",
        "next_steps": ["Publish the site"],
        "prompts": ["What helped this week?"],
    }
    response = client.post(f"/api/ai/assist/journal/{entry['id']}/reflect", headers=h(verified_user))
    assert response.status_code == 200, response.text
    assert response.json()["lessons"] == ["Telling a partner my deadline helps me finish."]
    sent = fake.calls[-1]["messages"][0]["text"]
    assert "nearly gave up" in sent and "another private entry" not in sent
    assert client.post(f"/api/ai/assist/journal/{short['id']}/reflect", headers=h(verified_user)).status_code == 422
    # Saving a lesson puts it in memory, as something the member told it.
    saved = client.post(f"/api/ai/assist/journal/{entry['id']}/lessons", json={"text": "Telling a partner my deadline helps me finish."}, headers=h(verified_user))
    assert saved.status_code == 201
    memory = client.get("/api/ai/memory", headers=h(verified_user)).json()
    patterns = next(s for s in memory["sections"] if s["key"] == "patterns")["items"]
    assert patterns[0]["source"] == "you" and patterns[0]["origin"]["link"] == f"/journal/{entry['id']}"


def test_today_note_is_written_once_a_day_and_free(client, verified_user, fake):
    make_journey(client, verified_user)
    assert client.get("/api/ai/assist/today-note", headers=h(verified_user)).json() == {"note": None}  # Not turned on.
    consent(client, verified_user)
    assert client.get("/api/ai/assist/today-note", headers=h(verified_user)).json() == {"note": None}  # Nothing shared.
    consent(client, verified_user, journeys=True)
    fake.answer = {"note": "You're one stop from your portfolio.", "ask": "Help me plan my portfolio"}
    first = client.get("/api/ai/assist/today-note", headers=h(verified_user)).json()
    assert first == {"note": "You're one stop from your portfolio.", "ask": "Help me plan my portfolio"}
    client.get("/api/ai/assist/today-note", headers=h(verified_user))
    assert len(fake.calls) == 1
    assert usage(client, verified_user) == 0


def test_today_note_waits_after_a_failure(client, verified_user, fake):
    make_journey(client, verified_user)
    consent(client, verified_user, journeys=True)
    fake.error = ai.AIResting("busy")
    assert client.get("/api/ai/assist/today-note", headers=h(verified_user)).json() == {"note": None}
    fake.error = None
    assert client.get("/api/ai/assist/today-note", headers=h(verified_user)).json() == {"note": None}
    assert len(fake.calls) == 1  # Didn't try again straight away.


def test_daily_limit_applies(client, verified_user, fake, monkeypatch):
    monkeypatch.setattr(settings, "AI_DAILY_MESSAGES", 0)
    journey = make_journey(client, verified_user)
    consent(client, verified_user)
    response = client.post(f"/api/ai/assist/journeys/{journey['id']}/suggest", json={}, headers=h(verified_user))
    assert response.status_code == 429
    assert fake.calls == []


def test_build_a_system_for_one_goal(client, verified_user, fake, outbox):
    """Step 52: habits with reminder times, tasks, dates for undated milestones
    and a missed-day plan. Nothing is saved until the member accepts."""
    journey = make_journey(client, verified_user)
    detail = client.get(f"/api/journeys/{journey['id']}", headers=h(verified_user)).json()
    goal = detail["goals"][0]
    first, second = [s for s in detail["stops"] if s["goal_id"] == goal["id"]]
    client.put(f"/api/milestones/{first['id']}/status", json={"completed": True}, headers=h(verified_user))
    consent(client, verified_user)
    fake.answer = {
        "intro": "A little every day.",
        "habits": [
            {"title": "Code for 30 minutes", "frequency": "weekdays", "reminder": "06:30", "minutes": 30},
            {"title": "Review the week", "frequency": "one_day", "day": "sunday", "reminder": "25:99"},
        ],
        "tasks": [{"title": "Pick the 3 apps", "due_date": later(3)}, {"title": "Too far", "due_date": later(40)}, {"title": ""}],
        "dates": [{"number": 1, "due_date": later(10)}, {"number": 2, "due_date": later(20)}, {"number": 9, "due_date": later(5)}],
        "plan": "If I miss a day, I do 10 minutes the next morning.",
    }
    before = len(client.get("/api/habits", headers=h(verified_user)).json())
    response = client.post(f"/api/ai/assist/goals/{goal['id']}/system", json={"time": "30"}, headers=h(verified_user))
    assert response.status_code == 200, response.text
    data = response.json()
    assert [x["reminder"] for x in data["habits"]] == ["06:30", None]
    assert data["habits"][0]["label"] == "Weekdays · 30 min · 6:30 AM"
    assert data["tasks"][0]["due_date"] == later(3) and data["tasks"][1]["due_date"] is None and len(data["tasks"]) == 2
    # Only the undated milestone that isn't done gets a date.
    assert [(d["milestone_id"], d["due_date"]) for d in data["dates"]] == [(second["id"], later(20))]
    assert data["plan"].startswith("If I miss a day")
    system = fake.calls[-1]["system"]
    assert goal["title"] in system and "Milestone 1" in system and "about 30 minutes" in system
    assert len(client.get("/api/habits", headers=h(verified_user)).json()) == before  # Nothing saved.
    tunde = other_member(client, outbox)
    consent(client, tunde)
    assert client.post(f"/api/ai/assist/goals/{goal['id']}/system", json={}, headers=tunde).status_code == 404
