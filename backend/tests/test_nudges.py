"""Step 21: partner nudges."""

import asyncio
from datetime import timedelta

from app.services import reminders
from tests.test_journeys import h, other_member, today
from tests.test_partners import become_partners, notes
from tests.test_reminders import at


def setup(client, db, me, outbox):
    tunde = other_member(client, outbox)
    pid = become_partners(client, me, tunde, "tunde")
    client.post("/api/habits", json={"title": "Gym session"}, headers=h(tunde))
    client.put(f"/api/partners/{pid}/share", json={"weekly_goals": False, "habits": True, "milestones": False, "journal": False}, headers=h(tunde))
    return tunde, pid


def page(client, auth, pid):
    response = client.get(f"/api/partners/{pid}", headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def test_nudge_once_a_day_and_the_reply_becomes_a_checkin(client, db, verified_user, outbox):
    tunde, pid = setup(client, db, verified_user, outbox)
    state = page(client, verified_user, pid)["nudge"]
    assert state["allowed"] and not state["sent_today"]
    assert state["missed"]["title"] == "Gym session" and state["missed"]["done"] == 0
    assert [p["key"] for p in state["presets"]] == ["got_this", "one_set", "together", "proud"]

    sent = client.post(f"/api/partners/{pid}/nudge", json={"preset": "got_this", "note": " Even 20 minutes counts. "}, headers=h(verified_user))
    assert sent.status_code == 201 and sent.json()["sent_text"] == "You've got this. Even 20 minutes counts."
    assert client.post(f"/api/partners/{pid}/nudge", json={"preset": "proud"}, headers=h(verified_user)).status_code == 409
    assert page(client, verified_user, pid)["nudge"]["sent_today"]
    assert notes(client, tunde)[0]["kind"] == "partner_nudge"

    waiting = client.get("/api/today", headers=h(tunde)).json()["nudge"]
    assert waiting["text"] == "You've got this. Even 20 minutes counts." and waiting["from"]["username"]
    reply = client.post(f"/api/partners/nudges/{waiting['id']}/reply", json={"reply": "thanks"}, headers=h(tunde)).json()
    assert reply["body"].startswith("Thanks, ")
    assert client.get("/api/today", headers=h(tunde)).json()["nudge"] is None
    checkins = page(client, verified_user, pid)["checkins"]
    assert checkins[-1]["body"] == reply["body"] and not checkins[-1]["mine"]
    # Only the person nudged can answer.
    assert client.post(f"/api/partners/nudges/{waiting['id']}/reply", json={"reply": "on_it"}, headers=h(verified_user)).status_code == 404


def test_turning_nudges_off(client, db, verified_user, outbox):
    tunde, pid = setup(client, db, verified_user, outbox)
    prefs = client.put(f"/api/partners/{pid}/nudges", json={"allow": False}, headers=h(tunde)).json()
    assert prefs == {"allow": False, "tell": False}
    assert page(client, verified_user, pid)["nudge"]["allowed"] is False
    assert client.post(f"/api/partners/{pid}/nudge", json={"preset": "got_this"}, headers=h(verified_user)).status_code == 403
    assert page(client, tunde, pid)["my_nudges"] == {"allow": False, "tell": False}


def test_missed_habits_hidden_unless_shared(client, db, verified_user, outbox):
    tunde, pid = setup(client, db, verified_user, outbox)
    client.put(f"/api/partners/{pid}/share", json={"weekly_goals": False, "habits": False, "milestones": False, "journal": False}, headers=h(tunde))
    assert page(client, verified_user, pid)["nudge"]["missed"] is None


def test_might_need_a_nudge_after_6pm_once(client, db, verified_user, outbox):
    tunde, pid = setup(client, db, verified_user, outbox)
    client.put(f"/api/partners/{pid}/nudges", json={"tell": True}, headers=h(tunde))
    for user in db.users.docs:
        user["timezone"] = "Africa/Lagos"
    day = today().isoformat()
    asyncio.run(reminders.run(db, at(day, "17:00")))
    kinds = lambda: [n["kind"] for n in db.notifications.docs if n["kind"] == "partner_might_need"]  # noqa: E731
    assert kinds() == []
    asyncio.run(reminders.run(db, at(day, "18:10")))
    asyncio.run(reminders.run(db, at(day, "18:40")))
    assert kinds() == ["partner_might_need"]
    note = next(n for n in notes(client, verified_user) if n["kind"] == "partner_might_need")
    assert note["link"] == f"/community/connections/partners/{pid}"
    tomorrow = (today() + timedelta(days=1)).isoformat()
    client.put(f"/api/partners/{pid}/nudges", json={"tell": False}, headers=h(tunde))
    asyncio.run(reminders.run(db, at(tomorrow, "18:10")))
    assert kinds() == ["partner_might_need"]
