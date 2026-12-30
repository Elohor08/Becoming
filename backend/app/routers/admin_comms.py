"""Campaigns, announcements and the communication centre (Step 24:
AdminCampaignNew.html, AdminCampaignResults.html, AdminComms.html).

- Campaigns (follow-ups) and announcements go to a group, written once with
  fill-ins ({first_name} and friends), sent by services/campaigns.py.
- An individual message goes to one member as a direct message from the
  admin, in Messages, so they can reply.
- Templates: six starters, plus any an admin saves.
- Results: sent, opened or seen, came back within 7 days, took a step,
  unsubscribed, by day and by channel. No message content from members is
  ever read; results come from dates and counts.

Members' side (member_router): opening a team message (Today card,
notification or the email's button) and the card on Today.
"""

import asyncio
import csv
import io
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field, field_validator

from app.deps import CurrentUser
from app.services import admin_access as access
from app.services import ai, audiences, audit
from app.services import campaigns as engine
from app.services import rules as platform
from app.services.admin_stats import active_days, distinct, refresh_states
from app.services.blocks import is_blocked
from app.services.owned import object_id

router = APIRouter(prefix="/api/admin", tags=["Admin"])
member_router = APIRouter(prefix="/api/team-messages", tags=["Notifications"])

MAX_PICKED = 5000
SKIP_LABELS = {
    "opted_out": "Opted out of follow-ups",
    "recent": "Messaged in the last 3 days",
    "limit": "Reached the weekly message limit",
    "came_back": "Came back before their turn",
    "no_channel": "No channel on",
    "unavailable": "Account unavailable",
    "duplicate": "Already sent",
}
KIND_LABELS = {"campaign": "Campaign", "announcement": "Announcement", "individual": "Individual", "programme": "Programme"}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def _all(cursor) -> list:
    return [doc async for doc in cursor]


def _pct(part: int, whole: int) -> int | None:
    return round(part / whole * 100) if whole else None


# ---------- audiences ----------


class AudienceInput(BaseModel):
    key: str
    ref: str | None = None  # A circle, challenge or campaign id.
    user_ids: list[str] | None = Field(default=None, max_length=MAX_PICKED)  # Some of the group, picked by hand.


async def _resolve(db, data: AudienceInput) -> tuple[list[dict], dict]:
    """(members, stored audience) for a campaign's "To"."""
    allowed = set(audiences.FOLLOW_UPS) | set(audiences.OTHER)
    if data.key not in allowed:
        raise HTTPException(status_code=422, detail="Choose who to send it to.")
    ref, ref_name = None, None
    if data.key in ("circle", "challenge", "campaign_rest"):
        coll = {"circle": db.circles, "challenge": db.challenges, "campaign_rest": db.campaigns}[data.key]
        ref = object_id(data.ref, data.key.replace("_rest", ""))
        doc = await coll.find_one({"_id": ref}, {"name": 1, "title": 1})
        if not doc:
            raise HTTPException(status_code=404, detail="We couldn't find that group.")
        ref_name = doc.get("name") or doc.get("title")
    if data.key in audiences.STATE_OF or data.key == "new":
        await refresh_states(db, limit=300)  # Groups built on states use fresh ones.
    people = await audiences.members(db, data.key, ref)
    picked = None
    if data.user_ids:
        picked = {object_id(i, "member") for i in data.user_ids}
        people = [u for u in people if u["_id"] in picked]
    stored = {
        "key": data.key,
        "ref": ref,
        "label": audiences.label(data.key, ref_name),
        "picked": len(picked) if picked is not None else None,
        "user_ids": list(picked) if picked is not None else None,
    }
    return people, stored


def _audience_out(stored: dict) -> dict:
    return {"key": stored["key"], "ref": str(stored["ref"]) if stored.get("ref") else None, "label": stored["label"], "picked": stored.get("picked")}


@router.post("/campaigns/audience")
async def audience_summary(data: AudienceInput, request: Request, user: access.Engagement):
    """Who a campaign would reach, and a few members to preview it with."""
    db = request.app.state.db
    people, stored = await _resolve(db, data)
    reachable = await audiences.reach(db, people)
    preview = [u for u in people if not reachable[u["_id"]]["opted_out"]][:20]
    return {
        "audience": _audience_out(stored),
        "summary": audiences.summary(people, reachable),
        "preview_members": [{"id": str(u["_id"]), "name": u.get("name") or "Member"} for u in preview],
    }


@router.get("/comms/segments")
async def segments(request: Request, user: access.Engagement):
    """Every group a message can go to, with counts, plus circles and
    challenges to pick from."""
    db = request.app.state.db
    counts, everyone, new, thirty, circles, challenges = await asyncio.gather(
        audiences.counts(db),
        audiences.members(db, "everyone"),
        audiences.members(db, "new"),
        audiences.members(db, "thirty_days"),
        _all(db.circles.find({"archived_at": None}, {"name": 1, "member_count": 1}).sort("member_count", -1).limit(50)),
        _all(db.challenges.find({}, {"title": 1, "participant_count": 1}).sort("created_at", -1).limit(30)),
    )
    groups = [{"key": "everyone", "label": "All members", "count": len(everyone)}, {"key": "new", "label": "Newly registered", "count": len(new)}]
    described = audiences.described((await platform.load(db))["rules"])
    groups += [{"key": k, "label": v["label"], "hint": v["hint"], "count": counts[k]} for k, v in described.items()]
    groups.append({"key": "thirty_days", "label": "30 Days of Becoming", "count": len(thirty)})
    return {
        "groups": groups,
        "circles": [{"id": str(c["_id"]), "name": c["name"], "count": c.get("member_count", 0)} for c in circles],
        "challenges": [{"id": str(c["_id"]), "name": c.get("title") or "Challenge"} for c in challenges],
    }


# ---------- writing ----------


class CampaignInput(BaseModel):
    kind: Literal["campaign", "announcement"] = "campaign"
    name: str = Field(min_length=1, max_length=120)
    audience: AudienceInput
    subject: str = Field(default="", max_length=140)
    body: str = Field(default="", max_length=1200)
    button: str = Field(default="Open Becoming", max_length=40)
    target: Literal["today", "journeys", "habits", "community", "thirty_days", "showing_up", "onboarding", "messages"] = "today"
    template: str | None = Field(default=None, max_length=40)
    in_app: bool = True
    email: bool = True
    send_mode: Literal["now", "at"] = "at"
    send_date: str | None = None
    send_time: Literal["07:30", "10:00", "12:00", "18:00", "20:00"] = "07:30"
    stop_when: Literal["back", "never"] = "never"

    @field_validator("name", "subject", "body", "button")
    @classmethod
    def tidy(cls, value: str) -> str:
        return (value or "").strip()


def _check_ready(data: CampaignInput) -> None:
    """What a campaign needs before it can be scheduled (a draft needs less)."""
    if not data.subject or not data.body:
        raise HTTPException(status_code=422, detail="Add a subject and a message first.")
    if not data.in_app and not data.email:
        raise HTTPException(status_code=422, detail="Turn on at least one channel.")
    if data.send_mode == "at":
        try:
            day = date.fromisoformat(data.send_date or "")
        except ValueError:
            raise HTTPException(status_code=422, detail="Choose a day to send it.") from None
        today = _now().date()
        if day < today - timedelta(days=1) or day > today + timedelta(days=60):
            raise HTTPException(status_code=422, detail="Choose a day in the next 60 days.")


def _check_tokens(data: CampaignInput) -> None:
    bad = engine.unknown_tokens(data.subject, data.body)
    if bad:
        raise HTTPException(status_code=422, detail=f"{{{bad[0]}}} isn't a fill-in we know. Use {{first_name}}, {{journey_name}}, {{next_milestone}} or {{circle_name}}.")


async def _schedule(db, campaign: dict, people: list[dict], now: datetime) -> int:
    """Makes one waiting delivery per member. Returns how many."""
    await db.campaign_deliveries.delete_many({"campaign_id": campaign["_id"], "status": "waiting"})
    docs = [{"campaign_id": campaign["_id"], "user_id": u["_id"], "status": "waiting", "created_at": now} for u in people]
    if docs:
        await db.campaign_deliveries.insert_many(docs)
    return len(docs)


def _campaign_doc(data: CampaignInput, stored: dict) -> dict:
    return {
        "kind": data.kind,
        "name": data.name,
        "audience": stored,
        "subject": data.subject,
        "body": data.body,
        "button": data.button or "Open Becoming",
        "target": data.target,
        "template": data.template,
        "channels": {"in_app": data.in_app, "email": data.email},
        "send_mode": data.send_mode,
        "send_date": data.send_date if data.send_mode == "at" else None,
        "send_time": data.send_time,
        "stop_when": data.stop_when if data.audience.key in engine.QUIET_GROUPS else "never",
    }


async def _save(db, data: CampaignInput, user: dict, action: Literal["draft", "schedule"], existing: dict | None = None) -> dict:
    _check_tokens(data)
    if action == "schedule":
        _check_ready(data)
    people, stored = await _resolve(db, data.audience)
    if action == "schedule" and not people:
        raise HTTPException(status_code=422, detail="Nobody is in this group right now.")
    now = _now()
    doc = _campaign_doc(data, stored)
    doc["updated_at"] = now
    if existing:
        await db.campaigns.update_one({"_id": existing["_id"]}, {"$set": doc})
        campaign = {**existing, **doc}
    else:
        doc.update({"status": "draft", "created_by": user["_id"], "created_by_name": user.get("name"), "created_at": now})
        doc["_id"] = (await db.campaigns.insert_one(doc)).inserted_id
        campaign = doc
    if action == "schedule":
        count = await _schedule(db, campaign, people, now)
        await db.campaigns.update_one({"_id": campaign["_id"]}, {"$set": {"status": "scheduled", "scheduled_at": now, "group_size": count}})
        campaign.update({"status": "scheduled", "scheduled_at": now, "group_size": count})
        what = "announcement" if data.kind == "announcement" else "campaign"
        await audit.record(
            db, user, user["admin_role"], f"{'Sent' if data.send_mode == 'now' else 'Scheduled'} {what}",
            target_type="Message", target_id=campaign["_id"], target_label=f"{data.name} · {stored['label']} ({count})",
        )
        if data.send_mode == "now":
            await engine.run_due(db, now, campaign_id=campaign["_id"], limit=engine.SEND_NOW_LIMIT)
    return campaign


def _campaign_out(c: dict) -> dict:
    return {
        "id": str(c["_id"]),
        "kind": c["kind"],
        "status": c["status"],
        "name": c.get("name"),
        "audience": _audience_out(c["audience"]) if c.get("audience") else None,
        "subject": c.get("subject"),
        "body": c.get("body"),
        "button": c.get("button"),
        "target": c.get("target"),
        "template": c.get("template"),
        "in_app": c.get("channels", {}).get("in_app", True),
        "email": c.get("channels", {}).get("email", True),
        "send_mode": c.get("send_mode"),
        "send_date": c.get("send_date"),
        "send_time": c.get("send_time"),
        "stop_when": c.get("stop_when", "never"),
        "group_size": c.get("group_size"),
        "created_by": c.get("created_by_name"),
        "created_at": _aware(c.get("created_at")),
        "started_at": _aware(c.get("started_at")),
        "finished_at": _aware(c.get("finished_at")),
    }


class SaveInput(CampaignInput):
    action: Literal["draft", "schedule"] = "draft"


@router.post("/campaigns", status_code=201)
async def create_campaign(data: SaveInput, request: Request, user: access.Engagement):
    campaign = await _save(request.app.state.db, data, user, data.action)
    return _campaign_out(await request.app.state.db.campaigns.find_one({"_id": campaign["_id"]}))


async def _campaign(db, campaign_id: str) -> dict:
    c = await db.campaigns.find_one({"_id": object_id(campaign_id, "campaign"), "kind": {"$in": ["campaign", "announcement"]}})
    if not c:
        raise HTTPException(status_code=404, detail="We couldn't find that campaign.")
    return c


@router.get("/campaigns/{campaign_id}")
async def get_campaign(campaign_id: str, request: Request, user: access.Engagement):
    return _campaign_out(await _campaign(request.app.state.db, campaign_id))


@router.put("/campaigns/{campaign_id}")
async def update_campaign(campaign_id: str, data: SaveInput, request: Request, user: access.Engagement):
    db = request.app.state.db
    existing = await _campaign(db, campaign_id)
    if existing["status"] not in ("draft", "scheduled"):
        raise HTTPException(status_code=409, detail="This campaign has started sending, so it can't be changed. Duplicate it instead.")
    campaign = await _save(db, data, user, data.action, existing)
    return _campaign_out(await db.campaigns.find_one({"_id": campaign["_id"]}))


@router.post("/campaigns/{campaign_id}/cancel")
async def cancel_campaign(campaign_id: str, request: Request, user: access.Engagement):
    db = request.app.state.db
    c = await _campaign(db, campaign_id)
    if c["status"] not in ("scheduled", "sending"):
        raise HTTPException(status_code=409, detail="Only a scheduled campaign can be cancelled.")
    await db.campaign_deliveries.delete_many({"campaign_id": c["_id"], "status": "waiting"})
    sent = await db.campaign_deliveries.count_documents({"campaign_id": c["_id"], "status": "sent"})
    status = "done" if sent else "draft"
    await db.campaigns.update_one({"_id": c["_id"]}, {"$set": {"status": status, "cancelled_at": _now()}})
    await audit.record(db, user, user["admin_role"], "Cancelled campaign", target_type="Message", target_id=c["_id"], target_label=c.get("name"))
    return {"status": status}


@router.post("/campaigns/{campaign_id}/duplicate", status_code=201)
async def duplicate_campaign(campaign_id: str, request: Request, user: access.Engagement):
    db = request.app.state.db
    c = await _campaign(db, campaign_id)
    now = _now()
    copy = {k: c.get(k) for k in ("kind", "audience", "subject", "body", "button", "target", "template", "channels", "send_mode", "send_time", "stop_when")}
    copy.update({"name": f"{c.get('name')} (copy)"[:120], "status": "draft", "send_date": None, "created_by": user["_id"], "created_by_name": user.get("name"), "created_at": now, "updated_at": now})
    copy["_id"] = (await db.campaigns.insert_one(copy)).inserted_id
    return _campaign_out(copy)


class PreviewInput(BaseModel):
    subject: str = Field(default="", max_length=140)
    body: str = Field(default="", max_length=1200)
    user_id: str | None = None


@router.post("/campaigns/preview")
async def preview(data: PreviewInput, request: Request, user: access.Engagement):
    """The message as one member would see it."""
    db = request.app.state.db
    member = await db.users.find_one({"_id": object_id(data.user_id, "member")}) if data.user_id else user
    if not member:
        raise HTTPException(status_code=404, detail="We couldn't find that member.")
    ctx = await engine.context(db, member)
    return {"name": member.get("name") or "Member", "subject": engine.fill(data.subject, ctx), "body": engine.fill(data.body, ctx)}


class TestInput(BaseModel):
    subject: str = Field(min_length=1, max_length=140)
    body: str = Field(min_length=1, max_length=1200)
    button: str = Field(default="Open Becoming", max_length=40)
    target: Literal["today", "journeys", "habits", "community", "thirty_days", "showing_up", "onboarding", "messages"] = "today"


@router.post("/campaigns/test")
async def send_test(data: TestInput, request: Request, user: access.Engagement):
    """Sends the message to yourself, filled in with your own details, in the
    app and by email. Not counted in any results."""
    import html

    from app.config import settings
    from app.services.email import _layout, send_email  # The same look as every other email.

    db = request.app.state.db
    ctx = await engine.context(db, user)
    subject, body = engine.fill(data.subject, ctx), engine.fill(data.body, ctx)
    path = engine.TARGETS[data.target][0]
    await db.notifications.insert_one(
        {
            "user_id": user["_id"], "kind": "team_message", "tab": "you", "group": None, "actor_ids": [], "count": 1, "read": False,
            "link": path, "created_at": _now(), "extra": {"title": f"[Test] {subject}", "body": body, "button": data.button, "test": True},
        }
    )
    link = f"{settings.FRONTEND_URL}{path}"
    page = _layout(f"[Test] {subject}", [html.escape(body)], data.button or "Open Becoming", link, "This is a test you sent yourself from the Becoming admin tools.")
    emailed = bool(user.get("email")) and await send_email(user["email"], f"[Test] {subject}", f"{body}\n\n{link}", page)
    return {"in_app": True, "email": bool(emailed)}


class DraftInput(BaseModel):
    audience_key: str
    idea: str | None = Field(default=None, max_length=300)


@router.post("/campaigns/draft-ai")
async def draft_with_ai(data: DraftInput, request: Request, user: access.Engagement):
    """Becoming AI writes a first draft. It only sees the group's description
    and the admin's idea, never anything about the members."""
    db = request.app.state.db
    group = audiences.described((await platform.load(db))["rules"]).get(data.audience_key) or {"label": audiences.OTHER.get(data.audience_key, "members"), "about": ""}
    system = (
        "You write short, warm messages from the Becoming team to members of Becoming, a personal growth app "
        "(journeys, goals, habits, journal, Growth Circles). Plain words, no guilt, no streak pressure, no exclamation marks, "
        "no emojis. 2 or 3 sentences. You may use these fill-ins exactly as written: {first_name}, {journey_name}, "
        "{next_milestone}, {circle_name}. Start the message with 'Hi {first_name},'."
    )
    prompt = f"Group: {group['label']}. {group.get('about', '')} " + (f"What the team wants to say: {data.idea}" if data.idea else "")
    schema = {
        "type": "object",
        "properties": {"subject": {"type": "string"}, "body": {"type": "string"}, "button": {"type": "string"}},
        "required": ["subject", "body", "button"],
    }
    try:
        out = await ai.generate(system, [{"role": "user", "text": prompt}], schema=schema, temperature=0.8)
    except ai.AINotConfigured:
        raise HTTPException(status_code=503, detail="Becoming AI isn't set up yet.") from None
    except ai.AIResting:
        raise HTTPException(status_code=503, detail="Becoming AI is resting for a moment. Try again in a minute.") from None
    except ai.AIError:
        raise HTTPException(status_code=502, detail="Becoming AI couldn't write a draft just now. Try again.") from None
    subject, body = str(out.get("subject", ""))[:140], str(out.get("body", ""))[:1200]
    bad = engine.unknown_tokens(subject, body)
    for token in bad:
        subject, body = subject.replace(f"{{{token}}}", ""), body.replace(f"{{{token}}}", "")
    return {"subject": subject.strip(), "body": body.strip(), "button": str(out.get("button", "Open Becoming"))[:40].strip() or "Open Becoming"}


# ---------- templates ----------


class TemplateInput(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    category: str = Field(default="Custom", max_length=40)
    subject: str = Field(min_length=1, max_length=140)
    body: str = Field(min_length=1, max_length=1200)
    button: str = Field(default="Open Becoming", max_length=40)
    target: Literal["today", "journeys", "habits", "community", "thirty_days", "showing_up", "onboarding", "messages"] = "today"


async def _templates(db) -> list[dict]:
    custom, used = await asyncio.gather(
        _all(db.message_templates.find({}).sort("created_at", -1)),
        _all(db.campaigns.find({"template": {"$ne": None}}, {"template": 1})),
    )
    counts: dict = {}
    for c in used:
        counts[c["template"]] = counts.get(c["template"], 0) + 1
    out = [{**{k: v for k, v in t.items() if k != "groups"}, "groups": t["groups"], "custom": False, "used": counts.get(t["key"], 0)} for t in engine.TEMPLATES]
    out += [
        {
            "key": str(t["_id"]), "name": t["name"], "category": t.get("category") or "Custom", "groups": [],
            "subject": t["subject"], "body": t["body"], "button": t.get("button"), "target": t.get("target", "today"),
            "custom": True, "used": counts.get(str(t["_id"]), 0),
        }
        for t in custom
    ]
    return out


@router.get("/templates")
async def list_templates(request: Request, user: access.Engagement):
    return {"templates": await _templates(request.app.state.db)}


@router.post("/templates", status_code=201)
async def save_template(data: TemplateInput, request: Request, user: access.Engagement):
    bad = engine.unknown_tokens(data.subject, data.body)
    if bad:
        raise HTTPException(status_code=422, detail=f"{{{bad[0]}}} isn't a fill-in we know.")
    db = request.app.state.db
    doc = {**data.model_dump(), "created_by": user["_id"], "created_at": _now()}
    doc["_id"] = (await db.message_templates.insert_one(doc)).inserted_id
    return {"key": str(doc["_id"]), "name": doc["name"]}


@router.delete("/templates/{template_id}", status_code=204)
async def delete_template(template_id: str, request: Request, user: access.Engagement):
    await request.app.state.db.message_templates.delete_one({"_id": object_id(template_id, "template")})


# ---------- one member ----------


class DirectInput(BaseModel):
    body: str = Field(min_length=1, max_length=2000)

    @field_validator("body")
    @classmethod
    def tidy(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Write a message first.")
        return value


@router.post("/members/{member_id}/message", status_code=201)
async def message_member(member_id: str, data: DirectInput, request: Request, user: access.Engagement):
    """A direct message from you, in Messages, so they can reply. It always
    arrives (no message request), unless they blocked you."""
    from app.routers.messages import _deliver, _key  # Avoids an import loop.

    db = request.app.state.db
    member = await db.users.find_one({"_id": object_id(member_id, "member")})
    if not member or member.get("deleted"):
        raise HTTPException(status_code=404, detail="We couldn't find that member.")
    if member["_id"] == user["_id"]:
        raise HTTPException(status_code=422, detail="You can't message yourself.")
    if await is_blocked(db, user["_id"], member["_id"]):
        raise HTTPException(status_code=403, detail="You can't message this member.")
    now = _now()
    convo = await db.conversations.find_one({"key": _key(user["_id"], member["_id"])})
    if not convo:
        convo = {"key": _key(user["_id"], member["_id"]), "member_ids": [user["_id"], member["_id"]], "created_by": user["_id"], "created_at": now, "last_at": now, "request_to": None, "from_team": True}
        convo["_id"] = (await db.conversations.insert_one(convo)).inserted_id
        for a, b in ((user["_id"], member["_id"]), (member["_id"], user["_id"])):
            await db.conversation_members.insert_one({"conversation_id": convo["_id"], "user_id": a, "other_id": b, "status": "active", "unread": 0, "last_at": now})
    else:
        # A team message always arrives, even if an earlier request was declined.
        await db.conversation_members.update_one({"conversation_id": convo["_id"], "user_id": member["_id"], "status": {"$in": ["request", "declined"]}}, {"$set": {"status": "active"}})
    msg = await _deliver(db, convo, user, "text", data.body, {})
    record = {
        "kind": "individual", "status": "done", "name": f"Message to {member.get('name') or 'a member'}",
        "audience": {"key": "one", "ref": member["_id"], "label": "1 member", "picked": 1, "user_ids": [member["_id"]]},
        "subject": None, "body": None, "conversation_id": convo["_id"], "message_id": msg["_id"],
        "created_by": user["_id"], "created_by_name": user.get("name"), "created_at": now, "started_at": now, "finished_at": now, "group_size": 1,
    }
    await db.campaigns.insert_one(record)
    await audit.record(db, user, user["admin_role"], "Messaged member", target_type="member", target_id=member["_id"], target_label=member.get("name"))
    return {"conversation_id": str(convo["_id"])}


# ---------- history and results ----------


async def _history_rows(db, docs: list[dict]) -> list[dict]:
    async def one(c: dict) -> dict:
        row = {
            "id": str(c["_id"]),
            "kind": c["kind"],
            "kind_label": KIND_LABELS.get(c["kind"], "Message"),
            "name": c.get("name"),
            "audience": c.get("audience", {}).get("label"),
            "status": c["status"],
            "at": _aware(c.get("started_at") or c.get("scheduled_at") or c.get("created_at")),
        }
        if c["kind"] == "individual":
            member_id = c["audience"]["ref"]
            seat, replied = await asyncio.gather(
                db.conversation_members.find_one({"conversation_id": c["conversation_id"], "user_id": member_id}),
                db.messages.find_one({"conversation_id": c["conversation_id"], "sender_id": member_id, "created_at": {"$gt": c["created_at"]}}),
            )
            read_at = _aware((seat or {}).get("read_at"))
            row.update({"delivered": 1, "opened": "Read" if read_at and read_at >= _aware(c["created_at"]) else "Not yet", "result": "Replied" if replied else "—"})
            return row
        sent, seen, back = await asyncio.gather(
            db.campaign_deliveries.count_documents({"campaign_id": c["_id"], "status": "sent"}),
            db.campaign_deliveries.count_documents({"campaign_id": c["_id"], "status": "sent", "seen_at": {"$ne": None}}),
            db.campaign_deliveries.count_documents({"campaign_id": c["_id"], "status": "sent", "came_back_at": {"$ne": None}}),
        )
        clicked = await db.campaign_deliveries.count_documents({"campaign_id": c["_id"], "status": "sent", "clicked_at": {"$ne": None}})
        row.update(
            {
                "delivered": sent,
                "opened": f"{_pct(seen, sent)}%" if sent else "—",
                "result": (f"{_pct(back, sent)}% came back" if c["kind"] == "campaign" else f"{_pct(clicked, sent)}% tapped") if sent else "—",
            }
        )
        return row

    return list(await asyncio.gather(*(one(c) for c in docs)))


@router.get("/comms")
async def comms(request: Request, user: access.Engagement):
    """The communication centre: what's scheduled, drafts, recent history
    and templates."""
    db = request.app.state.db
    scheduled, drafts, recent, templates, total = await asyncio.gather(
        _all(db.campaigns.find({"status": {"$in": ["scheduled", "sending"]}}).sort("created_at", 1).limit(20)),
        _all(db.campaigns.find({"status": "draft"}).sort("updated_at", -1).limit(20)),
        _all(db.campaigns.find({"status": "done"}).sort("started_at", -1).limit(8)),
        _templates(db),
        db.campaigns.count_documents({"status": "done"}),
    )
    return {
        "scheduled": [_campaign_out(c) for c in scheduled],
        "drafts": [_campaign_out(c) for c in drafts],
        "history": await _history_rows(db, recent),
        "history_total": total,
        "templates": templates,
    }


@router.get("/comms/history")
async def history(request: Request, user: access.Engagement, offset: int = 0):
    db = request.app.state.db
    docs = await _all(db.campaigns.find({"status": "done"}).sort("started_at", -1).skip(max(offset, 0)).limit(30))
    return {"rows": await _history_rows(db, docs), "total": await db.campaigns.count_documents({"status": "done"})}


async def _results(db, c: dict, now: datetime) -> dict:
    deliveries = await _all(db.campaign_deliveries.find({"campaign_id": c["_id"]}))
    sent = [d for d in deliveries if d["status"] == "sent"]
    skipped = [d for d in deliveries if d["status"] == "skipped"]
    waiting = sum(1 for d in deliveries if d["status"] == "waiting")
    ids = [d["user_id"] for d in sent]
    first = min((_aware(d["sent_at"]) for d in sent), default=None)

    stepped, still = set(), set()
    still_known = False
    if sent:
        start = first.date()
        end = min(start + timedelta(days=14), now.date())
        days = await active_days(db, start, end, ids)
        for d in sent:
            day0 = _aware(d["sent_at"]).date()
            # Activity is recorded by day. On the day of the message it counts
            # only if they came back after it; before that it was the old day.
            back_same_day = d.get("came_back_at") and _aware(d["came_back_at"]).date() == day0
            first_day = day0 if back_same_day else day0 + timedelta(days=1)
            if first_day <= end and d["user_id"] in distinct(days, first_day, min(day0 + timedelta(days=engine.CAME_BACK_DAYS), end)):
                stepped.add(d["user_id"])
            if day0 + timedelta(days=14) <= now.date():
                still_known = True
                if d["user_id"] in distinct(days, day0 + timedelta(days=8), day0 + timedelta(days=14)):
                    still.add(d["user_id"])
    settings_docs = await _all(db.user_settings.find({"user_id": {"$in": ids}, "unsubscribed_at": {"$ne": None}}, {"user_id": 1, "unsubscribed_at": 1}))
    unsub_at = {s["user_id"]: _aware(s["unsubscribed_at"]) for s in settings_docs}
    unsubscribed = sum(1 for d in sent if d.get("email") and d["user_id"] in unsub_at and _aware(d["sent_at"]) <= unsub_at[d["user_id"]] <= _aware(d["sent_at"]) + timedelta(days=7))

    seen = [d for d in sent if d.get("seen_at")]
    back = [d for d in sent if d.get("came_back_at")]
    curve = []
    for day in range(engine.CAME_BACK_DAYS + 1):
        n = sum(1 for d in back if _aware(d["came_back_at"]) <= _aware(d["sent_at"]) + timedelta(days=day))
        curve.append({"day": day, "value": _pct(n, len(sent)) or 0})

    def channel(flag: str, via: str) -> dict:
        group = [d for d in sent if d.get(flag)]
        opened = [d for d in group if d.get("seen_via") in via]
        return {"sent": len(group), "opened": len(opened), "opened_pct": _pct(len(opened), len(group)), "came_back": sum(1 for d in group if d.get("came_back_at"))}

    users = {u["_id"]: u async for u in db.users.find({"_id": {"$in": [d["user_id"] for d in deliveries][:2000]}}, {"name": 1, "username": 1, "avatar_url": 1})}

    def status_of(d: dict) -> tuple[int, str, str]:
        if d["status"] == "waiting":
            return 4, "Waiting", "Not sent yet"
        if d["status"] == "skipped":
            return 5, "Skipped", SKIP_LABELS.get(d.get("skip_reason"), "Skipped")
        if d.get("came_back_at"):
            day = (_aware(d["came_back_at"]) - _aware(d["sent_at"])).days
            extra = " · took a step" if d["user_id"] in stepped else ""
            when = "the same day" if day <= 0 else ("the next day" if day == 1 else f"after {day} days")
            return 0, "Came back", f"Came back {when}{extra}"
        if d.get("seen_at"):
            return 1, "Opened", ("Tapped the button" if d.get("clicked_at") else "Saw it") + " · not back yet"
        return 2, "Delivered", "Delivered · not opened"

    members = sorted(deliveries, key=lambda d: status_of(d)[0])
    previous = await _all(
        db.campaigns.find({"kind": "campaign", "status": "done", "_id": {"$ne": c["_id"]}, "started_at": {"$lt": c.get("started_at") or now}}).sort("started_at", -1).limit(1)
    )
    change = None
    if previous and c["kind"] == "campaign" and sent:
        p = previous[0]
        p_sent, p_back = await asyncio.gather(
            db.campaign_deliveries.count_documents({"campaign_id": p["_id"], "status": "sent"}),
            db.campaign_deliveries.count_documents({"campaign_id": p["_id"], "status": "sent", "came_back_at": {"$ne": None}}),
        )
        if p_sent:
            change = _pct(len(back), len(sent)) - _pct(p_back, p_sent)

    skip_counts: dict = {}
    for d in skipped:
        skip_counts[d.get("skip_reason")] = skip_counts.get(d.get("skip_reason"), 0) + 1

    return {
        "campaign": _campaign_out(c),
        "group": len(deliveries),
        "waiting": waiting,
        "sent": len(sent),
        "seen": len(seen),
        "seen_pct": _pct(len(seen), len(sent)),
        "clicked": sum(1 for d in sent if d.get("clicked_at")),
        "came_back": len(back),
        "came_back_pct": _pct(len(back), len(sent)),
        "came_back_change": change,
        "stepped": len(stepped),
        "stepped_pct": _pct(len(stepped), len(sent)),
        "still_active": len(still) if still_known else None,
        "still_active_pct": _pct(len(still), len(sent)) if still_known else None,
        "unsubscribed": unsubscribed,
        "not_back": len(sent) - len(back),
        "curve": curve,
        "channels": {"in_app": channel("in_app", ("app", "card")), "email": channel("email", ("email",))},
        "skipped": [{"reason": SKIP_LABELS.get(k, k), "count": v} for k, v in sorted(skip_counts.items(), key=lambda kv: -kv[1])],
        "members": [
            {
                "id": str(d["user_id"]),
                "name": users.get(d["user_id"], {}).get("name") or "Member",
                "avatar_url": users.get(d["user_id"], {}).get("avatar_url"),
                "status": status_of(d)[1],
                "detail": status_of(d)[2],
            }
            for d in members[:50]
        ],
    }


@router.get("/campaigns/{campaign_id}/results")
async def campaign_results(campaign_id: str, request: Request, user: access.Engagement):
    db = request.app.state.db
    return await _results(db, await _campaign(db, campaign_id), _now())


@router.get("/campaigns/{campaign_id}/results.csv")
async def campaign_csv(campaign_id: str, request: Request, user: access.Engagement):
    """Each member's result. Names and usernames only: never emails."""
    db = request.app.state.db
    c = await _campaign(db, campaign_id)
    deliveries = await _all(db.campaign_deliveries.find({"campaign_id": c["_id"]}))
    users = {u["_id"]: u async for u in db.users.find({"_id": {"$in": [d["user_id"] for d in deliveries]}}, {"name": 1, "username": 1})}
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["Name", "Username", "Status", "Skipped because", "Sent", "In-app", "Email", "Opened or seen", "Tapped the button", "Came back"])

    def when(value) -> str:
        return _aware(value).strftime("%Y-%m-%d %H:%M") if value else ""

    for d in deliveries:
        u = users.get(d["user_id"], {})
        writer.writerow(
            [
                u.get("name") or "Member", u.get("username") or "", d["status"], SKIP_LABELS.get(d.get("skip_reason"), "") if d["status"] == "skipped" else "",
                when(d.get("sent_at")), "yes" if d.get("in_app") else "", "yes" if d.get("email") else "",
                when(d.get("seen_at")), when(d.get("clicked_at")), when(d.get("came_back_at")),
            ]
        )
    await audit.record(db, user, user["admin_role"], "Exported campaign results", target_type="Message", target_id=c["_id"], target_label=c.get("name"))
    name = "".join(ch if ch.isalnum() else "-" for ch in (c.get("name") or "campaign").lower())[:40]
    return StreamingResponse(iter([out.getvalue()]), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="becoming-{name}.csv"'})


# ---------- the member's side ----------


class OpenInput(BaseModel):
    via: Literal["app", "card", "email"] = "app"
    clicked: bool = False


@member_router.post("/{delivery_id}/open")
async def open_message(delivery_id: str, data: OpenInput, request: Request, user: CurrentUser):
    """Notes that a team message was seen (and its button tapped)."""
    db = request.app.state.db
    d = await db.campaign_deliveries.find_one({"_id": object_id(delivery_id, "message"), "user_id": user["_id"], "status": "sent"})
    if not d:
        return {"ok": False}
    now = _now()
    changes: dict = {}
    if not d.get("seen_at"):
        changes.update({"seen_at": now, "seen_via": data.via})
    if data.clicked and not d.get("clicked_at"):
        changes["clicked_at"] = now
    if data.clicked and not d.get("came_back_at") and now - _aware(d["sent_at"]) <= timedelta(days=engine.CAME_BACK_DAYS):
        changes["came_back_at"] = now
    if changes:
        await db.campaign_deliveries.update_one({"_id": d["_id"]}, {"$set": changes})
    await db.notifications.update_many({"user_id": user["_id"], "kind": "team_message", "extra.delivery_id": delivery_id}, {"$set": {"read": True}})
    return {"ok": True}


@member_router.get("/latest")
async def latest_message(request: Request, user: CurrentUser):
    """The newest team message from the last 7 days, for the card on Today,
    unless it was dismissed."""
    db = request.app.state.db
    docs = await _all(
        db.campaign_deliveries.find({"user_id": user["_id"], "status": "sent", "in_app": True, "dismissed_at": None, "sent_at": {"$gte": _now() - timedelta(days=7)}}).sort("sent_at", -1).limit(1)
    )
    if not docs:
        return {"message": None}
    d = docs[0]
    c = await db.campaigns.find_one({"_id": d["campaign_id"]}, {"button": 1})
    return {"message": {"id": str(d["_id"]), "title": d.get("title"), "body": d.get("body"), "button": (c or {}).get("button") or "Open Becoming", "link": d.get("link")}}


@member_router.post("/{delivery_id}/dismiss")
async def dismiss_message(delivery_id: str, request: Request, user: CurrentUser):
    db = request.app.state.db
    await db.campaign_deliveries.update_one({"_id": object_id(delivery_id, "message"), "user_id": user["_id"]}, {"$set": {"dismissed_at": _now()}})
    return {"ok": True}

