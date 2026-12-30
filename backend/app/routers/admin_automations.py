"""Automations, engagement state rules and message limits (Step 25:
AdminAutomations.html, AdminAutomationEdit.html). Super admins only.

The sending lives in services/automations.py and services/reminders.py;
the rules and limits in services/rules.py. Every change is written to the
audit log.
"""

from datetime import datetime, timedelta, timezone
from typing import Literal

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, Field

from app.services import admin_access as access
from app.services import audit
from app.services import automations as auto
from app.services import rules as platform
from app.services.campaigns import TARGETS
from app.services.owned import object_id

router = APIRouter(prefix="/api/admin", tags=["Admin"])

Target = Literal["today", "journeys", "habits", "community", "thirty_days", "showing_up", "onboarding", "messages"]
# A follow-up group from Step 24 -> the trigger that finds the same people.
FROM_GROUP = {"gone_quiet": ("away", "active"), "inactive": ("away", "inactive"), "onboarding_incomplete": ("onboarding", "onboarding"), "no_journey": ("no_journey", None)}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _channels_text(a: dict) -> str:
    names = [n for k, n in (("in_app", "In-app"), ("email", "Email")) if a["channels"].get(k)]
    return ", ".join(names) or "—"


def _every_text(every: int | None, a: dict) -> str:
    if a["trigger"] == "habits":
        return "At most once every 28 days"
    if a["trigger"] in ("returned", "monthly"):
        return "Each time"
    if every is None:
        return "Each time it applies"
    return "Only once" if every == 0 else f"At most once every {every} days"


def _row(a: dict, rules: dict, stats: dict) -> dict:
    return {
        "key": a["key"],
        "name": a["name"],
        "builtin": a["builtin"],
        "when": auto.when_text(a, rules),
        "timing": auto._days_text(a["days"], a["trigger"]),
        "channels": _channels_text(a),
        "sent": stats["sent"],
        "result": stats["result"] if a["on"] or stats["sent"] else None,
        "on": a["on"],
        "paused_by_name": None if a["on"] else a.get("paused_by_name"),
        "paused_at": None if a["on"] else a.get("paused_at"),
    }


@router.get("/automations")
async def list_automations(request: Request, user: access.Engagement):
    import asyncio

    db = request.app.state.db
    saved = await platform.load(db)
    every = await auto.load_all(db)
    stats = await asyncio.gather(*(auto.results(db, a) for a in every))
    rows = [_row(a, saved["rules"], s) for a, s in zip(every, stats)]
    return {
        "automations": rows,
        "running": sum(1 for a in every if a["on"]),
        "total": len(every),
        "rules": saved["rules"],
        "rule_limits": {k: list(v) for k, v in platform.RULE_LIMITS.items()},
        "limits": saved["limits"],
        "updated_by_name": saved.get("updated_by_name"),
        "updated_at": saved.get("updated_at"),
    }


def _out(a: dict, rules: dict, limits: dict, stats: dict, names: dict) -> dict:
    return {
        "key": a["key"],
        "name": a["name"],
        "builtin": a["builtin"],
        "fixed": a["fixed"],
        "trigger": a["trigger"],
        "trigger_label": auto.TRIGGERS.get(a["trigger"], {}).get("label"),
        "unit": auto.TRIGGERS.get(a["trigger"], {}).get("unit") or ("habit days of 28" if a["trigger"] == "habits" else None),
        "days": a["days"],
        "about": a["about"],
        "when": auto.when_text(a, rules),
        "timing": auto._days_text(a["days"], a["trigger"]),
        "channels": a["channels"],
        "title": a["title"] or a["default_title"] or "",
        "body": a["body"] or a["default_body"] or "",
        "own_words": bool(a["title"] or a["body"]),
        "button": a["button"] or "",
        "target": a["target"],
        "every_days": a["every_days"],
        "every_text": _every_text(a["every_days"], a),
        "on": a["on"],
        "on_since": a.get("on_since") or a.get("created_at"),
        "paused_at": a.get("paused_at"),
        "paused_by_name": a.get("paused_by_name"),
        "next": {"key": a["next"], "name": names.get(a["next"]), "days": names.get(f"{a['next']}:days")} if a.get("next") else None,
        "stops_when_back": a["trigger"] in ("away", "circle", "first_step", "onboarding", "no_journey"),
        "limits": limits,
        "results": stats,
    }


async def _one(db, key: str) -> dict:
    a = await auto.get(db, key)
    if not a:
        raise HTTPException(status_code=404, detail="We couldn't find that automation.")
    return a


async def _detail(db, a: dict) -> dict:
    saved = await platform.load(db)
    every = await auto.load_all(db)
    names = {x["key"]: x["name"] for x in every} | {f"{x['key']}:days": x["days"] for x in every}
    return _out(a, saved["rules"], saved["limits"], await auto.results(db, a), names)


@router.get("/automations/options")
async def options(request: Request, user: access.Engagement):
    """What a new automation can be built from."""
    return {
        "triggers": [{"key": k, **v} for k, v in auto.TRIGGERS.items()],
        "every": auto.EVERY,
        "tokens": [t for t in auto.TOKENS_ALL if t not in ("month",)],
        "targets": [{"key": k, "label": v[1]} for k, v in TARGETS.items()],
        "limits": (await platform.load(request.app.state.db))["limits"],
    }


@router.get("/automations/{key}")
async def get_automation(key: str, request: Request, user: access.Engagement):
    db = request.app.state.db
    return await _detail(db, await _one(db, key))


class AutomationInput(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    trigger: str | None = None  # Own automations only; built-ins keep theirs.
    days: list[int] = Field(default_factory=list, max_length=3)
    title: str = Field(default="", max_length=140)
    body: str = Field(default="", max_length=600)
    button: str = Field(default="", max_length=40)
    target: Target | None = None
    in_app: bool = True
    email: bool = True
    every_days: int | None = None
    on: bool | None = None


def _clean(a: dict, data: AutomationInput) -> dict:
    """The fields to store, checked. Raises 422 with a plain sentence."""
    trigger = a["trigger"]
    changes: dict = {"name": data.name.strip()}
    if not auto.slug_ok(changes["name"]):
        raise HTTPException(status_code=422, detail="Give it a name.")
    if trigger in auto.TRIGGERS or trigger == "habits":
        days = sorted(set(data.days))
        top = auto.TRIGGERS[trigger]["max"] if trigger in auto.TRIGGERS else 28
        low = 7 if trigger == "habits" else 0
        if not days or any(not low <= d <= top for d in days):
            raise HTTPException(status_code=422, detail=f"Pick days from {low} to {top}.")
        if trigger == "habits":
            days = days[:1]
        changes["days"] = days
    if not a["fixed"]:
        title, body = data.title.strip(), data.body.strip()
        if not a["builtin"] and (not title or not body):
            raise HTTPException(status_code=422, detail="Write a title and a message.")
        bad = auto.unknown_tokens(title) + auto.unknown_tokens(body)
        if bad:
            raise HTTPException(status_code=422, detail=f"Unknown fill-in: {{{bad[0]}}}.")
        # Keeping the built-in's words exactly means "use the built-in's".
        changes["title"] = None if title == (a.get("default_title") or "") else title or None
        changes["body"] = None if body == (a.get("default_body") or "") else body or None
        changes["button"] = data.button.strip() or None
        changes["target"] = data.target
        if not (data.in_app or data.email):
            raise HTTPException(status_code=422, detail="Pick at least one channel.")
        changes["channels"] = {"in_app": data.in_app, "email": data.email}
    if trigger not in ("returned", "monthly", "habits"):
        if data.every_days not in auto.EVERY:
            raise HTTPException(status_code=422, detail="Pick how often one member can get this.")
        changes["every_days"] = data.every_days
    return changes


def _switch(on: bool, user: dict, now: datetime) -> dict:
    if on:
        return {"on": True, "on_since": now, "paused_at": None, "paused_by_name": None}
    return {"on": False, "paused_at": now, "paused_by_name": user.get("name")}


@router.put("/automations/{key}")
async def update_automation(key: str, data: AutomationInput, request: Request, user: access.Engagement):
    db = request.app.state.db
    a = await _one(db, key)
    now = _now()
    changes = _clean(a, data) | {"updated_at": now, "updated_by_name": user.get("name")}
    if data.on is not None and data.on != a["on"]:
        changes |= _switch(data.on, user, now)
    await db.automations.update_one({"_id": key}, {"$set": changes}, upsert=True)
    await audit.record(db, user, user["admin_role"], "Edited automation", target_type="Automation", target_id=key, target_label=changes["name"])
    return await _detail(db, await _one(db, key))


class SwitchInput(BaseModel):
    on: bool


@router.put("/automations/{key}/on")
async def switch_automation(key: str, data: SwitchInput, request: Request, user: access.Engagement):
    db = request.app.state.db
    a = await _one(db, key)
    if data.on != a["on"]:
        await db.automations.update_one({"_id": key}, {"$set": _switch(data.on, user, _now())}, upsert=True)
        await audit.record(
            db, user, user["admin_role"], "Turned on automation" if data.on else "Paused automation",
            target_type="Automation", target_id=key, target_label=a["name"],
        )
    return {"on": data.on}


@router.post("/automations", status_code=201)
async def create_automation(data: AutomationInput, request: Request, user: access.Engagement):
    """An admin's own automation. It starts paused unless `on` is true, so it
    can be checked first."""
    db = request.app.state.db
    if data.trigger not in auto.TRIGGERS:
        raise HTTPException(status_code=422, detail="Pick when it should go out.")
    if await db.automations.count_documents({"builtin": False, "deleted": {"$ne": True}}) >= 30:
        raise HTTPException(status_code=422, detail="You have 30 automations of your own. Remove one first.")
    key = str(ObjectId())
    now = _now()
    draft = auto.merge({"_id": key, "trigger": data.trigger}, key)
    doc = {"_id": key, "builtin": False, "trigger": data.trigger, **_clean(draft, data), "created_at": now, "created_by_name": user.get("name")}
    doc |= _switch(bool(data.on), user, now)
    await db.automations.insert_one(doc)
    await audit.record(db, user, user["admin_role"], "Created automation", target_type="Automation", target_id=key, target_label=doc["name"])
    return await _detail(db, await _one(db, key))


@router.delete("/automations/{key}", status_code=204)
async def delete_automation(key: str, request: Request, user: access.Engagement):
    db = request.app.state.db
    a = await _one(db, key)
    if a["builtin"]:
        raise HTTPException(status_code=422, detail="Built-in automations can be paused, not removed.")
    await db.automations.update_one({"_id": key}, {"$set": {"deleted": True, "on": False, "deleted_at": _now()}})
    await audit.record(db, user, user["admin_role"], "Removed automation", target_type="Automation", target_id=key, target_label=a["name"])


class TestInput(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    body: str = Field(min_length=1, max_length=600)
    button: str = Field(default="", max_length=40)
    target: Target | None = None


@router.post("/automations/{key}/test")
async def send_test(key: str, data: TestInput, request: Request, user: access.Engagement):
    """Sends the message to yourself, filled in with your own details, in the
    app and by email. Not counted in its results."""
    import html

    from app.config import settings
    from app.services.email import _layout, send_email

    db = request.app.state.db
    a = await _one(db, key)
    bad = auto.unknown_tokens(data.title) + auto.unknown_tokens(data.body)
    if bad:
        raise HTTPException(status_code=422, detail=f"Unknown fill-in: {{{bad[0]}}}.")
    sample = {"days": (a["days"] or [7])[0], "count": 4, "month": (_now().replace(day=1) - timedelta(days=1)).strftime("%B")}
    ctx = await auto.context(db, user, sample)
    title, body = auto.fill(data.title, ctx), auto.fill(data.body, ctx)
    path = TARGETS[data.target][0] if data.target else "/home"
    await db.notifications.insert_one(
        {
            "user_id": user["_id"], "kind": "becoming", "tab": "you", "group": None, "actor_ids": [], "count": 1, "read": False,
            "link": path, "created_at": _now(), "extra": {"title": f"[Test] {title}", "body": body, "what": "check_in", "label": "Test", "test": True},
        }
    )
    link = f"{settings.FRONTEND_URL}{path}"
    page = _layout(f"[Test] {title}", [html.escape(body)], data.button or "Open Becoming", link, "This is a test you sent yourself from the Becoming admin tools.")
    emailed = bool(user.get("email")) and await send_email(user["email"], f"[Test] {title}", f"{body}\n\n{link}", page)
    return {"in_app": True, "email": bool(emailed), "title": title, "body": body}


# ---------- rules and limits ----------


class RulesInput(BaseModel):
    new_days: int
    onboarding_days: int
    active_days: int
    inactive_days: int
    consistent_days: int
    returning_away: int
    returning_for: int


@router.put("/engagement-rules")
async def save_rules(data: RulesInput, request: Request, user: access.Engagement):
    db = request.app.state.db
    values = data.model_dump()
    problem = platform.check_rules(values)
    if problem:
        raise HTTPException(status_code=422, detail=problem)
    await platform.save(db, "rules", values, user, _now())
    # Everyone's state is worked out again with the new rules.
    await db.users.update_many({}, {"$set": {"engagement_state_at": None}})
    await audit.record(db, user, user["admin_role"], "Changed engagement rules", target_type="Settings", target_label="Engagement state rules")
    return {"rules": values}


class LimitsInput(BaseModel):
    per_week: int
    quiet_start: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    quiet_end: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    stop_after: int


@router.put("/message-limits")
async def save_limits(data: LimitsInput, request: Request, user: access.Engagement):
    db = request.app.state.db
    if not platform.PER_WEEK[0] <= data.per_week <= platform.PER_WEEK[1]:
        raise HTTPException(status_code=422, detail="Pick from 1 to 7 a week.")
    if not platform.STOP_AFTER[0] <= data.stop_after <= platform.STOP_AFTER[1]:
        raise HTTPException(status_code=422, detail="Pick from 2 to 10 messages.")
    await platform.save(db, "limits", data.model_dump(), user, _now())
    await audit.record(db, user, user["admin_role"], "Changed message limits", target_type="Settings", target_label="Message limits")
    return {"limits": data.model_dump()}


# ---------- "Save as automation" (campaign results) ----------


@router.post("/campaigns/{campaign_id}/automation", status_code=201)
async def save_as_automation(campaign_id: str, request: Request, user: access.Engagement):
    """A follow-up campaign to a group, kept as a paused automation for people
    who join that group from now on."""
    db = request.app.state.db
    c = await db.campaigns.find_one({"_id": object_id(campaign_id, "campaign"), "kind": "campaign"})
    if not c:
        raise HTTPException(status_code=404, detail="We couldn't find that campaign.")
    found = FROM_GROUP.get((c.get("audience") or {}).get("key"))
    if not found:
        raise HTTPException(status_code=422, detail="Only follow-ups to Gone quiet, Inactive, Onboarding incomplete or No active journey can become automations.")
    trigger, rule = found
    rules = (await platform.load(db))["rules"]
    day = {"active": rules["active_days"] + 1, "inactive": rules["inactive_days"], "onboarding": max(rules["onboarding_days"], 1), None: 3}[rule]
    data = AutomationInput(
        name=(c.get("name") or "Follow-up")[:80], trigger=trigger, days=[min(day, auto.TRIGGERS[trigger]["max"])],
        title=c.get("subject") or "", body=c.get("body") or "", button=c.get("button") or "", target=c.get("target"),
        in_app=c.get("channels", {}).get("in_app", True), email=c.get("channels", {}).get("email", True), every_days=30, on=False,
    )
    key = str(ObjectId())
    now = _now()
    draft = auto.merge({"_id": key, "trigger": trigger}, key)
    doc = {"_id": key, "builtin": False, "trigger": trigger, **_clean(draft, data), "created_at": now, "created_by_name": user.get("name"), "from_campaign": c["_id"]}
    doc |= _switch(False, user, now)
    await db.automations.insert_one(doc)
    await audit.record(db, user, user["admin_role"], "Created automation", target_type="Automation", target_id=key, target_label=doc["name"])
    return {"key": key}
