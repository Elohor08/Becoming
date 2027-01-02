"""Habit grid and history, weekly goals, month notes."""

from datetime import datetime, timedelta, timezone

from bson import ObjectId

from app.services.days import iso, today_in
from tests.conftest import bearer, register

TZ = "Africa/Lagos"


def h(auth):
    return {**auth, "X-Timezone": TZ}


def today():
    return today_in(TZ)


def add_habit(client, auth, **fields):
    response = client.post("/api/habits", json={"title": "Study React", **fields}, headers=h(auth))
    assert response.status_code == 201, response.text
    return response.json()


def tick_directly(db, habit, days_ago):
    """Ticks older than a week can't be made through the API, so tests write them."""
    db.habit_logs.docs.append(
        {"_id": ObjectId(), "habit_id": ObjectId(habit["id"]), "date": iso(today() - timedelta(days=days_ago)), "created_at": datetime.now(timezone.utc)}
    )


def other_member(client, outbox):
    data = register(client, username="tunde", email="tunde@example.com", name="Tunde Bello")
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    return h(bearer(data["access_token"]))


def test_grid_marks_done_missed_open_and_future(client, db, verified_user):
    start = today() - timedelta(days=3)
    habit = add_habit(client, verified_user, start_date=iso(start))
    tick_directly(db, habit, 2)
    response = client.get(
        "/api/habits/grid",
        params={"start": iso(start), "end": iso(today() + timedelta(days=2))},
        headers=h(verified_user),
    )
    assert response.status_code == 200
    data = response.json()
    row = data["habits"][0]
    assert row["cells"] == ["missed", "done", "missed", "open", "future", "future"]
    assert (row["done"], row["missed"], row["left"]) == (1, 2, 3)
    assert data["totals"] == {"done": 1, "missed": 2, "left": 3}
    assert data["days"][1]["done"] == 1 and data["days"][1]["scheduled"] == 1


def test_days_not_scheduled_never_count_as_missed(client, verified_user):
    start = today() - timedelta(days=6)
    habit = add_habit(client, verified_user, frequency="days", days=[start.weekday()], start_date=iso(start))
    data = client.get("/api/habits/grid", params={"start": iso(start), "end": iso(today())}, headers=h(verified_user)).json()
    cells = data["habits"][0]["cells"]
    assert cells[0] == "missed" and cells[1:] == ["off"] * 6
    assert data["habits"][0]["missed"] == 1
    assert habit["days"] == [start.weekday()]


def test_weekly_habit_days_are_free_not_missed(client, verified_user):
    start = today() - timedelta(days=today().weekday() + 7)  # Monday last week.
    add_habit(client, verified_user, frequency="weekly", times_per_week=3, start_date=iso(start))
    data = client.get("/api/habits/grid", params={"start": iso(start), "end": iso(start + timedelta(days=6))}, headers=h(verified_user)).json()
    row = data["habits"][0]
    assert set(row["cells"]) == {"free"}
    assert row["missed"] == 3  # Last week ended with none of the three done.


def test_grid_range_is_limited(client, verified_user):
    response = client.get("/api/habits/grid", params={"start": "2026-01-01", "end": "2026-03-31"}, headers=h(verified_user))
    assert response.status_code == 422


def test_stats_streaks_and_rate(client, db, verified_user):
    habit = add_habit(client, verified_user, start_date=iso(today() - timedelta(days=20)))
    # A 5-day run long ago, then the last 3 days.
    for days_ago in (19, 18, 17, 16, 15, 3, 2, 1):
        tick_directly(db, habit, days_ago)
    stats = client.get(f"/api/habits/{habit['id']}/stats", headers=h(verified_user)).json()
    assert stats["streak"]["unit"] == "days"
    assert stats["streak"]["current"] == 3  # Today isn't over, so it doesn't break the run.
    assert stats["streak"]["current_since"] == iso(today() - timedelta(days=3))
    assert stats["streak"]["longest"] == 5
    assert stats["completion_rate"] == round(100 * 8 / 20)
    assert stats["this_week"]["today_open"] is True
    assert len(stats["weeks"]) == 12
    assert stats["calendar"][0]["date"].endswith("-01")


def test_stats_for_another_month(client, verified_user):
    habit = add_habit(client, verified_user)
    stats = client.get(f"/api/habits/{habit['id']}/stats", params={"month": "2026-02"}, headers=h(verified_user)).json()
    assert len(stats["calendar"]) == 28
    assert client.get(f"/api/habits/{habit['id']}/stats", params={"month": "Feb"}, headers=h(verified_user)).status_code == 422


def test_habit_pages_are_private(client, outbox, verified_user):
    habit = add_habit(client, verified_user)
    other = other_member(client, outbox)
    assert client.get(f"/api/habits/{habit['id']}/stats", headers=other).status_code == 404
    grid = client.get("/api/habits/grid", params={"start": iso(today()), "end": iso(today())}, headers=other).json()
    assert grid["habits"] == []


def test_weekly_goals(client, outbox, verified_user):
    day = today()
    monday = iso(day - timedelta(days=day.weekday()))
    made = client.post("/api/weekly-goals", json={"week_start": iso(day), "title": "Call family"}, headers=h(verified_user))
    assert made.status_code == 201
    goal = made.json()
    assert goal["week_start"] == monday  # Any day in the week becomes its Monday.
    done = client.patch(f"/api/weekly-goals/{goal['id']}", json={"done": True}, headers=h(verified_user)).json()
    assert done["done"] is True
    listed = client.get("/api/weekly-goals", params={"start": monday, "end": iso(day)}, headers=h(verified_user)).json()
    assert [g["title"] for g in listed] == ["Call family"]

    other = other_member(client, outbox)
    assert client.patch(f"/api/weekly-goals/{goal['id']}", json={"done": False}, headers=other).status_code == 404
    assert client.get("/api/weekly-goals", params={"start": monday, "end": iso(day)}, headers=other).json() == []
    assert client.delete(f"/api/weekly-goals/{goal['id']}", headers=h(verified_user)).status_code == 204


def test_month_note_is_private(client, outbox, verified_user):
    saved = client.put("/api/month-notes/2026-12", json={"theme": " Ship it ", "note": "Proud of the navbar."}, headers=h(verified_user))
    assert saved.json()["theme"] == "Ship it" and saved.json()["note"] == "Proud of the navbar."
    assert client.get("/api/month-notes/2026-12", headers=h(verified_user)).json()["note"] == "Proud of the navbar."
    other = other_member(client, outbox)
    assert client.get("/api/month-notes/2026-12", headers=other).json()["note"] is None
    assert client.get("/api/month-notes/December", headers=h(verified_user)).status_code == 422


def test_paused_habit_leaves_today_and_is_not_missed(client, verified_user):
    start = today() - timedelta(days=2)
    habit = add_habit(client, verified_user, start_date=iso(start))
    paused = client.patch(f"/api/habits/{habit['id']}/pause", json={"paused": True}, headers=h(verified_user)).json()
    assert paused["paused"] is True
    steps = client.get("/api/today", headers=h(verified_user)).json()["steps"]
    assert all(step["kind"] != "habit" for step in steps)
    grid = client.get("/api/habits/grid", params={"start": iso(start), "end": iso(today())}, headers=h(verified_user)).json()
    assert grid["habits"][0]["missed"] == 0


def test_delete_habit_permanently(client, db, verified_user):
    habit = add_habit(client, verified_user)
    client.post(f"/api/habits/{habit['id']}/log", json={}, headers=h(verified_user))
    assert client.delete(f"/api/habits/{habit['id']}", params={"permanent": "true"}, headers=h(verified_user)).status_code == 204
    assert db.habits.docs == [] and db.habit_logs.docs == []


def test_month_end_notes_can_go_to_journal(client, verified_user):
    body = {"review": "December taught me to ask for help.", "save_to_journal": True}
    saved = client.put("/api/month-notes/2026-12", json=body, headers=h(verified_user)).json()
    assert saved["review"] == "December taught me to ask for help." and saved["journal_entry_id"]
    entries = client.get("/api/journal", headers=h(verified_user)).json()
    assert [e["title"] for e in entries] == ["December 2026: month-end notes"]
    # Saving again updates the same entry instead of adding another.
    client.put("/api/month-notes/2026-12", json={"review": "Asking for help works.", "save_to_journal": True}, headers=h(verified_user))
    entries = client.get("/api/journal", headers=h(verified_user)).json()
    assert len(entries) == 1 and entries[0]["excerpt"] == "Asking for help works."


def test_custom_every_few_days_habit(client, db, verified_user):
    """Step 41: every N days, counted from the start day; days between are off."""
    start = today() - timedelta(days=6)
    habit = add_habit(client, verified_user, frequency="interval", every_days=3, start_date=iso(start))
    assert habit["every_days"] == 3 and habit["days"] == [] and habit["times_per_week"] is None
    tick_directly(db, habit, 3)  # Day 4 of the run: the second due day.
    data = client.get("/api/habits/grid", params={"start": iso(start), "end": iso(today())}, headers=h(verified_user)).json()
    row = data["habits"][0]
    assert row["cells"] == ["missed", "off", "off", "done", "off", "off", "open"]
    assert (row["done"], row["missed"]) == (1, 1)
    # Due today, so it's on Today.
    steps = client.get("/api/today", headers=h(verified_user)).json()
    assert any(s.get("id") == habit["id"] for s in str_steps(steps))
    stats = client.get(f"/api/habits/{habit['id']}/stats", headers=h(verified_user)).json()
    assert stats["every_days"] == 3 and stats["this_week"]["today_open"] is True

    # It needs a gap, and the gap goes when the habit changes to daily.
    bad = client.post("/api/habits", json={"title": "Water plants", "frequency": "interval"}, headers=h(verified_user))
    assert bad.status_code == 422
    assert client.post("/api/habits", json={"title": "Water plants", "frequency": "interval", "every_days": 1}, headers=h(verified_user)).status_code == 422
    changed = client.put(f"/api/habits/{habit['id']}", json={"title": "Study React", "frequency": "daily", "every_days": 3}, headers=h(verified_user)).json()
    assert changed["frequency"] == "daily" and changed["every_days"] is None


def test_custom_habit_off_day_is_not_on_today(client, verified_user):
    resting = add_habit(client, verified_user, frequency="interval", every_days=2, start_date=iso(today() - timedelta(days=1)))
    daily = add_habit(client, verified_user, title="Read 10 pages")
    data = client.get("/api/today", headers=h(verified_user)).json()
    ids = {s["id"] for s in str_steps({k: v for k, v in data.items() if k != "yesterday"})}
    assert daily["id"] in ids and resting["id"] not in ids
    # It was due yesterday and wasn't ticked, so it can be ticked late.
    assert [x["id"] for x in data["yesterday"]["habits"]] == [resting["id"]]


def str_steps(data):
    """Every step on Today, wherever the page groups them."""
    found = []

    def walk(node):
        if isinstance(node, dict):
            if node.get("kind") in ("habit", "task") and "id" in node:
                found.append(node)
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(data)
    return found


def test_habits_can_be_put_in_any_order(client, outbox, verified_user):
    first = add_habit(client, verified_user, title="Pray")
    second = add_habit(client, verified_user, title="Read")
    third = add_habit(client, verified_user, title="Run")
    stranger = add_habit(client, other_member(client, outbox), title="Not mine")

    response = client.put("/api/habits/order", json={"ids": [third["id"], stranger["id"], first["id"]]}, headers=h(verified_user))
    assert response.status_code == 200 and response.json()["saved"] == 2

    # Run and Pray swap places; Read, not in the list, stays where it was.
    titles = [x["title"] for x in client.get("/api/habits", headers=h(verified_user)).json()]
    assert titles == ["Run", "Read", "Pray"]
    client.put("/api/habits/order", json={"ids": [first["id"], third["id"], second["id"]]}, headers=h(verified_user))
    client.put("/api/habits/order", json={"ids": [third["id"], first["id"], second["id"]]}, headers=h(verified_user))
    titles = [x["title"] for x in client.get("/api/habits", headers=h(verified_user)).json()]
    assert titles == ["Run", "Pray", "Read"]
    start = iso(today())
    grid = client.get(f"/api/habits/grid?start={start}&end={start}", headers=h(verified_user)).json()
    assert [x["title"] for x in grid["habits"]] == ["Run", "Pray", "Read"]
    steps = client.get("/api/today", headers=h(verified_user)).json()["steps"]
    assert [s["title"] for s in steps if s["kind"] == "habit"] == ["Run", "Pray", "Read"]
    assert second["id"]


def test_missed_yesterday_can_still_be_ticked_from_today(client, verified_user):
    yesterday = iso(today() - timedelta(days=1))
    daily = add_habit(client, verified_user, title="Pray", start_date=yesterday)
    add_habit(client, verified_user, title="Gym", frequency="weekly", times_per_week=3, start_date=yesterday)
    add_habit(client, verified_user, title="New today")

    late = client.get("/api/today", headers=h(verified_user)).json()["yesterday"]
    assert late["date"] == yesterday
    assert [x["title"] for x in late["habits"]] == ["Pray"]

    response = client.post(f"/api/habits/{daily['id']}/log", json={"date": yesterday}, headers=h(verified_user))
    assert response.status_code == 200
    assert client.get("/api/today", headers=h(verified_user)).json()["yesterday"]["habits"] == []
    # Tomorrow stays locked.
    tomorrow = iso(today() + timedelta(days=1))
    assert client.post(f"/api/habits/{daily['id']}/log", json={"date": tomorrow}, headers=h(verified_user)).status_code == 422


def today_titles(client, auth):
    return [s["title"] for s in client.get("/api/today", headers=h(auth)).json()["steps"] if s["kind"] == "habit"]


def test_once_a_month_any_day_hides_once_done(client, verified_user):
    habit = add_habit(client, verified_user, title="Deep clean", frequency="monthly")
    assert habit["monthly_mode"] == "any" and habit["times_per_month"] == 1 and habit["month_day"] is None
    assert today_titles(client, verified_user) == ["Deep clean"]
    steps = client.get("/api/today", headers=h(verified_user)).json()["steps"]
    assert steps[0]["subtitle"].startswith("0 of 1 this month")

    client.post(f"/api/habits/{habit['id']}/log", json={}, headers=h(verified_user))
    assert today_titles(client, verified_user) == ["Deep clean"]  # Still shows today, ticked.
    stats = client.get(f"/api/habits/{habit['id']}/stats", headers=h(verified_user)).json()
    assert stats["streak"]["unit"] == "months" and stats["streak"]["current"] == 1
    assert stats["this_week"]["period"] == "month"
    # A day without a tick isn't missed on its own.
    start = iso(today().replace(day=1))
    grid = client.get(f"/api/habits/grid?start={start}&end={iso(today())}", headers=h(verified_user)).json()
    assert "missed" not in grid["habits"][0]["cells"]


def test_two_times_a_month(client, db, verified_user):
    habit = add_habit(client, verified_user, title="Call grandma", frequency="monthly", times_per_month=2)
    client.post(f"/api/habits/{habit['id']}/log", json={}, headers=h(verified_user))
    steps = client.get("/api/today", headers=h(verified_user)).json()["steps"]
    assert steps[0]["subtitle"].startswith("1 of 2 this month")
    assert client.post("/api/habits", json={"title": "Too many", "frequency": "monthly", "times_per_month": 4}, headers=h(verified_user)).status_code == 422


def test_monthly_on_a_set_date(client, verified_user):
    on_today = add_habit(client, verified_user, title="Pay tithe", frequency="monthly", monthly_mode="date", month_day=today().day)
    other_day = 1 if today().day != 1 else 2
    add_habit(client, verified_user, title="Budget review", frequency="monthly", monthly_mode="date", month_day=other_day)
    assert today_titles(client, verified_user) == ["Pay tithe"]
    assert on_today["times_per_month"] is None
    assert client.post("/api/habits", json={"title": "No date", "frequency": "monthly", "monthly_mode": "date"}, headers=h(verified_user)).status_code == 422


def test_set_date_falls_on_last_day_of_short_months():
    from datetime import date

    from app.routers.habits import scheduled_on

    habit = {"frequency": "monthly", "monthly_mode": "date", "month_day": 31, "start_date": "2027-01-01"}
    assert scheduled_on(habit, date(2027, 2, 28)) and not scheduled_on(habit, date(2027, 2, 27))
    assert scheduled_on(habit, date(2027, 3, 31)) and not scheduled_on(habit, date(2027, 3, 30))


def test_habit_can_end(client, verified_user):
    start = today() - timedelta(days=3)
    habit = add_habit(client, verified_user, title="21 day push", start_date=iso(start), end_date=iso(today() - timedelta(days=1)))
    assert habit["end_date"] == iso(today() - timedelta(days=1))
    assert today_titles(client, verified_user) == []
    grid = client.get(f"/api/habits/grid?start={iso(start)}&end={iso(today())}", headers=h(verified_user)).json()
    assert grid["habits"][0]["cells"][-1] == "off"  # Today is after the end.
    bad = client.post("/api/habits", json={"title": "Backwards", "start_date": iso(today()), "end_date": iso(start)}, headers=h(verified_user))
    assert bad.status_code == 422
    # Editing the end date away brings it back.
    client.put(f"/api/habits/{habit['id']}", json={"title": "21 day push", "start_date": iso(start), "end_date": None}, headers=h(verified_user))
    assert today_titles(client, verified_user) == ["21 day push"]


def test_ticking_before_the_start_moves_the_start_back(client, verified_user):
    habit = add_habit(client, verified_user, title="Pray")
    yesterday = iso(today() - timedelta(days=1))
    assert client.post(f"/api/habits/{habit['id']}/log", json={"date": yesterday}, headers=h(verified_user)).status_code == 200
    moved = client.get(f"/api/habits/{habit['id']}/stats", headers=h(verified_user)).json()
    assert moved["start_date"] == yesterday
