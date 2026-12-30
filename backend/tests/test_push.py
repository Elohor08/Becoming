"""Push notifications to phones and computers (Step 33)."""

import json

import pytest
from bson import ObjectId

from app.config import settings
from app.services import push
from tests.test_journeys import h, other_member
from tests.test_shares import cloud, reached  # noqa: F401 (cloud is a fixture)

DEVICE = {"endpoint": "https://push.example.com/send/abc123", "keys": {"p256dh": "BKey", "auth": "secret"}, "device": "Chrome"}


@pytest.fixture
def sent(monkeypatch):
    monkeypatch.setattr(settings, "VAPID_PUBLIC_KEY", "BPublicKey")
    monkeypatch.setattr(settings, "VAPID_PRIVATE_KEY", "private")
    monkeypatch.setattr(push, "BACKGROUND", False)
    out = {"status": 201, "pushes": []}

    def send(subscription, payload):
        out["pushes"].append((subscription["endpoint"], json.loads(payload)))
        return out["status"]

    monkeypatch.setattr(push, "send", send)
    return out


def me(client, auth):
    return ObjectId(client.get("/auth/me", headers=h(auth)).json()["id"])


def test_push_is_off_without_keys(client, verified_user, monkeypatch):
    monkeypatch.setattr(settings, "VAPID_PUBLIC_KEY", None)
    assert client.get("/api/push/key").json() == {"key": None}
    assert client.post("/api/push/devices", json=DEVICE, headers=h(verified_user)).status_code == 503
    assert client.get("/api/push/devices", headers=h(verified_user)).json() == {"configured": False, "devices": 0}


def test_devices_get_pushes_they_asked_for(client, db, outbox, verified_user, sent, cloud):  # noqa: F811
    assert client.get("/api/push/key").json() == {"key": "BPublicKey"}
    _, stops = reached(client, verified_user)
    slug = client.put(f"/api/shares/milestone/{stops[0]['id']}", json={}, headers=h(verified_user)).json()["id"]
    tunde = other_member(client, outbox)
    # Default quiet hours (10 PM to 7 AM) would hold pushes back when the tests run at night.
    await_set(db, me(client, verified_user), {"general": {"quiet_on": False}})

    # No device yet: nothing is pushed.
    client.post(f"/api/shares/public/{slug}/cheer", headers=h(tunde))
    assert sent["pushes"] == []

    assert client.post("/api/push/devices", json=DEVICE, headers=h(verified_user)).json() == {"devices": 1}
    assert client.post("/api/push/devices", json=DEVICE, headers=h(verified_user)).json() == {"devices": 1}  # Same device once.
    settings_doc = client.get("/api/settings", headers=h(verified_user)).json()
    assert settings_doc["notifications"]["encouragements"]["push"] is True

    # A second cheer from someone new reaches the device.
    ngozi_auth = other_member_named(client, outbox)
    client.post(f"/api/shares/public/{slug}/cheer", headers=h(ngozi_auth))
    endpoint, payload = sent["pushes"][-1]
    assert endpoint == DEVICE["endpoint"]
    assert payload["title"] == "Ngozi Adeyemi cheered you on"
    assert payload["body"] == "Finish the React course"
    assert payload["link"] == f"/m/{slug}"

    # Turned off for this kind: no push (the in-app one still arrives).
    uid = me(client, verified_user)
    await_set(db, uid, {"notifications": {"encouragements": {"in_app": True, "email": False, "push": False}}})
    count = len(sent["pushes"])
    third = other_member_named(client, outbox, "kemi", "kemi@example.com", "Kemi Bello")
    client.post(f"/api/shares/public/{slug}/cheer", headers=h(third))
    assert len(sent["pushes"]) == count

    # Quiet hours: nothing pushed.
    await_set(db, uid, {"notifications": {}, "general": {"quiet_on": True, "quiet_start": "00:00", "quiet_end": "23:59"}})
    assert client.post("/api/push/test", headers=h(verified_user)).status_code == 200  # The test ignores quiet hours.
    assert sent["pushes"][-1][1]["title"] == "Push is on"
    count = len(sent["pushes"])
    fourth = other_member_named(client, outbox, "tobi", "tobi@example.com", "Tobi Ade")
    client.post(f"/api/shares/public/{slug}/cheer", headers=h(fourth))
    assert len(sent["pushes"]) == count

    # A device that's gone (410) is forgotten.
    await_set(db, uid, {"general": {"quiet_on": False}})
    sent["status"] = 410
    client.post("/api/push/test", headers=h(verified_user))
    assert client.get("/api/push/devices", headers=h(verified_user)).json()["devices"] == 0
    assert client.post("/api/push/test", headers=h(verified_user)).status_code == 409


def test_removing_a_device(client, verified_user, sent):
    client.post("/api/push/devices", json=DEVICE, headers=h(verified_user))
    assert client.post("/api/push/devices/remove", json={"endpoint": DEVICE["endpoint"]}, headers=h(verified_user)).json() == {"devices": 0}


def other_member_named(client, outbox, username="ngozi", email="ngozi@example.com", name="Ngozi Adeyemi"):
    from tests.conftest import bearer, register

    data = register(client, username=username, email=email, name=name)
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    return bearer(data["access_token"])


def await_set(db, user_id, values):
    import asyncio

    async def go():
        await db.user_settings.update_one({"user_id": user_id}, {"$set": values}, upsert=True)

    asyncio.run(go())


def test_habit_reminders_reach_devices(client, db, verified_user, sent):
    from tests.test_reminders import MONDAY, habit, run

    habit(client, db, verified_user, "Read 20 pages")
    client.post("/api/push/devices", json=DEVICE, headers=h(verified_user))
    run(db, MONDAY, "07:45")
    [(_, payload)] = sent["pushes"]
    assert payload["link"] == "/home" and payload["tag"] == "habit_reminder"
    assert "Read 20 pages" in payload["title"] + payload["body"]
