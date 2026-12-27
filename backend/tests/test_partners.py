"""Step 12: accountability partners."""

from datetime import date, timedelta

from tests.test_community import third_member
from tests.test_journeys import h, other_member


def invite(client, auth, username, **extra):
    return client.post("/api/partners/invite", json={"username": username, **extra}, headers=h(auth))


def partners(client, auth):
    response = client.get("/api/partners", headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def notes(client, auth):
    return client.get("/api/notifications", headers=h(auth)).json()


def become_partners(client, inviter, invitee, username):
    pid = invite(client, inviter, username).json()["id"]
    assert client.post(f"/api/partners/{pid}/accept", headers=h(invitee)).status_code == 200
    return pid


def test_invite_accept_and_notifications(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    journey = client.post("/api/journeys", json={"title": "Become a Confident Public Speaker", "category": "personal"}, headers=h(verified_user)).json()
    sent = invite(client, verified_user, "tunde", journey_id=journey["id"], note="Let's keep each other honest about practice talks!")
    assert sent.status_code == 201, sent.text
    pid = sent.json()["id"]

    assert partners(client, verified_user)["outgoing"][0]["person"]["username"] == "tunde"
    waiting = partners(client, tunde)["incoming"][0]
    assert waiting["journey_title"] == "Become a Confident Public Speaker" and waiting["note"].startswith("Let's keep")
    note = notes(client, tunde)[0]
    assert note["kind"] == "partner_invite" and note["partnership"] == {"id": pid, "status": "pending"} and note["link"] == "/community/connections"

    # Inviting twice, or the other way round, is refused.
    assert invite(client, verified_user, "tunde").status_code == 409
    assert invite(client, tunde, "adaeze").status_code == 409
    # Only the invitee answers.
    assert client.post(f"/api/partners/{pid}/accept", headers=h(verified_user)).status_code == 403

    assert client.post(f"/api/partners/{pid}/accept", headers=h(tunde)).json()["status"] == "active"
    assert partners(client, verified_user)["partners"][0]["person"]["username"] == "tunde"
    accepted = notes(client, verified_user)[0]
    assert accepted["kind"] == "partner_accepted" and accepted["link"] == f"/community/connections/partners/{pid}"
    assert client.get("/api/partners/can-invite/tunde", headers=h(verified_user)).json() == {"state": "partners", "partnership_id": pid}


def test_decline_is_quiet(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    pid = invite(client, verified_user, "tunde").json()["id"]
    assert client.post(f"/api/partners/{pid}/decline", headers=h(tunde)).json()["status"] == "declined"
    assert notes(client, tunde) == []
    assert partners(client, verified_user) == {"partners": [], "incoming": [], "outgoing": [], "max": 5}
    # Asking again later is allowed.
    assert invite(client, verified_user, "tunde").status_code == 201


def test_partner_requests_setting(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    settings = client.get("/api/settings", headers=h(tunde)).json()
    settings["privacy"]["partner_requests"] = False
    client.put("/api/settings", json={"privacy": settings["privacy"], "notifications": settings["notifications"]}, headers=h(tunde))
    assert client.get("/api/partners/can-invite/tunde", headers=h(verified_user)).json()["state"] == "closed"
    refused = invite(client, verified_user, "tunde")
    assert refused.status_code == 403 and "isn't taking" in refused.json()["detail"]


def test_sharing_is_off_until_chosen(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    pid = become_partners(client, verified_user, tunde, "tunde")
    monday = date.today() - timedelta(days=date.today().weekday())
    client.post("/api/weekly-goals", json={"week_start": monday.isoformat(), "title": "Publish portfolio site"}, headers=h(verified_user))
    client.post("/api/journal", json={"title": "Private thoughts", "body": "Nobody else should read this."}, headers=h(verified_user))

    page = client.get(f"/api/partners/{pid}", headers=h(tunde)).json()
    assert page["their_share"] == {"weekly_goals": False, "habits": False, "milestones": False, "journal": False}
    assert page["theirs"] == {}

    shared = client.put(f"/api/partners/{pid}/share", json={"weekly_goals": True, "habits": False, "milestones": False, "journal": False}, headers=h(verified_user))
    assert shared.status_code == 200
    page = client.get(f"/api/partners/{pid}", headers=h(tunde)).json()
    assert [g["title"] for g in page["theirs"]["weekly_goals"]] == ["Publish portfolio site"]
    assert "journal" not in page["theirs"]
    # Adaeze's own page shows her goals too.
    assert client.get(f"/api/partners/{pid}", headers=h(verified_user)).json()["mine"]["weekly_goals"][0]["title"] == "Publish portfolio site"


def test_checkins_notify_and_group(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    pid = become_partners(client, verified_user, tunde, "tunde")
    one = client.post(f"/api/partners/{pid}/checkins", json={"body": "Auth module done. Push me on Wednesday?"}, headers=h(tunde))
    assert one.status_code == 201 and one.json()["mine"]
    client.post(f"/api/partners/{pid}/checkins", json={"body": "Also applied to one role."}, headers=h(tunde))
    page = client.get(f"/api/partners/{pid}", headers=h(verified_user)).json()
    assert [c["body"] for c in page["checkins"]] == ["Auth module done. Push me on Wednesday?", "Also applied to one role."]
    assert not page["checkins"][0]["mine"]
    checkin_notes = [n for n in notes(client, verified_user) if n["kind"] == "partner_checkin"]
    assert len(checkin_notes) == 1
    assert client.post(f"/api/partners/{pid}/checkins", json={"body": "   "}, headers=h(verified_user)).status_code == 422


def test_either_can_end_it_and_outsiders_see_nothing(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    pid = become_partners(client, verified_user, tunde, "tunde")
    client.post(f"/api/partners/{pid}/checkins", json={"body": "Hi"}, headers=h(tunde))
    assert client.get(f"/api/partners/{pid}", headers=h(ngozi)).status_code == 404
    assert client.post(f"/api/partners/{pid}/checkins", json={"body": "x"}, headers=h(ngozi)).status_code == 404

    assert client.delete(f"/api/partners/{pid}", headers=h(tunde)).status_code == 204
    assert client.get(f"/api/partners/{pid}", headers=h(verified_user)).status_code == 404
    assert partners(client, verified_user)["partners"] == []


def test_partners_message_directly_and_blocking_hides(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    become_partners(client, verified_user, tunde, "tunde")
    assert client.get("/api/messages/reach/adaeze", headers=h(tunde)).json()["mode"] == "direct"
    client.post("/api/people/tunde/block", headers=h(verified_user))
    assert partners(client, verified_user)["partners"] == []


def test_suggested_partners(client, verified_user, outbox, db):
    from tests.test_community import onboard_everyone

    tunde = other_member(client, outbox)
    client.post("/api/journeys", json={"title": "Become a Frontend Developer", "category": "career", "visibility": "public"}, headers=h(verified_user))
    made = client.post("/api/journeys", json={"title": "Become a Backend Engineer", "category": "career", "visibility": "public"}, headers=h(tunde))
    assert made.status_code == 201, made.text
    onboard_everyone(db)
    found = client.get("/api/partners/suggested", headers=h(verified_user)).json()
    assert found and found[0]["person"]["username"] == "tunde"
    assert found[0]["reason"] == "Similar journey: Becoming a Software Engineer"
    invite(client, verified_user, "tunde")
    assert client.get("/api/partners/suggested", headers=h(verified_user)).json() == []
