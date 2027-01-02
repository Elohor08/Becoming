"""Step 25: automations (on/off, days, words, channels, how often, own ones),
engagement state rules and message limits."""

import asyncio
from datetime import timedelta

from bson import ObjectId

from app.services import engagement
from tests.test_admin import admin_emails, codes, open_admin, other_member, user_by_email  # noqa: F401
from tests.test_admin_engagement import campaign, quiet
from tests.test_engagement import me, messages, run, setup_member
from tests.test_journeys import h
from tests.test_reminders import MONDAY, at, mine


def with_journey(db):
    """A finished journey: no "make a journey" or "first step" messages."""
    db.journeys.docs.append({"_id": ObjectId(), "owner_id": me(db)["_id"], "title": "Old", "status": "completed", "created_at": at(MONDAY, "08:00") - timedelta(days=90)})


def welcome_log(db):
    return next(r for r in db.reminder_log.docs if r.get("automation") == "welcome")


def put(client, admin, key, **changes):
    current = client.get(f"/api/admin/automations/{key}", headers=admin).json()
    body = {
        "name": current["name"], "days": current["days"], "title": current["title"], "body": current["body"],
        "button": current["button"], "target": current["target"], "in_app": current["channels"]["in_app"],
        "email": current["channels"]["email"], "every_days": current["every_days"], **changes,
    }
    return client.put(f"/api/admin/automations/{key}", headers=admin, json=body)


def emails(db):
    return [e["subject"] for e in db.email_outbox.docs]


def test_list_shows_the_built_ins_and_pausing_one_stops_it(client, db, verified_user, admin_emails, codes):
    admin = open_admin(client, verified_user, codes)
    data = client.get("/api/admin/automations", headers=admin).json()
    assert [a["name"] for a in data["automations"]][:3] == ["Welcome", "Finish setting up", "Turn your vision into a journey"]
    assert data["total"] == 10 and data["running"] == 10
    we_miss = next(a for a in data["automations"] if a["key"] == "away7")
    assert we_miss["when"] == "No activity for 7 days" and we_miss["timing"] == "Day 7" and we_miss["channels"] == "In-app, Email"

    assert client.put("/api/admin/automations/away7/on", headers=admin, json={"on": False}).json() == {"on": False}
    row = next(a for a in client.get("/api/admin/automations", headers=admin).json()["automations"] if a["key"] == "away7")
    assert row["on"] is False and row["paused_by_name"] == "Adaeze Okafor"
    assert any(e["action"] == "Paused automation" for e in db.audit_log.docs)

    with_journey(db)
    setup_member(db, away_days=8)
    run(db, MONDAY)
    assert messages(db) == []  # "We miss you" is paused.
    setup_member(db, away_days=15, day="2027-01-11")
    run(db, "2027-01-11")
    assert messages(db) == ["We kept your place, Adaeze"]  # The two-week one still runs.


def test_own_words_channels_and_button(client, db, verified_user, admin_emails, codes):
    admin = open_admin(client, verified_user, codes)
    r = put(
        client, admin, "away7", title="We saved your seat, {first_name}", body="One small step is enough, {first_name}.",
        button="Take a step", target="habits", email=False,
    )
    assert r.status_code == 200, r.text
    assert r.json()["own_words"] is True and r.json()["channels"] == {"in_app": True, "email": False}
    assert put(client, admin, "away7", title="Hi {nickname}").status_code == 422
    setup_member(db, away_days=8)
    run(db, MONDAY)
    [sent] = mine(db, "becoming")
    assert sent["extra"]["title"] == "We saved your seat, Adaeze" and sent["extra"]["body"] == "One small step is enough, Adaeze."
    assert sent["link"] == "/habits" and sent["extra"]["automation"] == "away7" and sent["extra"]["button"] == "Take a step"
    assert emails(db) == []  # In-app only.

    # Putting the built-in's words back means "use the built-in's" again.
    default = client.get("/api/admin/automations/away7", headers=admin).json()
    r = put(client, admin, "away7", title="A gentle hello from Becoming", body="It's been a week. Your path is exactly where you left it, and one 10-minute step is enough today.")
    assert r.json()["own_words"] is False and default["title"] != r.json()["title"]


def test_days_and_how_often(client, db, verified_user, admin_emails, codes):
    admin = open_admin(client, verified_user, codes)
    assert put(client, admin, "onboarding", days=[2, 5]).json()["timing"] == "Day 2 and day 5"
    assert put(client, admin, "onboarding", days=[99]).status_code == 422
    setup_member(db, onboarded_days_ago=None, created_days_ago=1)
    run(db, MONDAY)
    assert messages(db) == []  # Day 1: not yet.
    setup_member(db, onboarded_days_ago=None, created_days_ago=2, day=MONDAY)
    run(db, MONDAY)
    assert messages(db) == ["Finish setting up Becoming"]
    setup_member(db, onboarded_days_ago=None, created_days_ago=5, day="2027-01-07")
    run(db, "2027-01-07")
    assert messages(db) == ["Finish setting up Becoming"] * 2  # Day 5, a second time.

    # "At most once every 30 days" holds the next one back.
    put(client, admin, "onboarding", days=[2, 5], every_days=30)
    db.reminder_log.docs.clear()
    db.notifications.docs.clear()
    setup_member(db, onboarded_days_ago=None, created_days_ago=2, day=MONDAY)
    run(db, MONDAY)
    setup_member(db, onboarded_days_ago=None, created_days_ago=5, day="2027-01-07")
    run(db, "2027-01-07")
    assert messages(db) == ["Finish setting up Becoming"]


def test_rules_decide_states_and_group_hints(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)  # noqa: F841
    admin = open_admin(client, verified_user, codes)
    rules = client.get("/api/admin/automations", headers=admin).json()["rules"]
    assert rules["active_days"] == 7 and rules["inactive_days"] == 14
    bad = client.put("/api/admin/engagement-rules", headers=admin, json={**rules, "inactive_days": 6})
    assert bad.status_code == 422
    quiet(db, days=9)["created_at"] = at(MONDAY, "08:00") - timedelta(days=400)
    assert client.get("/api/admin/engagement/count", headers=admin).json()["gone_quiet"] in (0, 1)
    client.get("/api/admin/engagement", headers=admin)
    assert user_by_email(db, "tunde@example.com")["engagement_state"] == "needs_engagement"
    r = client.put("/api/admin/engagement-rules", headers=admin, json={**rules, "active_days": 10, "inactive_days": 21})
    assert r.status_code == 200, r.text
    page = client.get("/api/admin/engagement", headers=admin).json()
    assert user_by_email(db, "tunde@example.com")["engagement_state"] == "active"
    cards = {c["key"]: c["hint"] for c in page["cards"]}
    assert cards["gone_quiet"] == "11–20 days without activity" and cards["inactive"] == "21+ days without activity"
    assert any(e["action"] == "Changed engagement rules" for e in db.audit_log.docs)
    state = asyncio.run(engagement.state(db, user_by_email(db, "tunde@example.com")))
    assert state == "active"


def test_message_limits(client, db, verified_user, admin_emails, codes):
    admin = open_admin(client, verified_user, codes)
    limits = client.get("/api/admin/automations", headers=admin).json()["limits"]
    assert limits == {"per_week": 2, "quiet_start": "21:00", "quiet_end": "07:00", "stop_after": 3}
    assert client.put("/api/admin/message-limits", headers=admin, json={**limits, "per_week": 9}).status_code == 422
    assert client.put("/api/admin/message-limits", headers=admin, json={**limits, "quiet_start": "25:00"}).status_code == 422
    # Quiet from noon to 7 AM: nothing at 1 PM, but 11 AM is fine.
    client.put("/api/admin/message-limits", headers=admin, json={**limits, "quiet_start": "12:00", "quiet_end": "07:00"})
    setup_member(db, away_days=8)
    run(db, MONDAY, "13:00")
    assert messages(db) == []
    run(db, MONDAY, "11:00")
    assert messages(db) == ["A gentle hello from Becoming"]

    # Stop after 2 unanswered: nothing more until they come back.
    client.put("/api/admin/message-limits", headers=admin, json={**limits, "stop_after": 2})
    user = me(db)
    db.reminder_log.docs.append({"user_id": user["_id"], "key": "x", "becoming": True, "created_at": at(MONDAY, "08:00")})
    setup_member(db, away_days=15, day="2027-01-11")
    user["last_active_at"] = at(MONDAY, "07:00")
    run(db, "2027-01-11")
    assert messages(db) == ["A gentle hello from Becoming"]  # Two unanswered already.


def test_own_automation_starts_paused_then_runs(client, db, verified_user, admin_emails, codes):
    admin = open_admin(client, verified_user, codes)
    body = {
        "name": "Three days quiet", "trigger": "away", "days": [3], "title": "Still with you, {first_name}",
        "body": "Three days off is fine. {journey_name} will be here.", "button": "", "target": "today",
        "in_app": True, "email": True, "every_days": 30,
    }
    assert client.post("/api/admin/automations", headers=admin, json={**body, "trigger": "nonsense"}).status_code == 422
    assert client.post("/api/admin/automations", headers=admin, json={**body, "title": ""}).status_code == 422
    r = client.post("/api/admin/automations", headers=admin, json=body)
    assert r.status_code == 201, r.text
    own = r.json()
    assert own["on"] is False and own["when"] == "No activity for 3 days" and own["every_text"] == "At most once every 30 days"
    with_journey(db)
    setup_member(db, away_days=4)
    run(db, MONDAY)
    assert messages(db) == []
    client.put(f"/api/admin/automations/{own['key']}/on", headers=admin, json={"on": True})
    # That request counted as activity (it stamps the real time), so put the
    # member back to four days away before the fixed test Monday.
    setup_member(db, away_days=4)
    run(db, MONDAY, "10:20")
    assert messages(db) == ["Still with you, Adaeze"]
    assert "Your journey will be here." in mine(db, "becoming")[0]["extra"]["body"]
    assert client.delete(f"/api/admin/automations/{own['key']}", headers=admin).status_code == 204
    assert client.get(f"/api/admin/automations/{own['key']}", headers=admin).status_code == 404
    assert client.delete("/api/admin/automations/away7", headers=admin).status_code == 422


def test_results_and_welcome(client, db, outbox, verified_user, admin_emails, codes):
    admin = open_admin(client, verified_user, codes)
    # Welcome: on the day they join, from 7 AM (the end of quiet hours).
    setup_member(db, onboarded_days_ago=None, created_days_ago=0, day=MONDAY)
    me(db)["created_at"] = at(MONDAY, "06:00")
    run(db, MONDAY, "08:00")
    assert messages(db) == ["Welcome to Becoming, Adaeze"]
    db.notifications.docs[-1]["read"] = True
    # Coming back marks it.
    sent_at = welcome_log(db)["created_at"]
    now = sent_at + timedelta(days=1)
    user = me(db)
    user["last_active_at"] = sent_at - timedelta(days=1)
    asyncio.run(engagement.touch(db, user, now))
    assert welcome_log(db)["back_at"] == now
    # Results count the last 30 days from today, so move the dates to now.
    from datetime import datetime, timezone

    real = datetime.now(timezone.utc)
    welcome_log(db).update({"created_at": real - timedelta(days=2), "back_at": real - timedelta(days=1)})
    db.notifications.docs[-1]["created_at"] = real - timedelta(days=2)
    detail = client.get("/api/admin/automations/welcome", headers=admin).json()
    assert detail["results"]["sent"] == 1 and detail["results"]["opened"] == 1 and detail["results"]["came_back"] == 1
    assert detail["results"]["result"] == "0% finished onboarding"

    # Welcome back off: no card on return.
    client.put("/api/admin/automations/welcome_back/on", headers=admin, json={"on": False})
    user = me(db)
    user["last_active_at"] = now - timedelta(days=10)
    user.pop("welcome_back", None)
    asyncio.run(engagement.touch(db, user, now))
    assert not user.get("welcome_back") and user["came_back_at"] == now


def test_test_send_save_as_automation_and_access(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    admin = open_admin(client, verified_user, codes)
    r = client.post("/api/admin/automations/away14/test", headers=admin, json={"title": "We kept your place, {first_name}", "body": "{journey_name} is waiting."})
    assert r.status_code == 200 and r.json()["title"] == "We kept your place, Adaeze" and r.json()["body"] == "Your journey is waiting."
    quiet(db, days=10)
    c = campaign(client, admin)
    r = client.post(f"/api/admin/campaigns/{c['id']}/automation", headers=admin)
    assert r.status_code == 201, r.text
    made = client.get(f"/api/admin/automations/{r.json()['key']}", headers=admin).json()
    assert made["on"] is False and made["trigger"] == "away" and made["days"] == [8] and made["title"] == c["subject"]
    user_by_email(db, "adaeze@example.com")["admin_role"] = "analyst"
    assert client.get("/api/admin/automations", headers=admin).status_code == 403
    assert client.get("/api/admin/automations", headers=h(tunde)).status_code == 403
