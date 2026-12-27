"""Step 14: Becoming AI companion. The AI provider is always faked here."""

import pytest

from app.config import settings
from app.services import ai
from tests.test_journeys import h, make_journey, other_member

ALL_ON = {"journeys": True, "habits": True, "timeline": True, "community": True, "journal": True, "vision": True, "memory": True}


class FakeAI:
    """Stands in for ai.generate. Records what it was sent."""

    def __init__(self, answer=None, error=None):
        self.calls = []
        self.answer = answer or {"title": "December focus", "reply": "Start small.", "based_on": [], "suggestions": []}
        self.error = error

    async def __call__(self, system, messages, **kwargs):
        self.calls.append({"system": system, "messages": messages, **kwargs})
        if self.error:
            raise self.error
        return self.answer


@pytest.fixture
def fake(monkeypatch):
    fake_ai = FakeAI()
    monkeypatch.setattr(settings, "AI_API_KEY", "test-key")
    monkeypatch.setattr(ai, "generate", fake_ai)
    return fake_ai


def consent(client, auth, **permissions):
    response = client.post("/api/ai/consent", json={"permissions": permissions, "keep_history": True}, headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def start(client, auth, text="What should I focus on this month?"):
    response = client.post("/api/ai/conversations", json={"text": text}, headers=h(auth))
    assert response.status_code == 201, response.text
    conversation = response.json()["conversation"]
    answer = client.post(f"/api/ai/conversations/{conversation['id']}/reply", json={}, headers=h(auth))
    return conversation["id"], answer


def make_habit(client, auth, title="Read for 20 minutes"):
    response = client.post("/api/habits", json={"title": title}, headers=h(auth))
    assert response.status_code == 201, response.text
    return response.json()


def test_off_until_member_agrees(client, verified_user, fake):
    status = client.get("/api/ai/status", headers=h(verified_user)).json()
    assert status["consented"] is False
    assert all(value is False for value in status["permissions"].values())
    assert status["free_tier"] is True
    response = client.post("/api/ai/conversations", json={"text": "Hello"}, headers=h(verified_user))
    assert response.status_code == 409
    assert fake.calls == []


def test_not_set_up_says_so(client, verified_user):
    consent(client, verified_user)
    _, answer = start(client, verified_user)
    assert answer.status_code == 501
    assert answer.json()["detail"] == "Becoming AI isn't set up yet."


def test_only_allowed_areas_are_sent(client, verified_user, fake):
    journey = make_journey(client, verified_user)
    make_habit(client, verified_user)
    client.post("/api/journal", json={"title": "Private", "body": "my secret diary words"}, headers=h(verified_user))
    consent(client, verified_user, journeys=True)
    fake.answer = {
        "title": "Frontend focus",
        "reply": "Your next stop is close [J1]. Keep going (H1).",
        "based_on": ["J1", "H1", "Z9"],
        "suggestions": [
            {"kind": "goal", "title": "Apply to 3 frontend roles", "detail": "Practice interviews.", "journey": "J1", "deadline": "2001-01-01", "milestones": ["CV", "Portfolio", "Apply", "Extra"]},
            {"kind": "habit", "title": "Code for 30 minutes", "detail": "Keeps momentum.", "frequency": "hourly"},
            {"kind": "unknown", "title": "Nope", "detail": ""},
        ],
    }
    cid, answer = start(client, verified_user)
    assert answer.status_code == 200, answer.text
    system = fake.calls[0]["system"]
    assert "Become a Frontend Developer" in system
    assert "Read for 20 minutes" not in system  # habits not allowed
    assert "secret diary" not in system
    assert "adaeze@example.com" not in system
    message = answer.json()["message"]
    assert message["text"] == "Your next stop is close. Keep going."
    # Unknown or unshared references are dropped.
    assert [b["label"] for b in message["based_on"]] == ["Become a Frontend Developer · 0/3"]
    goal, habit = message["suggestions"]
    assert goal["journey_id"] == journey["id"]
    assert goal["deadline"] is None  # past dates dropped
    assert goal["milestones"] == ["CV", "Portfolio", "Apply"]
    assert habit["frequency"] == "daily"
    data = client.get(f"/api/ai/conversations/{cid}", headers=h(verified_user)).json()
    assert data["conversation"]["title"] == "Frontend focus"
    assert data["using"] == "1 journey"
    assert data["pending"] is False
    assert client.get("/api/ai/status", headers=h(verified_user)).json()["usage"]["used"] == 1


def test_private_content_is_never_sent_even_with_everything_on(client, verified_user, fake):
    client.post("/api/journal", json={"title": "Private", "body": "my secret diary words"}, headers=h(verified_user))
    consent(client, verified_user, **ALL_ON)
    start(client, verified_user)
    assert "secret diary" not in fake.calls[0]["system"]


def test_follow_up_sends_history(client, verified_user, fake):
    consent(client, verified_user)
    cid, _ = start(client, verified_user, "First question")
    response = client.post(f"/api/ai/conversations/{cid}/messages", json={"text": "Second question"}, headers=h(verified_user))
    assert response.status_code == 200, response.text
    sent = fake.calls[1]["messages"]
    assert [m["role"] for m in sent] == ["user", "assistant", "user"]
    assert sent[-1]["text"] == "Second question"
    assert response.json()["usage"]["used"] == 2


def test_failure_keeps_message_and_does_not_count(client, verified_user, fake):
    consent(client, verified_user)
    fake.error = ai.AIFailed()
    cid, answer = start(client, verified_user)
    assert answer.status_code == 502
    assert "Your message is saved" in answer.json()["detail"]
    data = client.get(f"/api/ai/conversations/{cid}", headers=h(verified_user)).json()
    assert data["pending"] is True
    assert client.get("/api/ai/status", headers=h(verified_user)).json()["usage"]["used"] == 0
    # Can't pile up messages while one is unanswered.
    blocked = client.post(f"/api/ai/conversations/{cid}/messages", json={"text": "Hello?"}, headers=h(verified_user))
    assert blocked.status_code == 409
    fake.error = None
    retry = client.post(f"/api/ai/conversations/{cid}/reply", json={}, headers=h(verified_user))
    assert retry.status_code == 200
    assert retry.json()["usage"]["used"] == 1


def test_resting_and_edit_message(client, verified_user, fake):
    consent(client, verified_user)
    fake.error = ai.AIResting()
    cid, answer = start(client, verified_user, "Help me plan")
    assert answer.status_code == 503
    assert "resting" in answer.json()["detail"]
    back = client.delete(f"/api/ai/conversations/{cid}/pending", headers=h(verified_user))
    assert back.json() == {"text": "Help me plan", "conversation_deleted": True}
    assert client.get(f"/api/ai/conversations/{cid}", headers=h(verified_user)).status_code == 404


def test_daily_limit(client, verified_user, fake, monkeypatch):
    monkeypatch.setattr(settings, "AI_DAILY_MESSAGES", 1)
    consent(client, verified_user)
    cid, answer = start(client, verified_user)
    assert answer.status_code == 200
    response = client.post(f"/api/ai/conversations/{cid}/messages", json={"text": "More"}, headers=h(verified_user))
    assert response.status_code == 429
    assert "today's 1 messages" in response.json()["detail"]
    assert len(fake.calls) == 1


def test_save_add_and_dismiss_suggestions(client, verified_user, fake):
    consent(client, verified_user)
    fake.answer = {
        "title": "Money",
        "reply": "Two ideas.",
        "based_on": [],
        "suggestions": [
            {"kind": "habit", "title": "Review spending every Sunday", "detail": "Builds awareness.", "frequency": "weekly"},
            {"kind": "reflection", "title": "What does enough look like?", "detail": "Clarifies priorities."},
        ],
    }
    cid, answer = start(client, verified_user)
    message = answer.json()["message"]
    habit_s, reflection = message["suggestions"]
    base = f"/api/ai/messages/{message['id']}/suggestions"

    saved = client.post(f"{base}/{habit_s['id']}/save", headers=h(verified_user))
    assert saved.status_code == 201
    assert saved.json()["source_title"] == "Money"
    again = client.post(f"{base}/{habit_s['id']}/save", headers=h(verified_user))
    assert again.json()["id"] == saved.json()["id"]

    habit = make_habit(client, verified_user, "Review spending every Sunday")
    added = client.post(
        "/api/ai/suggestions/added",
        json={"message_id": message["id"], "suggestion_id": habit_s["id"], "kind": "habit", "object_id": habit["id"]},
        headers=h(verified_user),
    )
    assert added.status_code == 200, added.text
    # A double tap is only counted once.
    twice = client.post(
        "/api/ai/suggestions/added",
        json={"message_id": message["id"], "suggestion_id": habit_s["id"], "kind": "habit", "object_id": habit["id"]},
        headers=h(verified_user),
    )
    assert twice.status_code == 200
    listed = client.get("/api/ai/saved", headers=h(verified_user)).json()["saved"]
    assert listed[0]["status"] == "added"

    assert client.post(f"{base}/{reflection['id']}/dismiss", headers=h(verified_user)).status_code == 200
    data = client.get(f"/api/ai/conversations/{cid}", headers=h(verified_user)).json()
    statuses = [s["status"] for s in data["messages"][-1]["suggestions"]]
    assert statuses == ["added", "dismissed"]
    assert data["conversation"]["added"] == 1

    # An answer with something added can't be regenerated away.
    regen = client.post(f"/api/ai/conversations/{cid}/reply", json={"regenerate": True}, headers=h(verified_user))
    assert regen.status_code == 409


def test_added_must_be_your_own_item(client, verified_user, outbox, fake):
    consent(client, verified_user)
    fake.answer = {"title": "T", "reply": "R", "based_on": [], "suggestions": [{"kind": "habit", "title": "Stretch", "detail": "D"}]}
    _, answer = start(client, verified_user)
    message = answer.json()["message"]
    tunde = other_member(client, outbox)
    theirs = make_habit(client, tunde, "Stretch")
    response = client.post(
        "/api/ai/suggestions/added",
        json={"message_id": message["id"], "suggestion_id": message["suggestions"][0]["id"], "kind": "habit", "object_id": theirs["id"]},
        headers=h(verified_user),
    )
    assert response.status_code == 404
    # And Tunde can't read Adaeze's conversation.
    assert client.get(f"/api/ai/conversations/{message['id']}", headers=h(tunde)).status_code == 404


def test_regenerate_replaces_last_answer(client, verified_user, fake):
    consent(client, verified_user)
    cid, _ = start(client, verified_user)
    fake.answer = {"title": "x", "reply": "A better answer.", "based_on": [], "suggestions": []}
    response = client.post(f"/api/ai/conversations/{cid}/reply", json={"regenerate": True}, headers=h(verified_user))
    assert response.status_code == 200
    messages = client.get(f"/api/ai/conversations/{cid}", headers=h(verified_user)).json()["messages"]
    assert [m["text"] for m in messages] == ["What should I focus on this month?", "A better answer."]


def test_history_off_keeps_only_current_and_delete_all(client, verified_user, fake):
    client.post("/api/ai/consent", json={"permissions": {}, "keep_history": False}, headers=h(verified_user))
    start(client, verified_user, "One")
    start(client, verified_user, "Two")
    listed = client.get("/api/ai/conversations", headers=h(verified_user)).json()["conversations"]
    assert len(listed) == 1
    assert client.delete("/api/ai/conversations", headers=h(verified_user)).status_code == 204
    assert client.get("/api/ai/conversations", headers=h(verified_user)).json()["conversations"] == []


def test_settings_and_turn_off(client, verified_user, fake):
    assert client.put("/api/ai/settings", json={"permissions": {}}, headers=h(verified_user)).status_code == 409
    consent(client, verified_user)
    updated = client.put("/api/ai/settings", json={"permissions": {"habits": True}, "keep_history": True}, headers=h(verified_user))
    assert updated.json()["permissions"]["habits"] is True
    assert client.post("/api/ai/turn-off", headers=h(verified_user)).status_code == 204
    assert client.get("/api/ai/status", headers=h(verified_user)).json()["consented"] is False


def test_delete_account_removes_ai_data(client, verified_user, fake):
    consent(client, verified_user)
    start(client, verified_user)
    db = client.app.state.db
    response = client.post("/api/settings/delete-account", json={"password": "password123"}, headers=h(verified_user))
    assert response.status_code in (200, 204), response.text
    for name in ("ai_settings", "ai_conversations", "ai_messages", "ai_usage"):
        assert db[name].docs == [], name
