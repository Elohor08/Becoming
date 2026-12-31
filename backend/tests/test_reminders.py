"""Step 18: reminders, notification choices, quiet hours, pause, bundling and
unsubscribe. The job runs at chosen times by passing `now`."""

import asyncio

import pytest
from datetime import datetime, timezone

from bson import ObjectId

from app.config import settings
from app.services import reminders
from app.services.outbox import unsubscribe_token
from tests.test_journeys import h, make_journey, other_member

# Lagos is UTC+1 all year. 4 January 2027 is a Monday.
MONDAY = "2027-01-04"


@pytest.fixture(autouse=True)
def no_messages_from_becoming(monkeypatch):
    """Step 19's messages have their own tests (test_engagement.py)."""

    async def nothing(m):
        return None

    monkeypatch.setattr(reminders, "_becoming", nothing)


def at(day: str, clock: str) -> datetime:
    """A Lagos wall-clock time as UTC."""
    hours, minutes = (int(x) for x in clock.split(":"))
    y, m, d = (int(x) for x in day.split("-"))
    return datetime(y, m, d, hours - 1, minutes, tzinfo=timezone.utc) if hours >= 1 else datetime(y, m, d - 1, 23, minutes, tzinfo=timezone.utc)


def run(db, day, clock):
    return asyncio.run(reminders.run(db, at(day, clock)))


def mine(db, kind=None):
    return [n for n in db.notifications.docs if kind is None or n["kind"] == kind]


def choose(client, auth, notifications=None, general=None):
    current = client.get("/api/settings", headers=h(auth)).json()
    body = {
        "privacy": current["privacy"],
        "notifications": {k: {**v, **(notifications or {}).get(k, {})} for k, v in current["notifications"].items()},
        "general": {**current["general"], **(general or {})},
    }
    response = client.put("/api/settings", json=body, headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def habit(client, db, auth, title):
    made = client.post("/api/habits", json={"title": title}, headers=h(auth)).json()
    raw = next(d for d in db.habits.docs if str(d["_id"]) == made["id"])
    raw["start_date"] = "2026-01-01"
    return raw


def tick(db, raw, day):
    db.habit_logs.docs.append({"_id": ObjectId(), "habit_id": raw["_id"], "owner_id": raw["owner_id"], "date": day})


def test_the_job_needs_its_secret(client, monkeypatch):
    monkeypatch.setattr(settings, "JOBS_SECRET", None)
    assert client.post("/api/jobs/tick").status_code == 503
    monkeypatch.setattr(settings, "JOBS_SECRET", "s3cret-for-tests")
    assert client.post("/api/jobs/tick", headers={"X-Jobs-Secret": "wrong"}).status_code == 403
    response = client.post("/api/jobs/tick", headers={"X-Jobs-Secret": "s3cret-for-tests"})
    assert response.status_code == 200 and set(response.json()) == {"members", "campaign_messages", "reminders", "emails", "states"}


def test_habit_reminders_morning_and_evening_once_each(client, db, verified_user):
    read = habit(client, db, verified_user, "Read 20 pages")
    habit(client, db, verified_user, "Pray and reflect")
    run(db, MONDAY, "07:10")
    assert mine(db, "habit_reminder") == []  # Not 7:30 yet.
    run(db, MONDAY, "07:45")
    run(db, MONDAY, "08:00")  # A second run sends nothing new.
    [morning] = mine(db, "habit_reminder")
    assert morning["extra"]["titles"] == ["Read 20 pages", "Pray and reflect"] and morning["link"] == "/home"

    tick(db, read, MONDAY)
    run(db, MONDAY, "20:05")
    evening = mine(db, "habit_reminder")[-1]
    assert evening["extra"] == {"titles": ["Pray and reflect"], "count": 1, "slot": "pm"}
    assert db.email_outbox.docs == []  # Habit emails are off by default.

    listed = client.get("/api/notifications", headers=h(verified_user)).json()
    assert listed[0]["kind"] == "habit_reminder" and listed[0]["link"] == "/home" and listed[0]["extra"]["count"] == 1


def test_choices_morning_only_off_and_pause(client, db, verified_user):
    habit(client, db, verified_user, "Read 20 pages")
    choose(client, verified_user, {"reminders": {"when": "morning"}})
    run(db, MONDAY, "20:05")
    assert mine(db, "habit_reminder") == []
    choose(client, verified_user, general={"paused_until": "always"})
    run(db, MONDAY, "07:45")
    assert mine(db, "habit_reminder") == []
    choose(client, verified_user, {"reminders": {"in_app": False, "email": False}}, {"paused_until": None})
    run(db, "2027-01-05", "07:45")
    assert mine(db, "habit_reminder") == []


def test_deadlines_three_days_and_one_day_before_with_email(client, db, verified_user):
    journey = make_journey(client, verified_user)
    goal = next(d for d in db.goals.docs if d["journey_id"] == ObjectId(journey["id"]))
    goal["deadline"] = "2027-01-07"
    run(db, MONDAY, "09:05")
    [note] = mine(db, "deadline")
    assert note["extra"] == {"title": goal["title"], "days": 3, "type": "goal"} and note["link"] == f"/goals/{goal['_id']}"
    # Deadline emails are on by default, and 9 AM isn't in quiet hours: sent straight away.
    [email] = db.email_outbox.docs
    assert "due in 3 days" in email["subject"] and email["sent_at"] is not None and not email.get("dropped")
    run(db, "2027-01-06", "09:10")
    assert [n["extra"]["days"] for n in mine(db, "deadline")] == [3, 1]


def test_quiet_hours_hold_email_until_they_end(client, db, verified_user):
    journey = make_journey(client, verified_user)
    next(d for d in db.goals.docs if d["journey_id"] == ObjectId(journey["id"]))["deadline"] = "2027-01-05"
    choose(client, verified_user, general={"quiet_start": "08:00", "quiet_end": "10:00"})
    run(db, MONDAY, "09:05")
    [email] = db.email_outbox.docs
    assert email["sent_at"] is None and email["send_after"] == at(MONDAY, "10:00")
    run(db, MONDAY, "10:05")
    assert db.email_outbox.docs[0]["sent_at"] is not None


def test_own_reminder_time_goes_off_in_quiet_hours(client, db, verified_user):
    """Step 49: a reminder the member timed themselves, even at 11:30 PM,
    isn't held by quiet hours (10 PM to 7 AM by default). Other emails still wait."""
    late = habit(client, db, verified_user, "Night prayer")
    response = client.put(f"/api/habits/{late['_id']}", json={"title": "Night prayer", "reminder": "23:30"}, headers=h(verified_user))
    assert response.status_code == 200, response.text
    assert client.get("/api/settings", headers=h(verified_user)).json()["general"]["quiet_on"] is True
    choose(client, verified_user, {"reminders": {"email": True}})
    # An ordinary email already waiting in the same run.
    db.email_outbox.docs.append(
        {"_id": ObjectId(), "user_id": late["owner_id"], "key": "deadlines", "subject": "Due soon", "line": "Due soon.", "link": "/home",
         "button": None, "send_after": at(MONDAY, "23:00"), "created_at": at(MONDAY, "23:00"), "sent_at": None}
    )
    run(db, MONDAY, "23:35")
    [own] = [n for n in mine(db, "habit_reminder") if n["extra"].get("slot") == "own"]
    assert own["extra"]["titles"] == ["Night prayer"]
    sent = {e["key"]: e for e in db.email_outbox.docs}
    assert sent["reminders"]["sent_at"] is not None and sent["reminders"]["anytime"] is True
    assert sent["deadlines"]["sent_at"] is None and sent["deadlines"]["send_after"] == at("2027-01-05", "07:00")


def test_daily_summary_waits_until_six(client, db, verified_user):
    journey = make_journey(client, verified_user)
    next(d for d in db.goals.docs if d["journey_id"] == ObjectId(journey["id"]))["deadline"] = "2027-01-05"
    choose(client, verified_user, general={"bundle": True})
    run(db, MONDAY, "09:05")
    assert db.email_outbox.docs[0]["send_after"] == at(MONDAY, "18:00") and db.email_outbox.docs[0]["sent_at"] is None


def test_weekly_and_monthly(client, db, verified_user):
    make_journey(client, verified_user)
    run(db, "2027-01-03", "18:10")  # Sunday
    [weekly] = mine(db, "weekly_reflection")
    assert weekly["link"] == "/habits"  # Becoming AI is off, so no AI review link.
    run(db, "2027-02-01", "09:05")
    [monthly] = mine(db, "monthly_review")
    assert monthly["extra"]["month"] == "January" and monthly["link"] == "/timeline"
    assert monthly["extra"]["title"] == "Your January review is ready"


def test_unsubscribe_link_turns_off_email(client, db, verified_user):
    user = db.users.docs[0]
    uid = str(user["_id"])
    assert client.post("/api/unsubscribe", json={"u": uid, "t": "nope"}).status_code == 404
    assert client.post("/api/unsubscribe", json={"u": uid, "t": unsubscribe_token(uid)}).json() == {"email_off": True}
    assert client.get("/api/settings", headers=h(verified_user)).json()["general"]["email_off"] is True
    journey = make_journey(client, verified_user)
    next(d for d in db.goals.docs if d["journey_id"] == ObjectId(journey["id"]))["deadline"] = "2027-01-05"
    run(db, MONDAY, "09:05")
    assert mine(db, "deadline") and db.email_outbox.docs == []  # In-app still, no email.
    assert client.post("/api/unsubscribe", json={"u": uid, "t": unsubscribe_token(uid), "email_off": False}).json() == {"email_off": False}


def test_next_stop_and_follower_email(client, db, verified_user, outbox):
    journey = make_journey(client, verified_user)
    detail = client.get(f"/api/journeys/{journey['id']}", headers=h(verified_user)).json()
    first = detail["stops"][0]
    client.put(f"/api/milestones/{first['id']}/status", json={"completed": True}, headers=h(verified_user))
    [note] = mine(db, "next_stop")
    assert note["snippet"] == "Build 3 small apps" and note["link"] == f"/journeys/{journey['id']}"

    choose(client, verified_user, {"followers": {"email": True}})
    other = other_member(client, outbox)
    username = db.users.docs[0]["username"]
    assert client.post(f"/api/people/{username}/follow", headers=h(other)).status_code == 200
    [email] = [e for e in db.email_outbox.docs if e["key"] == "followers"]
    assert email["subject"] == "Tunde Bello followed you"
