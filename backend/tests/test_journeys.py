"""Journeys, goals, milestones and identities."""

from datetime import timedelta

from app.services.days import iso, today_in
from tests.conftest import bearer, register

TZ = "Africa/Lagos"


def h(auth):
    return {**auth, "X-Timezone": TZ}


def today():
    return today_in(TZ)


def make_journey(client, auth, **fields):
    body = {
        "title": "Become a Frontend Developer",
        "category": "career",
        "why": "Work I'm proud of.",
        "goals": [
            {"title": "Learn the basics", "milestones": [{"title": "Finish the React course"}, {"title": "Build 3 small apps"}]},
            {"title": "Ship my portfolio site", "milestones": [{"title": "Publish my site"}]},
        ],
        **fields,
    }
    response = client.post("/api/journeys", json=body, headers=h(auth))
    assert response.status_code == 201, response.text
    return response.json()


def details(client, auth, journey_id):
    response = client.get(f"/api/journeys/{journey_id}", headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def other_member(client, outbox):
    data = register(client, username="tunde", email="tunde@example.com", name="Tunde Bello")
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    return bearer(data["access_token"])


def test_create_journey_with_goals_makes_stops_in_order(client, verified_user):
    journey = make_journey(client, verified_user)
    assert journey["visibility"] == "private"
    assert journey["status"] == "active"
    data = details(client, verified_user, journey["id"])
    assert [s["title"] for s in data["stops"]] == ["Finish the React course", "Build 3 small apps", "Publish my site"]
    assert data["stops_total"] == 3 and data["stops_reached"] == 0
    assert data["current_stop"] == 1
    assert data["next_stop"]["title"] == "Finish the React course"
    assert data["why"] == "Work I'm proud of."


def test_reaching_a_stop_moves_you_along(client, verified_user):
    journey = make_journey(client, verified_user)
    first = details(client, verified_user, journey["id"])["stops"][0]
    response = client.put(
        f"/api/milestones/{first['id']}/status",
        json={"completed": True, "note": "Late nights, worth it.", "on_timeline": True},
        headers=h(verified_user),
    )
    assert response.status_code == 200
    assert response.json()["completed_on"] == iso(today())
    data = details(client, verified_user, journey["id"])
    assert data["stops_reached"] == 1
    assert data["next_stop"]["title"] == "Build 3 small apps"

    listed = client.get("/api/journeys", headers=h(verified_user)).json()[0]
    assert listed["stops_reached"] == 1 and listed["stops_total"] == 3

    today_card = client.get("/api/today", headers=h(verified_user)).json()["journeys"][0]
    assert today_card["current_stop"] == 2 and today_card["next_stop"]["title"] == "Build 3 small apps"


def test_milestone_note_never_reaches_activity(client, db, verified_user):
    journey = make_journey(client, verified_user)
    first = details(client, verified_user, journey["id"])["stops"][0]
    client.put(f"/api/milestones/{first['id']}/status", json={"completed": True, "note": "secret thoughts"}, headers=h(verified_user))
    assert all("secret thoughts" not in str(event) for event in db.activity_events.docs)


def test_cannot_complete_a_milestone_in_the_future(client, verified_user):
    journey = make_journey(client, verified_user)
    first = details(client, verified_user, journey["id"])["stops"][0]
    later = iso(today() + timedelta(days=10))
    response = client.put(f"/api/milestones/{first['id']}/status", json={"completed": True, "completed_on": later}, headers=h(verified_user))
    assert response.status_code == 422


def test_goal_page_shows_milestones_tasks_and_activity(client, verified_user):
    journey = make_journey(client, verified_user)
    data = details(client, verified_user, journey["id"])
    goal_id = data["goals"][1]["id"]
    client.post("/api/tasks", json={"title": "Buy the domain", "goal_id": goal_id, "due_date": iso(today())}, headers=h(verified_user))
    deadline = iso(today() + timedelta(days=20))
    client.put(f"/api/goals/{goal_id}", json={"title": "Ship my portfolio site", "deadline": deadline}, headers=h(verified_user))

    goal = client.get(f"/api/goals/{goal_id}", headers=h(verified_user)).json()
    assert goal["journey"]["title"] == "Become a Frontend Developer"
    assert [m["title"] for m in goal["milestones"]] == ["Publish my site"]
    assert goal["tasks"][0]["title"] == "Buy the domain"
    texts = [a["text"] for a in goal["activity"]]
    assert texts[0].startswith("Deadline set to") and texts[-1] == "Goal created"
    assert goal["status"] == "in_progress"


def test_task_linked_to_goal_gets_its_journey(client, verified_user):
    journey = make_journey(client, verified_user)
    goal_id = details(client, verified_user, journey["id"])["goals"][0]["id"]
    task = client.post("/api/tasks", json={"title": "Read the docs", "goal_id": goal_id}, headers=h(verified_user)).json()
    assert task["journey_id"] == journey["id"]


def test_overdue_and_completed_goals(client, verified_user):
    journey = make_journey(client, verified_user)
    goal_id = details(client, verified_user, journey["id"])["goals"][0]["id"]
    past = iso(today() - timedelta(days=3))
    start = iso(today() - timedelta(days=30))
    client.put(f"/api/goals/{goal_id}", json={"title": "Learn the basics", "start_date": start, "deadline": past}, headers=h(verified_user))
    assert client.get(f"/api/goals/{goal_id}", headers=h(verified_user)).json()["status"] == "overdue"
    response = client.post(f"/api/goals/{goal_id}/complete", json={"completed": True}, headers=h(verified_user))
    assert response.json()["status"] == "completed"


def test_add_goal_and_milestone_later(client, verified_user):
    journey = make_journey(client, verified_user, goals=[])
    goal = client.post("/api/goals", json={"journey_id": journey["id"], "title": "Run a 5K", "milestones": ["Run 2K", ""]}, headers=h(verified_user)).json()
    client.post("/api/milestones", json={"goal_id": goal["id"], "title": "Run 5K under 30 min"}, headers=h(verified_user))
    data = details(client, verified_user, journey["id"])
    assert [s["title"] for s in data["stops"]] == ["Run 2K", "Run 5K under 30 min"]


def test_update_status_and_visibility(client, verified_user):
    journey = make_journey(client, verified_user, status="not_started")
    body = {"title": journey["title"], "category": "career", "status": "completed", "visibility": "public"}
    updated = client.put(f"/api/journeys/{journey['id']}", json=body, headers=h(verified_user)).json()
    assert updated["status"] == "completed" and updated["completed_on"] == iso(today())
    assert updated["visibility"] == "public"
    # Completed journeys leave Today.
    assert client.get("/api/today", headers=h(verified_user)).json()["journeys"] == []


def test_target_before_start_is_refused(client, verified_user):
    response = client.post(
        "/api/journeys",
        json={"title": "Run a marathon", "category": "health", "start_date": "2027-05-01", "target_date": "2027-01-01"},
        headers=h(verified_user),
    )
    assert response.status_code == 422


def test_identity_link(client, verified_user):
    identity = client.post("/api/identities", json={"title": "Becoming a Better Communicator"}, headers=h(verified_user)).json()
    journey = make_journey(client, verified_user, identity_id=identity["id"])
    assert details(client, verified_user, journey["id"])["identity"]["title"] == "Becoming a Better Communicator"


def test_attaching_habits_links_them(client, verified_user):
    habit = client.post("/api/habits", json={"title": "Study React"}, headers=h(verified_user)).json()
    journey = make_journey(client, verified_user, habit_ids=[habit["id"]])
    habits = details(client, verified_user, journey["id"])["habits"]
    assert habits[0]["title"] == "Study React" and habits[0]["schedule"] == "Daily"


def test_private_journeys_stay_private(client, outbox, verified_user):
    journey = make_journey(client, verified_user)
    goal_id = details(client, verified_user, journey["id"])["goals"][0]["id"]
    stop_id = details(client, verified_user, journey["id"])["stops"][0]["id"]
    other = h(other_member(client, outbox))
    assert client.get(f"/api/journeys/{journey['id']}", headers=other).status_code == 404
    assert client.get(f"/api/goals/{goal_id}", headers=other).status_code == 404
    assert client.put(f"/api/milestones/{stop_id}/status", json={"completed": True}, headers=other).status_code == 404
    assert client.post("/api/goals", json={"journey_id": journey["id"], "title": "Sneaky"}, headers=other).status_code == 404
    assert client.post("/api/tasks", json={"title": "Sneaky", "goal_id": goal_id}, headers=other).status_code == 404
    assert client.get("/api/journeys", headers=other).json() == []


def test_delete_journey_keeps_habits(client, verified_user):
    habit = client.post("/api/habits", json={"title": "Study React"}, headers=h(verified_user)).json()
    journey = make_journey(client, verified_user, habit_ids=[habit["id"]])
    assert client.delete(f"/api/journeys/{journey['id']}", headers=h(verified_user)).status_code == 204
    assert client.get(f"/api/journeys/{journey['id']}", headers=h(verified_user)).status_code == 404
    habits = client.get("/api/habits", headers=h(verified_user)).json()
    assert habits[0]["journey_id"] is None


def test_onboarding_journey_still_works(client, verified_user):
    response = client.post(
        "/api/onboarding/complete",
        json={"journey": {"title": "Become a Junior Developer", "category": "career", "target_month": "2027-06"}},
        headers=h(verified_user),
    )
    assert response.status_code == 200
    listed = client.get("/api/journeys", headers=h(verified_user)).json()
    assert listed[0]["target_month"] == "2027-06" and listed[0]["stops_total"] == 0
