"""Step 20: 30 Days of Becoming."""

import asyncio
from datetime import datetime, timedelta, timezone

from bson import ObjectId

from app.services import programme, reminders
from tests.test_journeys import h, make_journey, today
from tests.test_reminders import at


def me(db):
    return next(u for u in db.users.docs if u.get("email_verified"))


def get(client, auth):
    response = client.get("/api/programme", headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def start(client, auth, pace="steady"):
    response = client.post("/api/programme/start", json={"pace": pace}, headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def move_start(db, days_ago: int):
    """Pretends the programme started `days_ago` days before today."""
    doc = db.programmes.docs[-1]
    doc["start_date"] = (today() - timedelta(days=days_ago)).isoformat()
    doc["started_at"] = datetime.now(timezone.utc) - timedelta(days=days_ago)


def week(data, n):
    return {s["key"]: s["done"] for s in data["weeks"][n - 1]["steps"]}


def test_invitation_once_then_a_card_on_today(client, db, verified_user):
    assert get(client, verified_user)["invite"] is False  # Not onboarded yet.
    me(db)["onboarded_at"] = datetime.now(timezone.utc) - timedelta(days=1)
    data = get(client, verified_user)
    assert data["invite"] and data["card"] and data["programme"] is None
    client.post("/api/programme/later", headers=h(verified_user))
    data = get(client, verified_user)
    assert not data["invite"] and data["card"]
    client.post("/api/programme/hide", headers=h(verified_user))
    assert get(client, verified_user)["card"] is False


def test_steps_tick_themselves_from_real_activity(client, db, verified_user):
    make_journey(client, verified_user, title="Become a Data Analyst")  # Before starting: still counts.
    data = start(client, verified_user)
    assert data["day"] == 1 and data["this_week"] == 1 and data["weeks_open"] == 1
    assert week(data, 2)["journey"] and week(data, 2)["goals"] and not week(data, 2)["habits"]
    assert data["today"]["key"] == "profile" and data["today"]["link"] == "/profile/edit"

    response = client.put("/api/profile/me", json={"name": me(db)["name"], "username": "adaeze_data", "bio": "Learning data in Lagos."}, headers=h(verified_user))
    assert response.status_code == 200, response.text
    data = get(client, verified_user)["programme"]
    assert week(data, 1)["profile"] and data["today"]["key"] == "become"

    # Week 2 opens on day 8; today's step names the journey.
    move_start(db, 7)
    for key in ("become", "priorities", "vision"):
        db.programmes.docs[-1]["ticked"].append(key)  # Stand-ins; checked properly below.
    data = get(client, verified_user)["programme"]
    assert data["day"] == 8 and data["weeks_open"] == 2
    assert data["today"]["key"] == "habits"
    assert data["today"]["title"] == "Choose one habit that moves \u201cBecome a Data Analyst\u201d forward"
    assert data["today"]["link"] == "/habits?new=1" and data["today"]["ai"] is False


def test_week_three_counts_only_since_starting(client, db, verified_user):
    data = start(client, verified_user)
    move_start(db, 6)
    owner = me(db)["_id"]
    habit_id = ObjectId()
    old = (today() - timedelta(days=10)).isoformat()
    db.habit_logs.docs.append({"_id": ObjectId(), "habit_id": habit_id, "owner_id": owner, "date": old})
    for n in range(4):
        db.habit_logs.docs.append({"_id": ObjectId(), "habit_id": habit_id, "owner_id": owner, "date": (today() - timedelta(days=n)).isoformat()})
    data = get(client, verified_user)["programme"]
    assert not week(data, 3)["track"]  # 4 days since starting; the older one doesn't count.
    db.habit_logs.docs.append({"_id": ObjectId(), "habit_id": habit_id, "owner_id": owner, "date": (today() - timedelta(days=5)).isoformat()})
    data = get(client, verified_user)["programme"]
    assert week(data, 3)["track"]


def test_paces_pause_and_resume(client, db, verified_user):
    start(client, verified_user)
    move_start(db, 14)
    assert get(client, verified_user)["programme"]["weeks_open"] == 3
    data = client.put("/api/programme/settings", json={"pace": "own"}, headers=h(verified_user)).json()
    assert data["weeks_open"] == 1 and data["pace"] == "own"
    data = client.put("/api/programme/settings", json={"pace": "gentle"}, headers=h(verified_user)).json()
    assert data["pace"] == "gentle" and data["weeks_open"] <= 2  # 14 calendar days is about 10 weekdays.

    data = client.put("/api/programme/settings", json={"pace": "steady", "paused": True, "reminder": False}, headers=h(verified_user)).json()
    assert data["status"] == "paused" and data["reminder"] is False
    doc = db.programmes.docs[-1]
    doc["paused_on"] = (today() - timedelta(days=5)).isoformat()  # Paused five days ago.
    data = client.put("/api/programme/settings", json={"paused": False}, headers=h(verified_user)).json()
    assert data["status"] == "active" and data["day"] == 10  # 9 days before the pause, plus today.
    assert client.post("/api/programme/start", json={}, headers=h(verified_user)).status_code == 409


def test_week_four_ticked_by_the_member_then_finished(client, db, verified_user):
    start(client, verified_user)
    assert client.post("/api/programme/steps/look_back", json={}, headers=h(verified_user)).status_code == 409
    assert client.post("/api/programme/steps/journey", json={}, headers=h(verified_user)).status_code == 404
    move_start(db, 22)
    doc = db.programmes.docs[-1]
    doc["ticked"] = [k for w in programme.WEEKS[:3] for k in (s["key"] for s in w["steps"])]  # Weeks 1–3 done.
    for key in ("look_back", "celebrate"):
        assert client.post(f"/api/programme/steps/{key}", json={}, headers=h(verified_user)).status_code == 200
    assert client.post("/api/programme/steps/blocker", json={"note": "  "}, headers=h(verified_user)).status_code == 422
    data = client.post("/api/programme/steps/blocker", json={"note": "Weekends. I kept skipping Saturdays."}, headers=h(verified_user)).json()
    assert data["blocker"] == "Weekends. I kept skipping Saturdays." and data["today"]["key"] == "next"
    data = client.post("/api/programme/steps/next", json={}, headers=h(verified_user)).json()
    assert data["status"] == "done" and data["name"]
    assert set(data["summary"]) == {"showed_up", "of_days", "journeys", "checkins", "milestones"}
    assert db.programmes.docs[-1]["finished_at"] is not None

    # A new round: week 4 starts again.
    data = start(client, verified_user)
    assert data["round"] == 2 and data["status"] == "active" and not week(data, 4)["blocker"]


def test_cohort_needs_five_people_and_shows_no_names(client, db, verified_user):
    start(client, verified_user)
    assert get(client, verified_user)["programme"]["cohort"] is None
    for _ in range(4):
        db.programmes.docs.append({"_id": ObjectId(), "owner_id": ObjectId(), "round": 1, "start_date": today().isoformat(), "pace": "steady"})
    cohort = get(client, verified_user)["programme"]["cohort"]
    assert cohort["started"] == 5 and cohort["same_week"] == 5 and set(cohort) == {"month", "started", "same_week"}


def test_morning_reminder_in_the_app(client, db, verified_user):
    start(client, verified_user)
    me(db)["timezone"] = "Africa/Lagos"
    day = today().isoformat()
    asyncio.run(reminders.run(db, at(day, "07:45")))
    asyncio.run(reminders.run(db, at(day, "08:30")))
    sent = [n for n in db.notifications.docs if n["kind"] == "thirty_days"]
    assert len(sent) == 1 and sent[0]["link"] == "/thirty-days" and sent[0]["extra"]["title"] == "Add a photo or a short bio"
    assert not [e for e in db.email_outbox.docs if "Add a photo" in e.get("line", "")]

    client.put("/api/programme/settings", json={"reminder": False}, headers=h(verified_user))
    tomorrow = (today() + timedelta(days=1)).isoformat()
    asyncio.run(reminders.run(db, at(tomorrow, "07:45")))
    assert len([n for n in db.notifications.docs if n["kind"] == "thirty_days"]) == 1


def test_deleting_the_account_removes_it(client, db, verified_user):
    start(client, verified_user)
    from app.routers.settings import OWNED

    assert ("programmes", "owner_id") in OWNED


def test_finishing_week_four_finishes_even_with_gaps(client, db, verified_user):
    start(client, verified_user)
    move_start(db, 25)
    for key in ("look_back", "celebrate", "next"):
        client.post(f"/api/programme/steps/{key}", json={}, headers=h(verified_user))
    data = client.post("/api/programme/steps/blocker", json={"note": "Late nights."}, headers=h(verified_user)).json()
    assert not week(data, 1)["profile"]  # Never done…
    assert data["status"] == "done"  # …but the member said they're finished.
