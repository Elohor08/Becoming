"""Step 11: private messages."""

from app.services import messaging
from tests.test_community import third_member
from tests.test_journeys import h, other_member


def start(client, auth, username, body="Hi there", **extra):
    return client.post("/api/messages/conversations", json={"username": username, "body": body, **extra}, headers=h(auth))


def inbox(client, auth, **params):
    response = client.get("/api/messages/conversations", params=params, headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def unread(client, auth):
    return client.get("/api/messages/unread-count", headers=h(auth)).json()["count"]


def follow(client, auth, username):
    assert client.post(f"/api/people/{username}/follow", headers=h(auth)).status_code in (200, 201, 204)


def test_people_you_follow_message_you_directly(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    follow(client, verified_user, "tunde")  # Adaeze follows Tunde, so Tunde reaches her directly.
    assert client.get("/api/messages/reach/adaeze", headers=h(tunde)).json()["mode"] == "direct"

    sent = start(client, tunde, "adaeze", "Wednesday check: 3 applications sent?")
    assert sent.status_code == 201, sent.text
    cid = sent.json()["conversation_id"]
    assert unread(client, verified_user) == 1
    row = inbox(client, verified_user)["conversations"][0]
    assert row["person"]["username"] == "tunde" and not row["request"] and row["unread"] == 1
    assert row["last"]["preview"] == "Wednesday check: 3 applications sent?" and not row["last"]["mine"]

    opened = client.get(f"/api/messages/conversations/{cid}", headers=h(verified_user)).json()
    assert opened["can_send"] and opened["relation"] == "You follow them"
    assert [m["body"] for m in opened["messages"]] == ["Wednesday check: 3 applications sent?"]
    assert unread(client, verified_user) == 0

    reply = client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "Two so far!"}, headers=h(verified_user))
    assert reply.status_code == 201 and reply.json()["mine"]
    # Tunde polls for new messages after his own.
    after = opened["messages"][0]["created_at"]
    new = client.get(f"/api/messages/conversations/{cid}/new", params={"after": after}, headers=h(tunde)).json()
    assert [m["body"] for m in new["messages"]] == ["Two so far!"]
    # Starting again reuses the same conversation.
    again = start(client, tunde, "adaeze", "Nice")
    assert again.json()["conversation_id"] == cid
    assert len(inbox(client, tunde)["conversations"]) == 1


def test_strangers_arrive_as_requests(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    reach = client.get("/api/messages/reach/adaeze", headers=h(tunde)).json()
    assert reach["mode"] == "request"
    cid = start(client, tunde, "adaeze", "Would love to swap budgeting tips.").json()["conversation_id"]

    mine = inbox(client, verified_user)
    assert mine["counts"]["requests"] == 1 and mine["conversations"][0]["request"]
    assert inbox(client, verified_user, filter="requests")["conversations"][0]["id"] == cid
    blocked_reply = client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "hi"}, headers=h(verified_user))
    assert blocked_reply.status_code == 409

    # The sender can add a little more while waiting, then has to wait.
    for text in ("Also, loved your post.", "No pressure!"):
        assert client.post(f"/api/messages/conversations/{cid}/messages", json={"body": text}, headers=h(tunde)).status_code == 201
    assert client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "?"}, headers=h(tunde)).status_code == 429
    assert client.get(f"/api/messages/conversations/{cid}", headers=h(tunde)).json()["pending"] is True

    assert client.post(f"/api/messages/conversations/{cid}/accept", headers=h(verified_user)).json()["status"] == "active"
    assert client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "Happy to!"}, headers=h(verified_user)).status_code == 201
    assert client.get(f"/api/messages/conversations/{cid}", headers=h(tunde)).json()["pending"] is False


def test_declined_requests_disappear_quietly(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    cid = start(client, tunde, "adaeze").json()["conversation_id"]
    assert client.post(f"/api/messages/conversations/{cid}/decline", headers=h(verified_user)).status_code == 200
    assert inbox(client, verified_user)["conversations"] == []
    assert client.get(f"/api/messages/conversations/{cid}", headers=h(verified_user)).status_code == 404
    # Tunde isn't told: his copy is still there, still waiting.
    assert inbox(client, tunde)["conversations"][0]["id"] == cid
    client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "Hello?"}, headers=h(tunde))
    assert unread(client, verified_user) == 0


def test_who_can_message_me_setting(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    settings = client.get("/api/settings", headers=h(verified_user)).json()
    assert settings["privacy"]["messages_from"] == "everyone"
    settings["privacy"]["messages_from"] = "following"
    saved = client.put("/api/settings", json={"privacy": settings["privacy"], "notifications": settings["notifications"]}, headers=h(verified_user))
    assert saved.json()["privacy"]["messages_from"] == "following"

    reach = client.get("/api/messages/reach/adaeze", headers=h(tunde)).json()
    assert reach["mode"] == "closed" and "only accepts messages from people they follow" in reach["reason"]
    refused = start(client, tunde, "adaeze")
    assert refused.status_code == 403

    follow(client, verified_user, "tunde")
    assert start(client, tunde, "adaeze").status_code == 201


def test_only_the_two_people_can_read_it(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    cid = start(client, tunde, "adaeze").json()["conversation_id"]
    assert client.get(f"/api/messages/conversations/{cid}", headers=h(ngozi)).status_code == 404
    assert client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "x"}, headers=h(ngozi)).status_code == 404
    assert client.get(f"/api/messages/conversations/{cid}/reportable", headers=h(ngozi)).status_code == 404


def test_blocking_ends_the_conversation(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    follow(client, verified_user, "tunde")
    cid = start(client, tunde, "adaeze").json()["conversation_id"]
    client.post("/api/people/tunde/block", headers=h(verified_user))
    assert inbox(client, verified_user)["conversations"] == []
    assert inbox(client, tunde)["conversations"] == []
    assert client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "hey"}, headers=h(tunde)).status_code == 403
    assert start(client, tunde, "adaeze").status_code == 404
    assert client.get("/api/messages/reach/adaeze", headers=h(tunde)).status_code == 404


def test_manage_chats(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    follow(client, verified_user, "tunde")
    cid = start(client, tunde, "adaeze").json()["conversation_id"]
    url = f"/api/messages/conversations/{cid}"
    client.get(url, headers=h(verified_user))

    assert client.put(f"{url}/state", json={"pinned": True, "muted": True}, headers=h(verified_user)).json() == {"archived": False, "muted": True, "pinned": True}
    client.put(f"{url}/state", json={"unread": True}, headers=h(verified_user))
    assert unread(client, verified_user) == 1
    client.put(f"{url}/state", json={"archived": True}, headers=h(verified_user))
    assert inbox(client, verified_user)["conversations"] == []
    assert inbox(client, verified_user, filter="archived")["conversations"][0]["id"] == cid
    # A new message brings it back.
    client.post(f"{url}/messages", json={"body": "Still there?"}, headers=h(tunde))
    assert inbox(client, verified_user)["conversations"][0]["id"] == cid

    # Delete for me: hidden, history cleared for me only, back when they write.
    assert client.delete(url, headers=h(verified_user)).status_code == 204
    assert inbox(client, verified_user)["conversations"] == []
    assert len(client.get(url, headers=h(tunde)).json()["messages"]) == 2
    client.post(f"{url}/messages", json={"body": "Hello again"}, headers=h(tunde))
    assert [m["body"] for m in client.get(url, headers=h(verified_user)).json()["messages"]] == ["Hello again"]

    done = client.post("/api/messages/conversations/bulk", json={"ids": [cid], "action": "archive"}, headers=h(verified_user))
    assert done.json()["changed"] == 1
    assert inbox(client, verified_user)["counts"]["archived"] == 1


def test_limits(client, verified_user, outbox, monkeypatch):
    tunde = other_member(client, outbox)
    follow(client, verified_user, "tunde")
    # Brand-new accounts can't send links on their first day.
    linked = start(client, tunde, "adaeze", "See tundekareem.dev/useeffect")
    assert linked.status_code == 422 and "links" in linked.json()["detail"]

    monkeypatch.setattr(messaging, "DAILY_MESSAGES", 2)
    cid = start(client, tunde, "adaeze", "one").json()["conversation_id"]
    assert client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "two"}, headers=h(tunde)).status_code == 201
    capped = client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "three"}, headers=h(tunde))
    assert capped.status_code == 429
    assert inbox(client, tunde)["limits"] == {"cap": 2, "left": 0}
    assert client.post(f"/api/messages/conversations/{cid}/messages", json={"body": " "}, headers=h(verified_user)).status_code == 422


def test_share_a_journey(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    follow(client, tunde, "adaeze")
    journey = client.post("/api/journeys", json={"title": "Become a Frontend Developer", "category": "career"}, headers=h(verified_user))
    assert journey.status_code == 201, journey.text
    sent = start(client, verified_user, "tunde", None, kind="journey", journey_id=journey.json()["id"])
    assert sent.status_code == 201, sent.text
    message = sent.json()["message"]
    assert message["kind"] == "journey" and message["journey"]["title"] == "Become a Frontend Developer"
    assert inbox(client, tunde)["conversations"][0]["last"]["preview"] == "Shared a journey"
    # Someone else's journey can't be shared.
    theirs = client.post("/api/journeys", json={"title": "Backend", "category": "career"}, headers=h(tunde)).json()["id"]
    cid = sent.json()["conversation_id"]
    bad = client.post(f"/api/messages/conversations/{cid}/messages", json={"kind": "journey", "journey_id": theirs}, headers=h(verified_user))
    assert bad.status_code == 404


def test_report_shares_only_chosen_messages(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    cid = start(client, tunde, "adaeze", "Send me your bank details").json()["conversation_id"]
    client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "Harmless follow-up"}, headers=h(tunde))
    choices = client.get(f"/api/messages/conversations/{cid}/reportable", headers=h(verified_user)).json()
    bad = next(m["id"] for m in choices if m["body"] == "Send me your bank details")
    sent = client.post(
        f"/api/messages/conversations/{cid}/report",
        json={"reason": "spam", "message_ids": [bad], "block": True},
        headers=h(verified_user),
    )
    assert sent.status_code == 201, sent.text
    report = db.reports.docs[-1]
    assert report["target_type"] == "conversation" and [m["body"] for m in report["messages"]] == ["Send me your bank details"]
    assert db.blocks.docs and inbox(client, verified_user)["conversations"] == []


def test_new_message_people_list(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    third_member(client, outbox)
    follow(client, verified_user, "tunde")
    follow(client, tunde, "adaeze")
    found = client.get("/api/messages/people", params={"q": "ng"}, headers=h(verified_user)).json()
    assert found[0]["person"]["username"] == "ngozi" and found[0]["mode"] == "request"
    mine = client.get("/api/messages/people", headers=h(verified_user)).json()
    assert mine[0]["person"]["username"] == "tunde" and mine[0]["mode"] == "direct" and mine[0]["line"] == "You follow each other"
