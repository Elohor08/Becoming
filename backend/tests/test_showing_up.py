"""Step 21: Showing up and badges."""

from datetime import datetime, timedelta, timezone

from bson import ObjectId

from tests.test_journeys import h, make_journey, today


def me(db):
    return next(u for u in db.users.docs if u.get("email_verified"))


def tick_days(db, owner, days):
    habit_id = ObjectId()
    for day in days:
        db.habit_logs.docs.append({"_id": ObjectId(), "habit_id": habit_id, "owner_id": owner, "date": day.isoformat()})


def get(client, auth):
    response = client.get("/api/showing-up", headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def badges(data):
    return {b["key"]: b for b in data["badges"]}


def test_calendar_count_and_months(client, db, verified_user):
    t = today()
    first = t.replace(day=1)
    days = [first + timedelta(days=n) for n in range(t.day) if n % 2 == 0]
    tick_days(db, me(db)["_id"], days)
    data = get(client, verified_user)
    assert data["count"] == len(days) and data["of_days"] == t.day
    assert data["line"].startswith(f"You've shown up on {len(days)} of the {t.day} days this month.")
    states = {c["date"]: c["state"] for c in data["calendar"]}
    assert states[days[0].isoformat()] == "done"
    assert states[t.isoformat()] in ("today", "today_done")
    assert len(data["months"]) == 4 and data["months"][-1]["days"] == len(days) and data["months"][-1]["so_far"]
    assert len(data["badges"]) == 10 and data["prefs"] == {"today_count": True, "celebrate": True, "profile_badges": False}


def test_first_check_earns_quietly_then_new_badges_are_celebrated_once(client, db, verified_user):
    owner = me(db)["_id"]
    tick_days(db, owner, [today() - timedelta(days=40)])
    data = get(client, verified_user)
    assert badges(data)["first_step"]["earned"] and data["earned_count"] == 1
    assert client.get("/api/showing-up/new", headers=h(verified_user)).json() == {"badge": None}  # Earned before: no flood.

    # Ten days in last month: a new badge, celebrated once.
    last_month_end = today().replace(day=1) - timedelta(days=1)
    tick_days(db, owner, [last_month_end - timedelta(days=n) for n in range(10)])
    new = client.get("/api/showing-up/new", headers=h(verified_user)).json()["badge"]
    assert new["key"] == "ten_days" and "10 days in" in new["line"]
    client.post("/api/showing-up/badges/ten_days/seen", headers=h(verified_user))
    assert client.get("/api/showing-up/new", headers=h(verified_user)).json() == {"badge": None}


def test_turning_celebrations_off(client, db, verified_user):
    get(client, verified_user)
    client.put("/api/showing-up/prefs", json={"celebrate": False}, headers=h(verified_user))
    tick_days(db, me(db)["_id"], [today()])
    assert client.get("/api/showing-up/new", headers=h(verified_user)).json() == {"badge": None}
    assert all(b["seen"] for b in db.badges.docs)


def test_journey_badges_and_came_back(client, db, verified_user):
    get(client, verified_user)
    journey = make_journey(client, verified_user)
    stops = [m for m in db.milestones.docs if str(m["journey_id"]) == journey["id"]]
    stops[0]["completed_on"] = today().isoformat()
    me(db)["came_back_at"] = datetime.now(timezone.utc)
    earned = badges(get(client, verified_user))
    assert earned["first_milestone"]["earned"] and earned["came_back"]["earned"]
    assert not earned["halfway"]["earned"]  # 1 of 3 stops.
    stops[1]["completed_on"] = today().isoformat()
    earned = badges(get(client, verified_user))
    assert earned["halfway"]["earned"] and not earned["summit"]["earned"]
    next(j for j in db.journeys.docs if str(j["_id"]) == journey["id"])["status"] = "completed"
    assert badges(get(client, verified_user))["summit"]["earned"]


def test_badges_on_profile_only_when_chosen(client, db, verified_user):
    tick_days(db, me(db)["_id"], [today()])
    get(client, verified_user)
    username = me(db)["username"]
    assert client.get(f"/api/profile/u/{username}", headers=h(verified_user)).json()["badges"] == []
    assert client.put("/api/showing-up/badges/summit", json={"on_profile": True}, headers=h(verified_user)).status_code == 404
    client.put("/api/showing-up/badges/first_step", json={"on_profile": True}, headers=h(verified_user))
    assert client.get(f"/api/profile/u/{username}", headers=h(verified_user)).json()["badges"] == []  # Switch still off.
    client.put("/api/showing-up/prefs", json={"profile_badges": True}, headers=h(verified_user))
    assert client.get(f"/api/profile/u/{username}", headers=h(verified_user)).json()["badges"] == [{"key": "first_step", "name": "First step"}]


def test_today_count_can_be_hidden(client, db, verified_user):
    assert client.get("/api/today", headers=h(verified_user)).json()["week"]["show_count"] is True
    client.put("/api/showing-up/prefs", json={"today_count": False}, headers=h(verified_user))
    assert client.get("/api/today", headers=h(verified_user)).json()["week"]["show_count"] is False
