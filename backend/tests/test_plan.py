"""Year plan: focus journeys, quarters and weekly actions (Phase 8)."""

from datetime import date

from app.services.days import get_today
from tests.test_journeys import h, make_journey


def at(client, day: date):
    client.app.dependency_overrides[get_today] = lambda: day


def setup(client, auth):
    response = client.get("/api/plan/setup", headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def test_setup_suggests_quarters_and_save_applies_them(client, db, verified_user):
    at(client, date(2026, 12, 29))
    dev = make_journey(client, verified_user)
    money = make_journey(client, verified_user, title="Build Financial Discipline", category="finance", goals=[{"title": "Save", "milestones": [{"title": "₦150k emergency fund", "due_date": "2027-02-28"}, {"title": "₦600k saved", "due_date": "2027-06-30"}]}])
    talk = make_journey(client, verified_user, title="Become a Confident Public Speaker", goals=[])
    habit = client.post("/api/habits", json={"title": "Study React · 45 min", "journey_id": dev["id"], "frequency": "weekly", "times_per_week": 5}, headers=h(verified_user)).json()

    data = setup(client, verified_user)
    assert data["year"] == 2027 and data["start_quarter"] == 1 and data["draft"] is None
    by = {j["id"]: j for j in data["journeys"]}
    assert set(by) == {dev["id"], money["id"], talk["id"]}
    # Dated milestones go in the quarter they're due; undated ones spread out.
    assert [m["suggested"] for m in by[money["id"]]["milestones"]] == [1, 2]
    assert [m["suggested"] for m in by[dev["id"]]["milestones"]] == [1, 2, 3]
    assert all(m["quarter"] is None for m in by[dev["id"]]["milestones"])
    assert data["habits"][0]["title"].startswith("Study React")

    # A draft changes nothing yet.
    assert client.put("/api/plan/draft", json={"step": 2, "focus_ids": [dev["id"]]}, headers=h(verified_user)).status_code == 200
    assert setup(client, verified_user)["draft"]["step"] == 2
    assert client.get("/api/plan/status", headers=h(verified_user)).json()["state"] == "draft"

    dev_ms = by[dev["id"]]["milestones"]
    body = {
        "focus_ids": [dev["id"], money["id"]],
        "placements": [
            {"id": dev_ms[0]["id"], "journey_id": dev["id"], "quarter": 1},
            {"id": dev_ms[1]["id"], "journey_id": dev["id"], "quarter": 3},
            {"journey_id": dev["id"], "title": "Mentor 2 people into tech", "quarter": 4},
            {"id": by[money["id"]]["milestones"][0]["id"], "journey_id": money["id"], "quarter": 1},
            # Someone else's journey or a journey not in focus is ignored.
            {"journey_id": talk["id"], "title": "Speak at a meetup", "quarter": 2},
        ],
        "actions": [
            {"id": habit["id"], "journey_id": dev["id"], "days": [0, 1, 2, 3, 4]},
            {"journey_id": money["id"], "title": "No-spend Wednesday", "days": [2]},
        ],
        "monthly_checkin": True,
        "weekly_question": False,
    }
    saved = client.post("/api/plan", json=body, headers=h(verified_user))
    assert saved.status_code == 200, saved.text
    result = saved.json()
    assert result["new_habits"] == 1 and result["changed_habits"] == 1 and result["milestones_added"] == 1 and result["later"] == 1

    again = setup(client, verified_user)
    dev_after = {m["title"]: m for m in next(j for j in again["journeys"] if j["id"] == dev["id"])["milestones"]}
    assert dev_after["Finish the React course"]["quarter"] == 1 and dev_after["Finish the React course"]["due_date"] == "2027-03-31"
    assert dev_after["Build 3 small apps"]["quarter"] == 3 and dev_after["Build 3 small apps"]["due_date"] == "2027-09-30"
    assert dev_after["Mentor 2 people into tech"]["quarter"] == 4
    assert dev_after["Publish my site"]["quarter"] is None
    money_after = next(j for j in again["journeys"] if j["id"] == money["id"])["milestones"]
    assert money_after[0]["quarter"] == 1 and money_after[0]["due_date"] == "2027-02-28"  # Already in Q1: date kept.
    assert next(j for j in again["journeys"] if j["id"] == talk["id"])["milestones"] == []
    habits = {x["title"]: x for x in client.get("/api/habits", headers=h(verified_user)).json()}
    assert habits["Study React · 45 min"]["frequency"] == "days" and habits["Study React · 45 min"]["days"] == [0, 1, 2, 3, 4]
    assert habits["No-spend Wednesday"]["days"] == [2] and habits["No-spend Wednesday"]["start_date"] == "2027-01-01"
    assert again["saved"] and again["draft"] is None and again["weekly_question"] is False
    assert client.get("/api/plan/status", headers=h(verified_user)).json()["state"] == "saved"

    # The plan page, six weeks into the year.
    at(client, date(2027, 2, 15))
    habit_id = habits["No-spend Wednesday"]["id"]
    # Ticking happens in the habit tracker; the plan only reads it.
    client.app.dependency_overrides[get_today] = lambda: date(2027, 2, 17)
    assert client.post(f"/api/habits/{habit_id}/log", json={"date": "2027-02-17"}, headers=h(verified_user)).status_code in (200, 201)
    at(client, date(2027, 2, 17))
    page = client.get("/api/plan", headers=h(verified_user)).json()
    assert page["saved"] and page["week_number"] == 7 and page["quarter"] == 1 and page["weeks_left"] == 6
    assert [j["title"] for j in page["journeys"]] == [dev["title"], "Build Financial Discipline"]
    assert [l["title"] for l in page["later"]] == ["Become a Confident Public Speaker"]
    assert [m["quarter"] for m in page["journeys"][0]["milestones"]] == [1, 3, 4]
    money_week = page["week"]["groups"][1]["habits"][0]
    assert money_week["count"] == 1 and money_week["days"][2]["done"] and money_week["target"] == 1
    assert page["week"]["total"] == 6 and page["week"]["done"] == 1
    assert page["next_checkin"] == "2027-03-06" and page["checkin_month"] == "February"
    client.app.dependency_overrides.clear()


def test_save_needs_focus_and_named_actions(client, verified_user):
    at(client, date(2026, 12, 29))
    dev = make_journey(client, verified_user)
    assert client.post("/api/plan", json={"focus_ids": []}, headers=h(verified_user)).status_code == 422
    bad = {"focus_ids": [dev["id"]], "actions": [{"journey_id": dev["id"], "title": "Build something", "days": []}]}
    assert client.post("/api/plan", json=bad, headers=h(verified_user)).status_code == 422
    assert client.get("/api/plan", headers=h(verified_user)).json() == {"year": 2027, "saved": False}
    client.app.dependency_overrides.clear()


def test_plan_is_private(client, outbox, verified_user):
    from tests.test_journeys import other_member

    at(client, date(2026, 12, 29))
    dev = make_journey(client, verified_user)
    tunde = other_member(client, outbox)
    assert client.post("/api/plan", json={"focus_ids": [dev["id"]]}, headers=h(tunde)).status_code == 404
    assert setup(client, tunde)["journeys"] == []
    client.app.dependency_overrides.clear()
