"""Step 19: last active, Welcome back, engagement states and messages from
Becoming (at most one a day, two a week, each reason once)."""

import asyncio
from datetime import timedelta

from bson import ObjectId

from app.services import engagement, reminders
from tests.test_journeys import h, make_journey
from tests.test_reminders import MONDAY, at, choose, habit, mine, tick


def me(db):
    return next(u for u in db.users.docs if u.get("email_verified"))


def run(db, day, clock="10:05"):
    return asyncio.run(reminders.run(db, at(day, clock)))


def messages(db):
    return [n["extra"]["title"] for n in mine(db, "becoming")]


def setup_member(db, *, onboarded_days_ago=10, away_days=0, created_days_ago=30, day=MONDAY):
    """Puts the member's dates relative to `day` 10 AM Lagos."""
    now = at(day, "10:00")
    user = me(db)
    user["timezone"] = "Africa/Lagos"
    user["created_at"] = now - timedelta(days=created_days_ago)
    user["onboarded_at"] = now - timedelta(days=onboarded_days_ago) if onboarded_days_ago is not None else None
    user["last_active_at"] = now - timedelta(days=away_days, hours=1)
    return user


def test_last_active_is_noted_at_most_hourly_and_welcome_back_shows_once(client, db, verified_user):
    client.get("/api/settings", headers=h(verified_user))
    user = me(db)
    first = user["last_active_at"]
    client.get("/api/settings", headers=h(verified_user))
    assert me(db)["last_active_at"] == first  # Not again within the hour.
    assert client.get("/api/engagement/welcome", headers=h(verified_user)).json() == {"show": False}

    journey = make_journey(client, verified_user, title="Become a Data Analyst")
    me(db)["last_active_at"] = first - timedelta(days=16)
    client.get("/api/settings", headers=h(verified_user))
    card = client.get("/api/engagement/welcome", headers=h(verified_user)).json()
    assert card["show"] and card["days"] == 16
    assert card["journey"]["title"] == "Become a Data Analyst" and card["next_stop"] == "Finish the React course"
    assert card["circle"] is None

    answer = client.post("/api/engagement/welcome", json={"choice": "step"}, headers=h(verified_user)).json()
    assert answer["link"] == f"/journeys/{journey['id']}"
    assert client.get("/api/engagement/welcome", headers=h(verified_user)).json() == {"show": False}


def test_lighter_week_means_one_evening_habit_nudge(client, db, verified_user):
    habit(client, db, verified_user, "Read 20 pages")
    me(db)["welcome_back"] = {"days": 9, "at": at(MONDAY, "07:00")}
    me(db)["light_until"] = None
    # Answering the card on the day itself.
    user = me(db)
    user["light_until"] = engagement.light_until(at(MONDAY, "07:00").date())
    run(db, MONDAY, "07:45")
    assert mine(db, "habit_reminder") == []
    run(db, MONDAY, "20:05")
    assert len(mine(db, "habit_reminder")) == 1
    run(db, "2027-01-11", "07:45")  # A week later it's back to normal.
    assert len(mine(db, "habit_reminder")) == 2

    answer = client.post("/api/engagement/welcome", json={"choice": "lighter"}, headers=h(verified_user)).json()
    assert answer["link"] == "/habits" and answer["light_until"]


def test_finish_setting_up_once_from_10am(db, client, verified_user):
    setup_member(db, onboarded_days_ago=None, created_days_ago=2)
    run(db, MONDAY, "09:30")
    assert messages(db) == []
    run(db, MONDAY)
    assert messages(db) == ["Finish setting up Becoming"]
    [sent] = mine(db, "becoming")
    assert sent["link"] == "/onboarding" and sent["extra"]["label"] == "Getting started"
    run(db, "2027-01-05")
    run(db, "2027-01-06")
    assert messages(db) == ["Finish setting up Becoming"]  # Once only.


def test_two_a_week_at_most_and_one_a_day(db, client, verified_user):
    # Away 8 days, onboarded long ago, no journey: two reasons to write.
    setup_member(db, onboarded_days_ago=20, away_days=8)
    run(db, MONDAY)
    run(db, MONDAY, "12:00")
    assert messages(db) == ["A gentle hello from Becoming"]
    run(db, "2027-01-05")
    assert messages(db) == ["A gentle hello from Becoming", "Turn what you want into a journey"]
    # A habit streak would also count, but the week's two are used.
    raw = habit(client, db, verified_user, "Read 20 pages")
    for n in range(28):
        tick(db, raw, (at("2027-01-06", "10:00").date() - timedelta(days=n)).isoformat())
    run(db, "2027-01-06")
    run(db, "2027-01-07")
    assert len(messages(db)) == 2
    me(db)["last_active_at"] = at("2027-01-12", "09:00")  # They came back.
    run(db, "2027-01-12")
    assert messages(db)[-1] == "You've done your habits 22 of the last 28 days."
    run(db, "2027-01-20")
    assert sum(t.startswith("You've done") for t in messages(db)) == 1  # Not again within 4 weeks.


def test_long_away_is_personal_and_journeys_get_a_first_step_nudge(db, client, verified_user):
    journey = make_journey(client, verified_user, title="Become a Data Analyst")
    raw = next(j for j in db.journeys.docs if str(j["_id"]) == journey["id"])
    raw["created_at"] = at(MONDAY, "10:00") - timedelta(days=5)
    setup_member(db, onboarded_days_ago=30, away_days=16)
    run(db, MONDAY)
    [sent] = mine(db, "becoming")
    assert sent["extra"]["title"].startswith("We kept your place")
    assert "\u201cBecome a Data Analyst\u201d is waiting, one stop before \u201cFinish the React course\u201d" in sent["extra"]["body"]
    assert sent["link"] == f"/journeys/{journey['id']}"
    # Email is on by default for these.
    assert any(e["key"] == "becoming" for e in db.email_outbox.docs)

    me(db)["last_active_at"] = at("2027-01-05", "09:00")
    run(db, "2027-01-05")
    assert messages(db)[-1] == "Your journey is ready for its first step"
    assert "was created 6 days ago" in mine(db, "becoming")[-1]["extra"]["body"]


def test_no_first_step_nudge_once_something_is_done(db, client, verified_user):
    journey = make_journey(client, verified_user)
    raw = next(j for j in db.journeys.docs if str(j["_id"]) == journey["id"])
    raw["created_at"] = at(MONDAY, "10:00") - timedelta(days=5)
    db.activity_events.docs.append({"_id": ObjectId(), "owner_id": raw["owner_id"], "journey_id": raw["_id"], "type": "milestone_completed"})
    setup_member(db, onboarded_days_ago=30)
    run(db, MONDAY)
    assert messages(db) == []


def test_turned_off_means_nothing(db, client, verified_user):
    setup_member(db, onboarded_days_ago=None, created_days_ago=2)
    choose(client, verified_user, {"becoming": {"in_app": False, "email": False}})
    me(db)["last_active_at"] = at(MONDAY, "09:00")  # Saving settings counted as a visit.
    run(db, MONDAY)
    assert messages(db) == [] and db.email_outbox.docs == []
    settings = client.get("/api/settings", headers=h(verified_user)).json()
    assert settings["notifications"]["becoming"] == {"in_app": False, "email": False, "push": True, "when": None}


def test_circle_misses_you(db, client, verified_user):
    user = setup_member(db, onboarded_days_ago=60)
    circle = {"_id": ObjectId(), "name": "Lagos Data Circle", "member_count": 12}
    db.circles.docs.append(circle)
    db.circle_members.docs.append({"_id": ObjectId(), "circle_id": circle["_id"], "user_id": user["_id"], "status": "active", "joined_at": at(MONDAY, "10:00") - timedelta(days=40)})
    db.journeys.docs.append({"_id": ObjectId(), "owner_id": user["_id"], "title": "Old", "status": "completed", "created_at": at(MONDAY, "10:00") - timedelta(days=40)})
    other = ObjectId()
    for n in range(4):
        db.posts.docs.append({"_id": ObjectId(), "circle_id": circle["_id"], "author_id": other, "created_at": at(MONDAY, "10:00") - timedelta(days=n + 1)})
    run(db, MONDAY)
    [sent] = mine(db, "becoming")
    assert sent["extra"]["title"] == "Lagos Data Circle misses you" and sent["extra"]["label"] == "Circle"
    assert sent["extra"]["body"].startswith("4 new check-ins")


def test_engagement_states(db, client, verified_user):
    user = setup_member(db, onboarded_days_ago=None)
    now = at(MONDAY, "10:00")
    state = lambda: asyncio.run(engagement.state(db, me(db), now))  # noqa: E731
    assert state() == "onboarding_incomplete"
    user["onboarded_at"] = now - timedelta(days=30)
    assert state() == "active"
    user["last_active_at"] = now - timedelta(days=8)
    assert state() == "needs_engagement"
    user["last_active_at"] = now - timedelta(days=20)
    assert state() == "inactive"
    user["last_active_at"] = now
    user["welcome_back"] = {"days": 20, "at": now - timedelta(days=1)}
    assert state() == "returning"
    user["welcome_back"] = None
    user["created_at"] = now - timedelta(days=2)
    assert state() == "new"


