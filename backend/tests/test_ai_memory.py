"""Step 15: Personal Growth Memory."""

from tests.test_ai import consent, fake, start  # noqa: F401  (fake is a fixture)
from tests.test_journeys import h, make_journey, other_member


def set_interests(client, interests):
    db = client.app.state.db
    user = next(u for u in db.users.docs if u["username"] == "adaeze")
    db.profiles.docs = [p for p in db.profiles.docs if p["user_id"] != user["_id"]]
    db.profiles.docs.append({"user_id": user["_id"], "interests": interests})


def memory(client, auth):
    response = client.get("/api/ai/memory", headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def items(data, section=None):
    return [m for s in data["sections"] for m in s["items"] if section is None or s["key"] == section]


def test_empty_memory_asks_questions(client, verified_user):
    data = memory(client, verified_user)
    assert data["count"] == 0
    assert data["enabled"] is False
    assert [s["key"] for s in data["sections"]] == ["becoming", "priorities", "interests", "focus", "preferences", "patterns"]
    assert len(data["questions"]) == 3


def test_add_edit_switch_off_and_delete(client, verified_user):
    bad = client.post("/api/ai/memory", json={"section": "preferences", "text": " "}, headers=h(verified_user))
    assert bad.status_code == 422
    added = client.post("/api/ai/memory", json={"section": "preferences", "text": "Prefers  short steps"}, headers=h(verified_user))
    assert added.status_code == 201
    m = added.json()
    assert m["text"] == "Prefers short steps" and m["source"] == "you" and m["use"] is True
    edited = client.put(f"/api/ai/memory/{m['id']}", json={"text": "Prefers short, practical steps", "use": False}, headers=h(verified_user))
    assert edited.json()["text"] == "Prefers short, practical steps"
    assert edited.json()["use"] is False
    assert client.delete(f"/api/ai/memory/{m['id']}", headers=h(verified_user)).status_code == 204
    assert memory(client, verified_user)["count"] == 0


def test_activity_memories_follow_permissions(client, verified_user, fake):
    set_interests(client, ["career", "finance"])
    journey = make_journey(client, verified_user)
    # Memory off: nothing is drawn from activity.
    consent(client, verified_user, journeys=True)
    assert items(memory(client, verified_user)) == []
    client.put("/api/ai/settings", json={"permissions": {"journeys": True, "memory": True}}, headers=h(verified_user))
    data = memory(client, verified_user)
    assert data["enabled"] is True
    priorities = items(data, "priorities")
    assert [m["text"] for m in priorities] == ["Become a Frontend Developer"]
    assert priorities[0]["source"] == "activity"
    assert priorities[0]["origin"]["link"] == f"/journeys/{journey['id']}"
    assert items(data, "interests")[0]["text"] == "Career and Professional Development, Financial Growth"
    assert items(data, "focus")[0]["text"] == "Finish the React course"

    # Deleted activity memories don't come back.
    client.delete(f"/api/ai/memory/{priorities[0]['id']}", headers=h(verified_user))
    assert items(memory(client, verified_user), "priorities") == []

    # Correcting one makes it the member's own.
    focus = items(memory(client, verified_user), "focus")[0]
    client.put(f"/api/ai/memory/{focus['id']}", json={"text": "Finish React by Friday"}, headers=h(verified_user))
    again = items(memory(client, verified_user), "focus")
    assert [(m["text"], m["source"]) for m in again] == [("Finish React by Friday", "you")]

    # Turning journeys off removes what came from them (but not what's yours).
    client.put("/api/ai/settings", json={"permissions": {"memory": True}}, headers=h(verified_user))
    data = memory(client, verified_user)
    assert [m["text"] for m in items(data, "focus")] == ["Finish React by Friday"]


def test_chat_remembers_and_observations_wait_for_confirmation(client, verified_user, fake):
    consent(client, verified_user, memory=True)
    fake.answer = {
        "title": "Getting into tech",
        "reply": "Great goal.",
        "based_on": [],
        "suggestions": [],
        "remember": [
            {"section": "becoming", "text": "Wants to become a frontend developer", "told": True},
            {"section": "patterns", "text": "Seems to work best in the mornings", "told": False},
            {"section": "nonsense", "text": "Ignored", "told": True},
        ],
    }
    cid, answer = start(client, verified_user, "I want to become a frontend developer")
    remembered = answer.json()["message"]["remembered"]
    assert [(m["text"], m["source"]) for m in remembered] == [
        ("Wants to become a frontend developer", "you"),
        ("Seems to work best in the mornings", "ai"),
    ]
    data = memory(client, verified_user)
    told = items(data, "becoming")[0]
    assert told["origin"]["label"] == 'You told me in "I want to become a frontend developer"'
    observation = items(data, "patterns")[0]
    assert observation["confirmed"] is False

    # Unconfirmed observations are never sent; confirmed facts are.
    fake.answer = {"title": "x", "reply": "Ok.", "based_on": [], "suggestions": [], "remember": [{"section": "becoming", "text": "wants to become a FRONTEND developer!", "told": True}]}
    client.post(f"/api/ai/conversations/{cid}/messages", json={"text": "More"}, headers=h(verified_user))
    system = fake.calls[-1]["system"]
    assert "Wants to become a frontend developer" in system
    assert "mornings" not in system
    assert memory(client, verified_user)["count"] == 2  # the repeat was skipped

    client.post(f"/api/ai/memory/{observation['id']}/confirm", headers=h(verified_user))
    client.post(f"/api/ai/conversations/{cid}/messages", json={"text": "Again"}, headers=h(verified_user))
    assert "Seems to work best in the mornings" in fake.calls[-1]["system"]

    # "Not right" deletes it, and the same guess isn't stored again.
    client.delete(f"/api/ai/memory/{observation['id']}", headers=h(verified_user))
    fake.answer = {"title": "x", "reply": "Ok.", "based_on": [], "suggestions": [], "remember": [{"section": "patterns", "text": "Seems to work best in the mornings", "told": False}]}
    client.post(f"/api/ai/conversations/{cid}/messages", json={"text": "Once more"}, headers=h(verified_user))
    assert items(memory(client, verified_user), "patterns") == []


def test_memory_off_remembers_nothing(client, verified_user, fake):
    consent(client, verified_user)
    fake.answer = {"title": "x", "reply": "Ok.", "based_on": [], "suggestions": [], "remember": [{"section": "focus", "text": "Learning React", "told": True}]}
    _, answer = start(client, verified_user)
    assert answer.json()["message"]["remembered"] == []
    assert "turned memory off" in fake.calls[0]["system"]
    assert memory(client, verified_user)["count"] == 0


def test_switched_off_memory_is_not_used(client, verified_user, fake):
    consent(client, verified_user)
    m = client.post("/api/ai/memory", json={"section": "preferences", "text": "Likes voice notes"}, headers=h(verified_user)).json()
    client.put(f"/api/ai/memory/{m['id']}", json={"use": False}, headers=h(verified_user))
    start(client, verified_user)
    assert "voice notes" not in fake.calls[0]["system"]


def test_clear_all_and_privacy(client, verified_user, outbox, fake):
    set_interests(client, ["career"])
    consent(client, verified_user, memory=True)
    client.post("/api/ai/memory", json={"section": "focus", "text": "Shipping my portfolio"}, headers=h(verified_user))
    assert memory(client, verified_user)["count"] == 2
    tunde = other_member(client, outbox)
    mine = items(memory(client, verified_user))[0]
    assert client.put(f"/api/ai/memory/{mine['id']}", json={"text": "hacked"}, headers=h(tunde)).status_code == 404
    assert client.delete(f"/api/ai/memory/{mine['id']}", headers=h(tunde)).status_code == 404
    assert client.delete("/api/ai/memory", headers=h(verified_user)).status_code == 204
    assert memory(client, verified_user)["count"] == 0  # activity memories don't return


def test_delete_account_removes_memories(client, verified_user, fake):
    client.post("/api/ai/memory", json={"section": "focus", "text": "Shipping my portfolio"}, headers=h(verified_user))
    client.post("/api/settings/delete-account", json={"password": "password123"}, headers=h(verified_user))
    assert client.app.state.db.ai_memories.docs == []
