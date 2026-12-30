"""Live chat (Step 46): one WebSocket per open Becoming tab.

The connection only carries small signals: "a message arrived in chat X",
"they read chat X", "they're typing in chat X" and who is online. The app
then fetches the messages through the normal endpoints, so every privacy rule
in messages.py still applies. If the connection drops (the free Render server
restarts now and then), the app reconnects and checks every few seconds in
the meantime, so nothing is lost.

Online and typing are shown only between two people who both have an active
chat with each other, neither has blocked the other, and both have "Show when
I'm online" on (Settings → Privacy). Turning it off hides yours and theirs.

This keeps connections in this server's memory, which is right for one
server (all the free plan gives). More servers would need a shared channel.
"""

import asyncio
import json
import time

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from app.deps import user_from_token
from app.services.blocks import blocked_ids, is_blocked
from app.services.owned import object_id
from app.services.suspension import suspended

router = APIRouter(tags=["Live"])

AUTH_WAIT = 10  # seconds to send the sign-in token after connecting
MAX_SOCKETS = 6  # per person (tabs and devices); the oldest is closed
TYPING_GAP = 2.0  # seconds between "typing" signals passed on
MAX_TEXT = 512


class Hub:
    def __init__(self):
        self.sockets: dict = {}  # user id -> list of WebSockets, oldest first

    def online(self, user_id) -> bool:
        return bool(self.sockets.get(user_id))

    def add(self, user_id, ws: WebSocket) -> WebSocket | None:
        """Returns a socket to close if this person has too many."""
        mine = self.sockets.setdefault(user_id, [])
        mine.append(ws)
        return mine.pop(0) if len(mine) > MAX_SOCKETS else None

    def remove(self, user_id, ws: WebSocket) -> bool:
        """True when that was their last connection."""
        mine = self.sockets.get(user_id, [])
        if ws in mine:
            mine.remove(ws)
        if not mine:
            self.sockets.pop(user_id, None)
            return True
        return False

    async def send(self, user_id, event: dict) -> None:
        text = json.dumps(event)
        for ws in list(self.sockets.get(user_id, [])):
            try:
                await ws.send_text(text)
            except Exception:  # A closed tab; its own loop cleans up.
                pass


hub = Hub()


async def shows_online(db, user_id) -> bool:
    saved = await db.user_settings.find_one({"user_id": user_id}) or {}
    return (saved.get("privacy") or {}).get("show_online", True) is not False


async def contacts(db, user_id) -> set:
    """People who may see this member online (and the other way round):
    an active chat on both sides, no block, both sharing their status."""
    if not await shows_online(db, user_id):
        return set()
    mine = [r async for r in db.conversation_members.find({"user_id": user_id, "status": "active"})]
    if not mine:
        return set()
    theirs = db.conversation_members.find({"conversation_id": {"$in": [r["conversation_id"] for r in mine]}, "status": "active"})
    people = {r["user_id"] async for r in theirs if r["user_id"] != user_id}
    people -= await blocked_ids(db, user_id)
    return {p for p in people if await shows_online(db, p)}


async def _snapshot(db, user_id) -> None:
    """Tells this member which of their contacts are online right now."""
    online = [str(p) for p in await contacts(db, user_id) if hub.online(p)]
    await hub.send(user_id, {"type": "online", "ids": online})


async def _announce(db, user_id, online: bool) -> None:
    for person in await contacts(db, user_id):
        if hub.online(person):
            await hub.send(person, {"type": "presence", "id": str(user_id), "online": online})


async def refresh_presence(db, user_id) -> None:
    """After "Show when I'm online" changes or a block: everyone affected
    gets a fresh list."""
    if not hub.online(user_id):
        return
    await _snapshot(db, user_id)
    people = {r["other_id"] async for r in db.conversation_members.find({"user_id": user_id})}
    for person in people:
        if hub.online(person):
            await _snapshot(db, person)


# Called from messages.py ------------------------------------------------------


async def chat_changed(user_ids, conversation_id, kind: str = "message") -> None:
    """ "message": something new in the chat (open chats fetch it).
    "inbox": the inbox row is saved (lists and the message icon refresh).
    "read": the other person has read it (for the "Read" line)."""
    for uid in user_ids:
        await hub.send(uid, {"type": kind, "conversation_id": str(conversation_id)})


async def _typing(db, user: dict, conversation_id: str) -> None:
    try:
        cid = object_id(conversation_id, "conversation")
    except HTTPException:
        return
    convo = await db.conversations.find_one({"_id": cid, "member_ids": user["_id"]})
    if not convo:
        return
    other = next((m for m in convo["member_ids"] if m != user["_id"]), None)
    if other is None or not hub.online(other):
        return
    rows = [r async for r in db.conversation_members.find({"conversation_id": cid})]
    if len(rows) != 2 or any(r.get("status") != "active" for r in rows):
        return
    if await is_blocked(db, user["_id"], other):
        return
    if not await shows_online(db, user["_id"]) or not await shows_online(db, other):
        return
    await hub.send(other, {"type": "typing", "conversation_id": conversation_id})


@router.websocket("/api/live")
async def live(ws: WebSocket):
    await ws.accept()
    db = ws.app.state.db
    try:
        first = json.loads(await asyncio.wait_for(ws.receive_text(), AUTH_WAIT))
        user = await user_from_token(db, str(first.get("token") or "").strip())
    except (asyncio.TimeoutError, ValueError, AttributeError, HTTPException, WebSocketDisconnect):
        await _close(ws, 4401)
        return
    if not user.get("email_verified") or suspended(user):
        await _close(ws, 4403)
        return

    uid = user["_id"]
    was_online = hub.online(uid)
    extra = hub.add(uid, ws)
    if extra is not None:
        await _close(extra, 4000)
    await ws.send_text(json.dumps({"type": "ready"}))
    await _snapshot(db, uid)
    if not was_online:
        await _announce(db, uid, True)

    last_typing = 0.0
    try:
        while True:
            text = await ws.receive_text()
            if len(text) > MAX_TEXT:
                continue
            try:
                event = json.loads(text)
            except ValueError:
                continue
            if not isinstance(event, dict):
                continue
            if event.get("type") == "ping":
                await ws.send_text('{"type":"pong"}')
            elif event.get("type") == "typing" and isinstance(event.get("conversation_id"), str):
                now = time.monotonic()
                if now - last_typing >= TYPING_GAP:
                    last_typing = now
                    await _typing(db, user, event["conversation_id"])
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        if hub.remove(uid, ws):
            await _announce(db, uid, False)


async def _close(ws: WebSocket, code: int) -> None:
    try:
        await ws.close(code=code)
    except Exception:
        pass
