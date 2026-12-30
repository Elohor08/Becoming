"""Step 46: live chat (instant messages, "typing…", online dots)."""

import pytest
from starlette.websockets import WebSocketDisconnect

from app.routers.live import hub
from tests.test_community import third_member
from tests.test_journeys import h, other_member
from tests.test_messages import follow, start


def token(auth):
    return auth["Authorization"].split(" ", 1)[1]


def connect(client, auth):
    ws = client.websocket_connect("/api/live").__enter__()
    ws.send_json({"token": token(auth)})
    assert ws.receive_json() == {"type": "ready"}
    return ws


def settle(ws):
    """Ping until the pong: anything sent before it arrives first."""
    ws.send_json({"type": "ping"})
    seen = []
    while (event := ws.receive_json())["type"] != "pong":
        seen.append(event)
    return seen


def chat(client, adaeze, tunde):
    """An active chat on both sides: Adaeze follows Tunde, he writes, she opens it."""
    follow(client, adaeze, "tunde")
    cid = start(client, tunde, "adaeze", "Hi Adaeze").json()["conversation_id"]
    client.get(f"/api/messages/conversations/{cid}", headers=h(adaeze))
    return cid


def show_online(client, auth, on):
    current = client.get("/api/settings", headers=h(auth)).json()["privacy"]
    saved = client.put("/api/settings", json={"privacy": {**current, "show_online": on}}, headers=h(auth))
    assert saved.status_code == 200, saved.text
    assert saved.json()["privacy"]["show_online"] is on


@pytest.fixture(autouse=True)
def empty_hub():
    hub.sockets.clear()
    yield
    hub.sockets.clear()


def test_messages_reads_typing_and_online_arrive_live(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    with client:
        cid = chat(client, verified_user, tunde)
        a = connect(client, verified_user)
        assert a.receive_json() == {"type": "online", "ids": []}
        t = connect(client, tunde)
        adaeze_id = client.get("/auth/me", headers=h(verified_user)).json()["id"]
        tunde_id = client.get("/auth/me", headers=h(tunde)).json()["id"]
        assert t.receive_json() == {"type": "online", "ids": [adaeze_id]}
        settle(t)
        assert settle(a) == [{"type": "presence", "id": tunde_id, "online": True}]

        # A message reaches Adaeze straight away (and Tunde's other tabs).
        client.post(f"/api/messages/conversations/{cid}/messages", json={"body": "Done my run"}, headers=h(tunde))
        news = [{"type": "message", "conversation_id": cid}, {"type": "inbox", "conversation_id": cid}]
        assert settle(a) == news
        assert settle(t) == news

        # She reads it: Tunde hears, so "Seen" can update.
        client.get(f"/api/messages/conversations/{cid}", headers=h(verified_user))
        assert settle(t) == [{"type": "read", "conversation_id": cid}]

        # Typing is passed on, but not too often.
        t.send_json({"type": "typing", "conversation_id": cid})
        t.send_json({"type": "typing", "conversation_id": cid})
        settle(t)
        assert settle(a) == [{"type": "typing", "conversation_id": cid}]

        # Tunde closes Becoming: his dot goes.
        t.__exit__(None, None, None)
        assert a.receive_json() == {"type": "presence", "id": tunde_id, "online": False}
        a.__exit__(None, None, None)
    assert hub.sockets == {}


def test_online_and_typing_stay_private(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    with client:
        cid = chat(client, verified_user, tunde)
        # Ngozi sent Adaeze a request she hasn't accepted: no dots either way.
        start(client, ngozi, "adaeze", "Hello!")
        a = connect(client, verified_user)
        settle(a)
        n = connect(client, ngozi)
        assert n.receive_json() == {"type": "online", "ids": []}
        settle(n)
        assert settle(a) == []

        # Adaeze turns "Show when I'm online" off: Tunde never sees her, she
        # sees nobody, and typing isn't passed on either way.
        show_online(client, verified_user, False)
        assert settle(a) == [{"type": "online", "ids": []}]
        t = connect(client, tunde)
        assert t.receive_json() == {"type": "online", "ids": []}
        settle(t)
        assert settle(a) == []
        t.send_json({"type": "typing", "conversation_id": cid})
        settle(t)
        assert settle(a) == []

        # Back on: both see each other again.
        show_online(client, verified_user, True)
        tunde_id = client.get("/auth/me", headers=h(tunde)).json()["id"]
        adaeze_id = client.get("/auth/me", headers=h(verified_user)).json()["id"]
        assert settle(a) == [{"type": "online", "ids": [tunde_id]}]
        assert settle(t) == [{"type": "online", "ids": [adaeze_id]}]

        # A block ends it, and typing too.
        assert client.post("/api/people/tunde/block", headers=h(verified_user)).status_code == 204
        assert settle(a) == [{"type": "online", "ids": []}]
        assert settle(t) == [{"type": "online", "ids": []}]
        t.send_json({"type": "typing", "conversation_id": cid})
        settle(t)
        assert settle(a) == []
        for ws in (a, n, t):
            ws.__exit__(None, None, None)


def test_live_needs_a_real_sign_in(client, verified_user):
    with client:
        with client.websocket_connect("/api/live") as ws:
            ws.send_json({"token": "not-a-token"})
            with pytest.raises(WebSocketDisconnect) as closed:
                ws.receive_json()
            assert closed.value.code == 4401
        assert hub.sockets == {}
