"""Step 34: new messages reach phones and computers by push."""

import asyncio
from datetime import datetime, timedelta, timezone

from tests.test_journeys import h, other_member
from tests.test_messages import follow, start
from tests.test_push import DEVICE, await_set, me, sent  # noqa: F401 (sent is a fixture)


def back_date_reading(db, conversation_id, user_id):
    """As if they last looked at the chat a minute ago."""
    from bson import ObjectId

    async def go():
        await db.conversation_members.update_many(
            {"conversation_id": ObjectId(conversation_id), "user_id": user_id},
            {"$set": {"read_at": datetime.now(timezone.utc) - timedelta(minutes=1)}},
        )

    asyncio.run(go())


def test_new_messages_are_pushed(client, db, verified_user, outbox, sent):  # noqa: F811
    tunde = other_member(client, outbox)
    client.post("/api/push/devices", json=DEVICE, headers=h(verified_user))
    adaeze = me(client, verified_user)
    # Default quiet hours (10 PM to 7 AM) would hold pushes back when the tests run at night.
    await_set(db, adaeze, {"general": {"quiet_on": False}})

    # A stranger's first message is a request.
    cid = start(client, tunde, "adaeze", "Would love to swap budgeting tips.").json()["conversation_id"]
    payload = sent["pushes"][-1][1]
    assert payload == {
        "title": "Tunde Bello wants to message you",
        "body": "Would love to swap budgeting tips.",
        "link": f"/messages/{cid}",
        "tag": f"message:{cid}",
    }
    assert client.post(f"/api/messages/conversations/{cid}/accept", headers=h(verified_user)).status_code == 200

    # She opened it just now, so she's reading: no push.
    client.get(f"/api/messages/conversations/{cid}", headers=h(verified_user))
    count = len(sent["pushes"])
    client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "Here?"}, headers=h(tunde))
    assert len(sent["pushes"]) == count

    # She looked away: the next ones are pushed and counted.
    back_date_reading(db, cid, adaeze)
    client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "Sharing my sheet"}, headers=h(tunde))
    assert sent["pushes"][-1][1]["title"] == "Tunde Bello · 2 new messages"
    assert sent["pushes"][-1][1]["body"] == "Sharing my sheet"

    # Her own messages never push to her.
    count = len(sent["pushes"])
    client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "Thanks!"}, headers=h(verified_user))
    assert len(sent["pushes"]) == count

    # Muted chat: quiet.
    client.put(f"/api/messages/conversations/{cid}/state", json={"muted": True}, headers=h(verified_user))
    back_date_reading(db, cid, adaeze)
    client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "Muted?"}, headers=h(tunde))
    assert len(sent["pushes"]) == count
    client.put(f"/api/messages/conversations/{cid}/state", json={"muted": False}, headers=h(verified_user))

    # Turned off in Settings: quiet. In-app and email can't be turned on for messages.
    client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "On again"}, headers=h(tunde))
    assert len(sent["pushes"]) == count + 1
    current = client.get("/api/settings", headers=h(verified_user)).json()
    assert current["notifications"]["messages"] == {"in_app": False, "email": False, "push": True, "when": None}
    current["notifications"]["messages"] = {"in_app": True, "email": True, "push": False}
    assert client.put("/api/settings", json=current, headers=h(verified_user)).status_code == 200
    saved = client.get("/api/settings", headers=h(verified_user)).json()["notifications"]["messages"]
    assert saved == {"in_app": False, "email": False, "push": False, "when": None}
    client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "Off now"}, headers=h(tunde))
    assert len(sent["pushes"]) == count + 1


def test_pause_everything_stops_message_pushes(client, db, verified_user, outbox, sent):  # noqa: F811
    tunde = other_member(client, outbox)
    follow(client, verified_user, "tunde")
    client.post("/api/push/devices", json=DEVICE, headers=h(verified_user))
    await_set(db, me(client, verified_user), {"general": {"quiet_on": False, "paused_until": "always"}})
    start(client, tunde, "adaeze", "Hello")
    assert sent["pushes"] == []
    await_set(db, me(client, verified_user), {"general": {"quiet_on": False, "paused_until": None}})
    start(client, tunde, "adaeze", "Hello again")
    assert sent["pushes"][-1][1]["title"] == "Tunde Bello · 2 new messages"
