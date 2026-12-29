"""Step 38: the weekly plan question in the Sunday reflection."""

import asyncio
from datetime import date, datetime, timezone

from tests.test_journeys import h
from tests.test_plan import _saved_plan, at


def week(client, auth):
    response = client.get("/api/plan/week", headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def test_no_plan_means_no_question(client, verified_user):
    at(client, date(2027, 1, 10))
    assert week(client, verified_user) == {"available": False, "reason": "no_plan"}
    client.app.dependency_overrides.clear()


def test_plan_next_week(client, verified_user):
    _saved_plan(client, verified_user)
    # Last week's goals: one done, one not.
    a = client.post("/api/weekly-goals", json={"week_start": "2027-01-04", "title": "Read chapter 2"}, headers=h(verified_user)).json()
    b = client.post("/api/weekly-goals", json={"week_start": "2027-01-04", "title": "Call the bank"}, headers=h(verified_user)).json()
    client.patch(f"/api/weekly-goals/{a['id']}", json={"done": True}, headers=h(verified_user))

    at(client, date(2027, 1, 10))  # Sunday: plan the week of 11 January.
    data = week(client, verified_user)
    assert data["available"] and data["week_start"] == "2027-01-11" and data["week_label"] == "11–17 January"
    assert data["this_week"] is False and data["quarter"] == 1 and data["saved"] is False
    assert [j["title"] for j in data["journeys"]] == ["Become a Frontend Developer", "Build Financial Discipline"]
    money = data["journeys"][1]
    assert [m["title"] for m in money["milestones"]] == ["₦150k emergency fund"]
    assert money["actions"] == [{"title": "Move ₦25,000 to savings", "schedule": "Mondays"}]
    assert [(g["title"], g["done"]) for g in data["last_week"]] == [("Read chapter 2", True), ("Call the bank", False)]

    # A stale page (another week) is refused.
    stale = {"week_start": "2027-01-04", "answers": ["x y"]}
    assert client.post("/api/plan/week", json=stale, headers=h(verified_user)).status_code == 409

    body = {"week_start": "2027-01-11", "answers": ["Finish module 3", "  ", "Save ₦25,000"], "carry": [a["id"], b["id"]]}
    saved = client.post("/api/plan/week", json=body, headers=h(verified_user))
    assert saved.status_code == 200, saved.text
    after = saved.json()
    # Only the unfinished goal is carried; blank answers are skipped.
    assert [g["title"] for g in after["planned"]] == ["Call the bank", "Finish module 3", "Save ₦25,000"] and after["saved"]

    # They're next week's weekly goals in the habit tracker.
    goals = client.get("/api/weekly-goals", params={"start": "2027-01-11", "end": "2027-01-17"}, headers=h(verified_user)).json()
    assert sorted(g["title"] for g in goals) == ["Call the bank", "Finish module 3", "Save ₦25,000"]

    # Saving again doesn't make copies.
    client.post("/api/plan/week", json=body, headers=h(verified_user))
    assert len(week(client, verified_user)["planned"]) == 3

    # On Monday the page plans the week that's starting.
    at(client, date(2027, 1, 11))
    monday = week(client, verified_user)
    assert monday["week_start"] == "2027-01-11" and monday["this_week"] is True and monday["saved"]
    client.app.dependency_overrides.clear()


def test_question_off_and_sunday_reminder(client, db, verified_user):
    from app.services import reminders

    _saved_plan(client, verified_user)
    client.app.dependency_overrides.clear()
    client.get("/api/plan/status", headers=h(verified_user))  # Remembers the Lagos time zone.

    async def nothing(m):
        return None

    reminders._becoming, keep = nothing, reminders._becoming
    try:
        # Sunday 10 January 2027, 18:05 in Lagos: the weekly reflection points at the plan.
        asyncio.run(reminders.run(db, datetime(2027, 1, 10, 17, 5, tzinfo=timezone.utc)))
        sent = [n for n in db.notifications.docs if n["kind"] == "weekly_reflection"]
        assert len(sent) == 1 and sent[0]["link"] == "/plan/week" and sent[0]["extra"] == {"plan": True}
    finally:
        reminders._becoming = keep

    # Turned off in the plan: no question, the usual reminder.
    at(client, date(2026, 12, 29))
    plan = client.get("/api/plan/setup", headers=h(verified_user)).json()
    assert plan["weekly_question"] is True
    db.year_plans.docs[0]["weekly_question"] = False
    at(client, date(2027, 1, 10))
    assert week(client, verified_user) == {"available": False, "reason": "off"}
    assert client.post("/api/plan/week", json={"week_start": "2027-01-11", "answers": ["Go"]}, headers=h(verified_user)).status_code == 409
    client.app.dependency_overrides.clear()
