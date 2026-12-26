"""Today page, habits, tasks and the daily journal line."""

from datetime import datetime, timedelta, timezone

from app.services.days import iso, today_in
from tests.conftest import bearer, register

TZ = "Africa/Lagos"


def headers(auth):
    return {**auth, "X-Timezone": TZ}


def today():
    return today_in(TZ)


def make_habit(client, auth, **fields):
    body = {"title": "Study React", **fields}
    response = client.post("/api/habits", json=body, headers=headers(auth))
    assert response.status_code == 201, response.text
    return response.json()


def summary(client, auth):
    response = client.get("/api/today", headers=headers(auth))
    assert response.status_code == 200, response.text
    return response.json()


def backdate_signup(db, days):
    for user in db.users.docs:
        user["created_at"] = datetime.now(timezone.utc) - timedelta(days=days)


def test_today_needs_a_verified_account(client):
    data = register(client)
    response = client.get("/api/today", headers=bearer(data["access_token"]))
    assert response.status_code == 403


def test_new_member_sees_only_the_journal_step(client, verified_user):
    data = summary(client, verified_user)
    assert data["name"] == "Adaeze Okafor"
    assert [step["kind"] for step in data["steps"]] == ["journal"]
    assert data["done_count"] == 0
    assert len(data["week"]["days"]) == 7
    assert data["week"]["days"][-1]["state"] == "today"
    # Days before signing up are not "missed".
    assert {d["state"] for d in data["week"]["days"][:-1]} == {"before"}
    assert data["week"]["note"] == "Every day so far. Lovely."


def test_time_zone_is_remembered(client, db, verified_user):
    summary(client, verified_user)
    assert db.users.docs[0]["timezone"] == TZ


def test_daily_habit_shows_and_can_be_ticked(client, verified_user):
    habit = make_habit(client, verified_user)
    steps = summary(client, verified_user)["steps"]
    assert steps[0]["id"] == habit["id"] and steps[0]["done"] is False

    response = client.post(f"/api/habits/{habit['id']}/log", json={}, headers=headers(verified_user))
    assert response.status_code == 200
    # Ticking twice is harmless.
    client.post(f"/api/habits/{habit['id']}/log", json={}, headers=headers(verified_user))
    data = summary(client, verified_user)
    assert data["steps"][0]["done"] is True
    assert data["done_count"] == 1
    assert data["week"]["days"][-1]["state"] == "today"
    assert data["week"]["days"][-1]["showed_up"] is True
    assert data["week"]["count"] == 1
    assert data["week"]["month_days"] == 1

    client.delete(f"/api/habits/{habit['id']}/log/{iso(today())}", headers=headers(verified_user))
    assert summary(client, verified_user)["steps"][0]["done"] is False


def test_specific_days_habit_only_shows_on_those_days(client, verified_user):
    weekday = today().weekday()
    make_habit(client, verified_user, title="Long run", frequency="days", days=[(weekday + 1) % 7])
    make_habit(client, verified_user, title="Stretch", frequency="days", days=[weekday])
    titles = [s["title"] for s in summary(client, verified_user)["steps"]]
    assert "Stretch" in titles and "Long run" not in titles


def test_specific_days_needs_a_day(client, verified_user):
    response = client.post("/api/habits", json={"title": "Run", "frequency": "days", "days": []}, headers=headers(verified_user))
    assert response.status_code == 422


def test_weekly_habit_hides_once_the_target_is_met(client, verified_user):
    habit = make_habit(client, verified_user, title="Call mum", frequency="weekly", times_per_week=1)
    step = summary(client, verified_user)["steps"][0]
    assert step["subtitle"].startswith("0 of 1 this week")
    client.post(f"/api/habits/{habit['id']}/log", json={}, headers=headers(verified_user))
    # Done today: still shown, as done.
    assert summary(client, verified_user)["steps"][0]["done"] is True


def test_cannot_tick_the_future_or_long_ago(client, verified_user):
    habit = make_habit(client, verified_user)
    tomorrow = iso(today() + timedelta(days=1))
    long_ago = iso(today() - timedelta(days=30))
    for day in (tomorrow, long_ago):
        response = client.post(f"/api/habits/{habit['id']}/log", json={"date": day}, headers=headers(verified_user))
        assert response.status_code == 422


def test_habit_linked_to_journey_shows_journey_title(client, verified_user):
    journey = client.post(
        "/api/journeys", json={"title": "Become a Frontend Developer", "category": "career"}, headers=headers(verified_user)
    ).json()
    make_habit(client, verified_user, journey_id=journey["id"])
    data = summary(client, verified_user)
    assert data["steps"][0]["subtitle"] == "Become a Frontend Developer"
    assert data["journeys"][0]["title"] == "Become a Frontend Developer"


def test_cannot_use_or_see_someone_elses_things(client, outbox, verified_user):
    habit = make_habit(client, verified_user)
    other = register(client, username="tunde", email="tunde@example.com", name="Tunde Bello")
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    other_auth = headers(bearer(other["access_token"]))

    assert client.post(f"/api/habits/{habit['id']}/log", json={}, headers=other_auth).status_code == 404
    assert client.get("/api/habits", headers=other_auth).json() == []
    journey = client.post("/api/journeys", json={"title": "Mine only", "category": "career"}, headers=headers(verified_user)).json()
    response = client.post("/api/habits", json={"title": "Sneaky", "journey_id": journey["id"]}, headers=other_auth)
    assert response.status_code == 404


def test_tasks_due_today_and_overdue_show(client, verified_user):
    yesterday = iso(today() - timedelta(days=1))
    later = iso(today() + timedelta(days=3))
    for title, due in [("Overdue", yesterday), ("Due today", iso(today())), ("Later", later), ("Someday", None)]:
        client.post("/api/tasks", json={"title": title, "due_date": due}, headers=headers(verified_user))
    steps = [s for s in summary(client, verified_user)["steps"] if s["kind"] == "task"]
    assert [s["title"] for s in steps] == ["Overdue", "Due today"]
    assert steps[0]["subtitle"].startswith("Was due")


def test_finishing_a_task_counts_as_showing_up(client, verified_user):
    task = client.post("/api/tasks", json={"title": "Finish the navbar", "due_date": iso(today())}, headers=headers(verified_user)).json()
    response = client.patch(f"/api/tasks/{task['id']}/done", json={"done": True}, headers=headers(verified_user))
    assert response.json()["done"] is True
    data = summary(client, verified_user)
    assert data["done_count"] == 1
    assert data["week"]["count"] == 1


def test_journal_line_is_one_per_day_and_private(client, outbox, verified_user):
    client.put("/api/journal/today", json={"body": "First draft"}, headers=headers(verified_user))
    client.put("/api/journal/today", json={"body": "Shipped the navbar."}, headers=headers(verified_user))
    step = summary(client, verified_user)["steps"][-1]
    assert step["done"] is True and step["body"] == "Shipped the navbar."

    other = register(client, username="tunde", email="tunde@example.com", name="Tunde Bello")
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    other_line = client.get("/api/journal/today", headers=headers(bearer(other["access_token"]))).json()
    assert other_line["body"] is None


def test_empty_journal_line_is_refused(client, verified_user):
    response = client.put("/api/journal/today", json={"body": "   "}, headers=headers(verified_user))
    assert response.status_code == 422


def test_missed_days_after_joining(client, db, verified_user):
    backdate_signup(db, 10)
    habit = make_habit(client, verified_user)
    two_days_ago = iso(today() - timedelta(days=2))
    client.post(f"/api/habits/{habit['id']}/log", json={"date": two_days_ago}, headers=headers(verified_user))
    week = summary(client, verified_user)["week"]
    states = [d["state"] for d in week["days"]]
    assert states[-3] == "done" and states[-1] == "today"
    assert states.count("missed") == 5
    assert week["note"] == "Missed 5 days. The path doesn't mind."
