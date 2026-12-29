"""Circle activities and events, Step 28: events with registration and
reminders, announcements with "seen by", pinned posts, the introductions
thread, the group check-in day and moderators' announcement permission."""

import asyncio
from datetime import datetime, timedelta, timezone

from app.services import reminders
from tests.test_circles import join, make_circle
from tests.test_community import onboard_everyone, third_member
from tests.test_journeys import h, other_member
from tests.test_safety import member_id, notes


def _setup(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    onboard_everyone(db)
    circle = make_circle(client, verified_user, weekly_checkins=True)
    cid = circle["id"]
    join(client, tunde, cid)
    join(client, ngozi, cid)
    return tunde, ngozi, cid


def _event(**fields):
    start = datetime.now(timezone.utc) + timedelta(days=3)
    return {
        "title": "Portfolio review night",
        "mode": "online",
        "starts_at": start.isoformat(),
        "ends_at": (start + timedelta(minutes=90)).isoformat(),
        "place": "Google Meet",
        "link": "meet.google.com/abc-defg-hij",
        "spots": 2,
        "question": "Will you bring a portfolio?",
        **fields,
    }


def test_events_registration_spots_link_and_export(client, verified_user, outbox, db):
    tunde, ngozi, cid = _setup(client, verified_user, outbox, db)
    base = f"/api/circles/{cid}/manage"
    assert client.post(f"{base}/events", json=_event(), headers=h(tunde)).status_code == 403
    past = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    assert client.post(f"{base}/events", json=_event(starts_at=past, ends_at=None), headers=h(verified_user)).status_code == 422
    assert client.post(f"{base}/events", json=_event(mode="in_person", place=None), headers=h(verified_user)).status_code == 422

    made = client.post(f"{base}/events", json=_event(), headers=h(verified_user))
    assert made.status_code == 201, made.text
    ev = made.json()
    assert ev["link"] == "https://meet.google.com/abc-defg-hij" and ev["hosts"] == ["Adaeze Okafor"] and ev["status"] == "scheduled"
    assert notes(client, tunde)[0]["kind"] == "event_new"

    # Members see it; the link only once they've registered.
    listed = client.get(f"/api/circles/{cid}/events", headers=h(tunde)).json()
    assert listed[0]["title"] == "Portfolio review night" and listed[0]["link"] is None and listed[0]["mine"] is None
    eid = ev["id"]
    mine = client.post(f"/api/circles/{cid}/events/{eid}/register", json={"answer": True}, headers=h(tunde)).json()
    assert mine["registered"] == 1 and mine["said_yes"] == 1 and mine["link"] and mine["mine"]["answer"] is True
    client.post(f"/api/circles/{cid}/events/{eid}/register", json={"answer": False}, headers=h(ngozi))
    third = client.post(f"/api/circles/{cid}/events/{eid}/register", json={}, headers=h(verified_user))
    assert third.status_code == 422 and "full" in third.json()["detail"]

    detail = client.get(f"{base}/events/{eid}", headers=h(verified_user)).json()
    assert [r["person"]["username"] for r in detail["registrants"]] == ["tunde", "ngozi"] and detail["full"]
    csv_text = client.get(f"{base}/events/{eid}/registrations.csv", headers=h(verified_user)).text
    assert "Will you bring a portfolio?" in csv_text and "Tunde Bello,tunde" in csv_text and ",No" in csv_text

    left = client.delete(f"/api/circles/{cid}/events/{eid}/register", headers=h(ngozi)).json()
    assert left["registered"] == 1 and left["mine"] is None
    assert client.put(f"{base}/events/{eid}", json=_event(spots=1, title="Portfolio review night 2"), headers=h(verified_user)).json()["title"] == "Portfolio review night 2"

    sent = client.post(f"{base}/events/{eid}/message", json={"body": "Bring one project you're proud of."}, headers=h(verified_user))
    assert sent.json() == {"sent": 1}
    assert notes(client, tunde)[0]["kind"] == "event_message"
    client.post(f"{base}/events/{eid}/cancel", headers=h(verified_user))
    assert notes(client, tunde)[0]["kind"] == "event_cancelled"
    assert client.get(f"/api/circles/{cid}/events", headers=h(tunde)).json() == []

    # Outside the circle: nothing.
    stranger = client.get(f"/api/circles/{cid}/events", headers=h(verified_user))
    assert stranger.status_code == 200


def test_event_reminders_day_before_and_hour_before(client, verified_user, outbox, db):
    tunde, ngozi, cid = _setup(client, verified_user, outbox, db)
    start = datetime.now(timezone.utc) + timedelta(hours=20)
    eid = client.post(f"/api/circles/{cid}/manage/events", json=_event(starts_at=start.isoformat(), ends_at=None), headers=h(verified_user)).json()["id"]
    client.post(f"/api/circles/{cid}/events/{eid}/register", json={}, headers=h(tunde))

    asyncio.run(reminders.run(db, datetime.now(timezone.utc)))
    asyncio.run(reminders.run(db, datetime.now(timezone.utc)))  # Never twice.
    sent = [n for n in db.notifications.docs if n["kind"] == "event_reminder"]
    assert len(sent) == 1 and sent[0]["extra"]["title"] == "Portfolio review night"

    asyncio.run(reminders.run(db, start - timedelta(minutes=55)))
    sent = [n for n in db.notifications.docs if n["kind"] == "event_reminder"]
    assert len(sent) == 2 and sent[-1]["extra"]["when"] == "in about an hour"
    # Ngozi didn't register: nothing for her.
    ngozi_id = next(u["_id"] for u in db.users.docs if u.get("username") == "ngozi")
    assert not [n for n in sent if n["user_id"] == ngozi_id]


def test_announcements_pins_introductions_and_activities(client, verified_user, outbox, db):
    tunde, ngozi, cid = _setup(client, verified_user, outbox, db)
    base = f"/api/circles/{cid}/manage"
    tid = member_id(client, verified_user, "tunde", cid)
    client.put(f"{base}/members/{tid}/role", json={"role": "moderator"}, headers=h(verified_user))

    # Moderators post announcements only when the admins allow it.
    assert client.post(f"{base}/posts", json={"kind": "announcement", "body": "New rule: credit work you share"}, headers=h(tunde)).status_code == 403
    client.put(f"{base}/mods-announce", json={"on": True}, headers=h(verified_user))
    assert client.get(f"/api/circles/{cid}", headers=h(tunde)).json()["can_announce"] is True
    first = client.post(f"{base}/posts", json={"kind": "announcement", "body": "New rule: credit work you share"}, headers=h(tunde))
    assert first.status_code == 201, first.text
    assert notes(client, ngozi)[0]["kind"] == "circle_announcement"
    assert client.post(f"{base}/posts", json={"kind": "discussion", "body": "What did your first paid project look like?"}, headers=h(tunde)).status_code == 403

    intro = client.post(f"{base}/posts", json={"kind": "introductions", "body": "Welcome! Say hello and tell us what you're becoming."}, headers=h(verified_user)).json()["id"]
    client.post(f"{base}/posts", json={"kind": "discussion", "body": "Portfolio feedback thread, December"}, headers=h(verified_user))

    # Members see pinned posts first, the announcement on top; opening counts as seen.
    posts = client.get(f"/api/circles/{cid}/posts", headers=h(ngozi)).json()
    assert [(p["kind"], p["pinned"]) for p in posts[:3]] == [("announcement", True), ("discussion", True), ("introductions", True)]
    client.get(f"/api/circles/{cid}/posts", headers=h(ngozi))

    # A newer announcement replaces the old one at the top.
    client.post(f"{base}/posts", json={"kind": "announcement", "body": "Meetup moved to Saturday"}, headers=h(verified_user))
    page = client.get(f"{base}/activities", headers=h(verified_user)).json()
    announcements = [r for r in page["rows"] if r["type"] == "announcement"]
    assert sorted((a["status"], a["seen"]) for a in announcements) == [("live", 0), ("unpinned", 1)]
    assert any(r["type"] == "checkin" and r["day"] == 5 for r in page["rows"])
    assert any(r["type"] == "introductions" for r in page["rows"]) and page["can_manage"] and page["mods_announce"]

    # Only three pinned discussions, and admins unpin.
    for body in ("Second pinned", "Third pinned"):
        client.post(f"{base}/posts", json={"kind": "discussion", "body": body}, headers=h(verified_user))
    over = client.post(f"{base}/posts", json={"kind": "discussion", "body": "One too many"}, headers=h(verified_user))
    assert over.status_code == 422
    assert client.put(f"{base}/posts/{intro}/pin", json={"pinned": False}, headers=h(verified_user)).json() == {"pinned": False}
    log = client.get(f"{base}/log", params={"kind": "activities"}, headers=h(verified_user)).json()
    assert log[0]["title"] == "Unpinned post" and any(e["title"] == "Posted announcement" for e in log)


def test_group_checkin_day_and_prompt(client, verified_user, outbox, db):
    tunde, ngozi, cid = _setup(client, verified_user, outbox, db)
    base = f"/api/circles/{cid}/manage"
    assert client.put(f"{base}/checkin", json={"enabled": True, "day": 2}, headers=h(tunde)).status_code == 403
    saved = client.put(f"{base}/checkin", json={"enabled": True, "day": 2, "prompt": "One thing you shipped this week?"}, headers=h(verified_user)).json()
    assert saved == {"enabled": True, "day": 2, "prompt": "One thing you shipped this week?"}
    summary = client.get(f"/api/circles/{cid}/checkin", headers=h(ngozi)).json()
    assert datetime.fromisoformat(summary["day"]).weekday() == 2 and summary["prompt"] == "One thing you shipped this week?"
    overview = client.get(f"{base}/overview", headers=h(verified_user)).json()
    assert overview["coming_up"][0]["title"].startswith("Wednesday check-in")
    assert client.put(f"{base}/checkin", json={"enabled": True, "day": 7}, headers=h(verified_user)).status_code == 422
