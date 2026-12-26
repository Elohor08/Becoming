"""Tasks page data and the full journal."""

from tests.conftest import bearer, register

TZ = "Africa/Lagos"


def h(auth):
    return {**auth, "X-Timezone": TZ}


def other_member(client, outbox):
    data = register(client, username="tunde", email="tunde@example.com", name="Tunde Bello")
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    return h(bearer(data["access_token"]))


def make_journey(client, auth):
    body = {"title": "Become a Frontend Developer", "category": "career", "goals": [{"title": "Ship my portfolio site"}]}
    journey = client.post("/api/journeys", json=body, headers=h(auth)).json()
    goal = client.get(f"/api/journeys/{journey['id']}", headers=h(auth)).json()["goals"][0]
    return journey, goal


def test_task_list_names_journey_and_goal(client, verified_user):
    journey, goal = make_journey(client, verified_user)
    client.post("/api/tasks", json={"title": "Finish the navbar", "goal_id": goal["id"]}, headers=h(verified_user))
    client.post("/api/tasks", json={"title": "Book a physio session"}, headers=h(verified_user))
    tasks = client.get("/api/tasks", headers=h(verified_user)).json()
    assert tasks[0]["journey_title"] == "Become a Frontend Developer"
    assert tasks[0]["goal_title"] == "Ship my portfolio site"
    assert tasks[1]["journey_title"] is None


def test_edit_and_delete_task(client, outbox, verified_user):
    task = client.post("/api/tasks", json={"title": "Pay bills"}, headers=h(verified_user)).json()
    edited = client.put(f"/api/tasks/{task['id']}", json={"title": "Pay the bills", "due_date": "2027-01-05"}, headers=h(verified_user)).json()
    assert edited["title"] == "Pay the bills" and edited["due_date"] == "2027-01-05"
    other = other_member(client, outbox)
    assert client.put(f"/api/tasks/{task['id']}", json={"title": "Mine now"}, headers=other).status_code == 404
    assert client.get("/api/tasks", headers=other).json() == []
    assert client.delete(f"/api/tasks/{task['id']}", headers=h(verified_user)).status_code == 204


def entry(client, auth, **fields):
    body = {"title": "Three months of learning", "body": "In **September** I couldn't read a *for* loop.", "tags": ["#Wins", "wins", "lessons"], **fields}
    response = client.post("/api/journal", json=body, headers=h(auth))
    assert response.status_code == 201, response.text
    return response.json()


def test_create_entry_tidies_tags_and_excerpt(client, verified_user):
    journey, _ = make_journey(client, verified_user)
    made = entry(client, verified_user, journey_id=journey["id"], prompt="What progress have I made?")
    assert made["tags"] == ["wins", "lessons"]
    assert made["excerpt"] == "In September I couldn't read a for loop."
    assert made["body"].startswith("In **September**")
    assert made["journey_title"] == "Become a Frontend Developer"
    assert made["kind"] == "entry"


def test_list_search_and_tag_filter(client, verified_user):
    entry(client, verified_user)
    entry(client, verified_user, title="Why I want an emergency fund", body="Never borrowing again.", tags=["money"])
    client.put("/api/journal/today", json={"body": "Shipped the habit form."}, headers=h(verified_user))
    listed = client.get("/api/journal", headers=h(verified_user)).json()
    assert len(listed) == 3
    assert "body" not in listed[0]  # The list carries excerpts only.
    assert {e["kind"] for e in listed} == {"entry", "line"}
    assert [e["title"] for e in client.get("/api/journal", params={"tag": "#money"}, headers=h(verified_user)).json()] == ["Why I want an emergency fund"]
    found = client.get("/api/journal", params={"q": "borrowing"}, headers=h(verified_user)).json()
    assert [e["title"] for e in found] == ["Why I want an emergency fund"]


def test_update_entry_and_line(client, verified_user):
    made = entry(client, verified_user)
    saved = client.put(f"/api/journal/{made['id']}", json={"title": "New title", "body": "## Wins\nShipped it.", "highlight": True}, headers=h(verified_user)).json()
    assert saved["title"] == "New title" and saved["highlight"] is True and saved["tags"] == []
    client.put("/api/journal/today", json={"body": "One line."}, headers=h(verified_user))
    line = next(e for e in client.get("/api/journal", headers=h(verified_user)).json() if e["kind"] == "line")
    updated = client.put(f"/api/journal/{line['id']}", json={"body": "One better line.", "title": "ignored"}, headers=h(verified_user)).json()
    assert updated["body"] == "One better line." and updated["title"] is None
    assert client.get("/api/journal/today", headers=h(verified_user)).json()["body"] == "One better line."
    too_long = client.put(f"/api/journal/{line['id']}", json={"body": "x" * 300}, headers=h(verified_user))
    assert too_long.status_code == 422


def test_journal_is_private(client, outbox, verified_user):
    made = entry(client, verified_user)
    other = other_member(client, outbox)
    assert client.get(f"/api/journal/{made['id']}", headers=other).status_code == 404
    assert client.put(f"/api/journal/{made['id']}", json={"body": "hacked"}, headers=other).status_code == 404
    assert client.delete(f"/api/journal/{made['id']}", headers=other).status_code == 404
    assert client.get("/api/journal", headers=other).json() == []
    assert client.get("/api/journal", params={"q": "September"}, headers=other).json() == []


def test_entry_journey_must_be_your_own(client, outbox, verified_user):
    journey, _ = make_journey(client, verified_user)
    other = other_member(client, outbox)
    response = client.post("/api/journal", json={"title": "Sneaky", "journey_id": journey["id"]}, headers=other)
    assert response.status_code == 404


def test_delete_entry(client, verified_user):
    made = entry(client, verified_user)
    assert client.delete(f"/api/journal/{made['id']}", headers=h(verified_user)).status_code == 204
    assert client.get(f"/api/journal/{made['id']}", headers=h(verified_user)).status_code == 404
