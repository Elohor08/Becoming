"""Becoming Timeline."""

from datetime import timedelta

from app.services.days import iso
from tests.test_journeys import details, h, make_journey, other_member, today


def timeline(client, auth, **params):
    response = client.get("/api/timeline", params=params, headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def test_new_member_sees_started_journey_and_counts(client, verified_user):
    make_journey(client, verified_user)
    data = timeline(client, verified_user)
    assert [i["type"] for i in data["items"]] == ["journey_started"]
    assert data["items"][0]["title"] == "Started Become a Frontend Developer"
    assert data["counts"] == {"days": 1, "milestones": 0, "journeys_completed": 0, "evidence": 0}


def test_milestones_goals_and_completed_journeys_appear(client, verified_user):
    journey = make_journey(client, verified_user)
    stops = details(client, verified_user, journey["id"])["stops"]
    client.put(f"/api/milestones/{stops[2]['id']}/status", json={"completed": True, "on_timeline": True, "note": "private"}, headers=h(verified_user))
    client.put(f"/api/milestones/{stops[0]['id']}/status", json={"completed": True, "on_timeline": False}, headers=h(verified_user))
    goal_id = stops[2]["goal_id"]
    client.post(f"/api/goals/{goal_id}/complete", json={"completed": True}, headers=h(verified_user))
    done = client.put(f"/api/journeys/{journey['id']}", json={"title": journey["title"], "category": "career", "status": "completed"}, headers=h(verified_user))
    assert done.status_code == 200, done.text
    data = timeline(client, verified_user)
    types = {i["type"] for i in data["items"]}
    assert {"milestone", "goal_completed", "journey_started", "journey_completed"} <= types
    milestone_titles = [i["title"] for i in data["items"] if i["type"] == "milestone"]
    assert milestone_titles == ["Publish my site"]  # The other one was left off the timeline.
    goal = next(i for i in data["items"] if i["type"] == "goal_completed")
    assert goal["detail"] == "Goal completed with 1 of 1 milestones."
    assert goal["journey_title"] == "Become a Frontend Developer" and goal["category"] == "career"
    assert "private" not in [i.get("detail") for i in data["items"]]
    assert data["counts"]["milestones"] == 1 and data["counts"]["journeys_completed"] == 1


def test_reopening_takes_items_off_again(client, verified_user):
    journey = make_journey(client, verified_user)
    stop = details(client, verified_user, journey["id"])["stops"][0]
    client.put(f"/api/milestones/{stop['id']}/status", json={"completed": True, "on_timeline": True}, headers=h(verified_user))
    client.put(f"/api/milestones/{stop['id']}/status", json={"completed": False}, headers=h(verified_user))
    assert all(i["type"] != "milestone" for i in timeline(client, verified_user)["items"])


def test_habit_streak_of_seven_days(client, verified_user):
    start = today() - timedelta(days=6)
    habit = client.post("/api/habits", json={"title": "Study React", "category": "career", "start_date": iso(start)}, headers=h(verified_user)).json()
    for offset in range(7):
        client.post(f"/api/habits/{habit['id']}/log", json={"date": iso(start + timedelta(days=offset))}, headers=h(verified_user))
    streaks = [i for i in timeline(client, verified_user)["items"] if i["type"] == "habit_streak"]
    assert [s["title"] for s in streaks] == ["Study React: 7 days in a row"]
    assert streaks[0]["date"] == iso(today()) and streaks[0]["private"] is True


def test_journal_highlight_shows_title_only(client, verified_user):
    client.post("/api/journal", json={"title": "The navbar evening", "body": "secret words", "highlight": True}, headers=h(verified_user))
    client.post("/api/journal", json={"title": "Not highlighted", "body": "x"}, headers=h(verified_user))
    data = timeline(client, verified_user)
    highlights = [i for i in data["items"] if i["type"] == "journal_highlight"]
    assert [i["title"] for i in highlights] == ["The navbar evening"]
    assert "secret words" not in str(data)


def test_filters(client, verified_user):
    career = make_journey(client, verified_user)
    make_journey(client, verified_user, title="Run a 10K", category="health", goals=[])
    assert len(timeline(client, verified_user, category="health")["items"]) == 1
    assert [i["journey_id"] for i in timeline(client, verified_user, journey_id=career["id"])["items"]] == [career["id"]]
    assert timeline(client, verified_user, types="milestone")["items"] == []
    assert len(timeline(client, verified_user, range="30d")["items"]) == 2


def test_timeline_is_your_own(client, verified_user, outbox):
    make_journey(client, verified_user)
    other = other_member(client, outbox)
    assert timeline(client, other)["items"] == []



def test_two_separate_streaks_get_their_own_items():
    from app.routers.timeline import streak_marks

    start = today() - timedelta(days=16)
    ticks = {iso(start + timedelta(days=o)) for o in [*range(7), *range(9, 16)]}  # Seven days, a break, seven more.
    marks = streak_marks({"start_date": iso(start), "frequency": "daily"}, ticks, today())
    assert [(length, unit) for _, length, unit in marks] == [(7, "days"), (7, "days")]
    assert len({when for when, _, _ in marks}) == 2  # The timeline id includes the date, so each is its own item.
