"""Step 24: Engagement and follow-up, campaigns, announcements, team
messages on the member's side, results and individual messages."""

import asyncio
from datetime import datetime, timedelta, timezone

from app.services import campaigns as engine
from tests.test_admin import admin_emails, codes, open_admin, other_member, user_by_email  # noqa: F401
from tests.test_journeys import h


def quiet(db, email="tunde@example.com", days=10):
    """Makes a member onboarded and away for `days` days."""
    u = user_by_email(db, email)
    u.update({"onboarded_at": datetime.now(timezone.utc) - timedelta(days=40), "last_active_at": datetime.now(timezone.utc) - timedelta(days=days), "engagement_state_at": None})
    return u


def campaign(client, admin, **extra):
    body = {
        "name": "Gone quiet · reset",
        "audience": {"key": "gone_quiet"},
        "subject": "Your path is right where you left it, {first_name}",
        "body": "Hi {first_name}, your journey {journey_name} hasn't gone anywhere.",
        "button": "Take one small step",
        "target": "today",
        "send_mode": "now",
        "action": "schedule",
        **extra,
    }
    r = client.post("/api/admin/campaigns", headers=admin, json=body)
    assert r.status_code == 201, r.text
    return r.json()


def deliveries(db, campaign_id):
    return [d for d in db.campaign_deliveries.docs if str(d["campaign_id"]) == campaign_id]


def test_gone_quiet_group_lists_members_with_facts(client, db, outbox, verified_user, admin_emails, codes):
    other_member(client, outbox)
    quiet(db)
    admin = open_admin(client, verified_user, codes)
    r = client.get("/api/admin/engagement?group=gone_quiet", headers=admin)
    assert r.status_code == 200, r.text
    data = r.json()
    cards = {c["key"]: c["count"] for c in data["cards"]}
    assert cards["gone_quiet"] == 1 and len(data["cards"]) == 7
    row = data["rows"][0]
    assert row["name"] == "Tunde Kareem" and row["quiet_days"] == 10
    assert row["fact"] == "No journey yet" and row["journey"] is None
    assert data["summary"]["will_receive"] == 1
    assert client.get("/api/admin/engagement/count", headers=admin).json()["gone_quiet"] == 1
    assert client.get("/api/admin/engagement?group=nope", headers=admin).status_code == 404


def test_send_now_fills_in_and_keeps_private_journeys_private(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    r = client.post("/api/journeys", headers=h(tunde), json={"title": "Secret career change", "category": "career"})
    assert r.status_code == 201, r.text
    quiet(db)
    admin = open_admin(client, verified_user, codes)
    c = campaign(client, admin)
    assert c["status"] == "done" and c["group_size"] == 1
    [d] = deliveries(db, c["id"])
    assert d["status"] == "sent" and d["in_app"] and d["email"]
    note = next(n for n in db.notifications.docs if n["kind"] == "team_message")
    assert note["extra"]["title"] == "Your path is right where you left it, Tunde"
    assert note["extra"]["body"] == "Hi Tunde, your journey hasn't gone anywhere." and "Secret" not in note["extra"]["body"]
    assert note["link"] == f"/home?cm={d['_id']}"
    mail = next(m for m in db.email_outbox.docs if m["key"] == "becoming")
    assert mail["button"] == "Take one small step" and mail["link"].endswith(str(d["_id"]))
    assert any(log["becoming"] for log in db.reminder_log.docs if log["key"] == f"campaign:{c['id']}")
    entry = next(a for a in db.audit_log.docs if a["action"] == "Sent campaign")
    assert "Gone quiet" in entry["target_label"]


def test_opted_out_and_recently_messaged_are_skipped(client, db, outbox, verified_user, admin_emails, codes):
    other_member(client, outbox)
    other_member(client, outbox, username="ngozi", email="ngozi@example.com", name="Ngozi Adeyemi")
    t, n = quiet(db), quiet(db, "ngozi@example.com", 9)
    db.user_settings.docs.append({"user_id": t["_id"], "notifications": {"becoming": {"in_app": False, "email": False}}})
    db.reminder_log.docs.append({"user_id": n["_id"], "key": "away7", "becoming": True, "created_at": datetime.now(timezone.utc) - timedelta(days=1)})
    admin = open_admin(client, verified_user, codes)
    summary = client.post("/api/admin/campaigns/audience", headers=admin, json={"key": "gone_quiet"}).json()["summary"]
    assert summary == {**summary, "total": 2, "opted_out": 1, "recent": 1, "will_receive": 0}
    rows = client.get("/api/admin/engagement?group=gone_quiet", headers=admin).json()["rows"]
    assert {r["fact"] for r in rows} == {"Opted out of follow-ups", "No journey yet · messaged in the last 3 days"}
    c = campaign(client, admin)
    reasons = {d["skip_reason"] for d in deliveries(db, c["id"])}
    assert reasons == {"opted_out", "recent"}
    # An announcement only respects their settings, not the 3-day gap.
    a = campaign(client, admin, kind="announcement", name="News")
    sent = [d for d in deliveries(db, a["id"]) if d["status"] == "sent"]
    assert [d["user_id"] for d in sent] == [n["_id"]]


def test_scheduled_campaign_sends_at_their_time_and_stops_when_they_come_back(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    other_member(client, outbox, username="ngozi", email="ngozi@example.com", name="Ngozi Adeyemi")
    quiet(db)
    quiet(db, "ngozi@example.com", 9)
    admin = open_admin(client, verified_user, codes)
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).date().isoformat()
    c = campaign(client, admin, send_mode="at", send_date=tomorrow, send_time="07:30", stop_when="back")
    assert c["status"] == "scheduled" and c["stop_when"] == "back"
    assert all(d["status"] == "waiting" for d in deliveries(db, c["id"]))
    # Tunde comes back before the campaign goes out.
    client.get("/api/today", headers=h(tunde))
    assert asyncio.run(engine.run_due(db, datetime.now(timezone.utc))) == 0
    later = datetime.now(timezone.utc) + timedelta(days=2)
    assert asyncio.run(engine.run_due(db, later)) == 1
    by_name = {user_by_email(db, e)["_id"]: e for e in ("tunde@example.com", "ngozi@example.com")}
    result = {by_name[d["user_id"]]: d.get("skip_reason") or d["status"] for d in deliveries(db, c["id"])}
    assert result == {"tunde@example.com": "came_back", "ngozi@example.com": "sent"}
    assert db.campaigns.docs[0]["status"] == "done"


def test_open_results_and_csv(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    quiet(db)
    admin = open_admin(client, verified_user, codes)
    c = campaign(client, admin)
    [d] = deliveries(db, c["id"])
    # Something done earlier the same day doesn't count as a step after the message.
    today = datetime.now(timezone.utc).date().isoformat()
    db.habit_logs.docs.append({"habit_id": "h1", "owner_id": d["user_id"], "date": today})
    assert client.get(f"/api/admin/campaigns/{c['id']}/results", headers=admin).json()["stepped"] == 0
    latest = client.get("/api/team-messages/latest", headers=h(tunde)).json()["message"]
    assert latest["id"] == str(d["_id"]) and latest["button"] == "Take one small step"
    assert client.post(f"/api/team-messages/{d['_id']}/open", headers=h(tunde), json={"via": "card", "clicked": True}).json() == {"ok": True}
    # Someone else's message can't be marked.
    assert client.post(f"/api/team-messages/{d['_id']}/open", headers=h(verified_user), json={}).json() == {"ok": False}
    r = client.get(f"/api/admin/campaigns/{c['id']}/results", headers=admin)
    assert r.status_code == 200, r.text
    res = r.json()
    assert (res["sent"], res["seen"], res["came_back"], res["clicked"], res["stepped"]) == (1, 1, 1, 1, 1)
    assert res["curve"][-1]["value"] == 100 and res["members"][0]["status"] == "Came back"
    assert res["channels"]["in_app"]["opened"] == 1
    csv_text = client.get(f"/api/admin/campaigns/{c['id']}/results.csv", headers=admin).text
    assert "Tunde Kareem" in csv_text and "@" not in csv_text
    client.post(f"/api/team-messages/{d['_id']}/dismiss", headers=h(tunde))
    assert client.get("/api/team-messages/latest", headers=h(tunde)).json()["message"] is None
    # Follow up with the people who haven't come back: nobody left.
    r = client.post("/api/admin/campaigns/audience", headers=admin, json={"key": "campaign_rest", "ref": c["id"]})
    assert r.json()["summary"]["total"] == 0 and "Not back after" in r.json()["audience"]["label"]


def test_checks_before_scheduling(client, db, outbox, verified_user, admin_emails, codes):
    other_member(client, outbox)
    quiet(db)
    admin = open_admin(client, verified_user, codes)
    bad = client.post("/api/admin/campaigns", headers=admin, json={"name": "x", "audience": {"key": "gone_quiet"}, "subject": "Hi {name}", "body": "b", "action": "schedule", "send_mode": "now"})
    assert bad.status_code == 422 and "{name}" in bad.json()["detail"]
    empty = client.post("/api/admin/campaigns", headers=admin, json={"name": "x", "audience": {"key": "gone_quiet"}, "action": "schedule", "send_mode": "now"})
    assert empty.status_code == 422
    no_channel = client.post("/api/admin/campaigns", headers=admin, json={"name": "x", "audience": {"key": "gone_quiet"}, "subject": "s", "body": "b", "in_app": False, "email": False, "action": "schedule", "send_mode": "now"})
    assert no_channel.status_code == 422
    far = client.post("/api/admin/campaigns", headers=admin, json={"name": "x", "audience": {"key": "gone_quiet"}, "subject": "s", "body": "b", "action": "schedule", "send_mode": "at", "send_date": "2099-01-01"})
    assert far.status_code == 422
    # A draft needs only a name; it can be finished, scheduled, cancelled and duplicated.
    draft = client.post("/api/admin/campaigns", headers=admin, json={"name": "Later", "audience": {"key": "gone_quiet"}})
    assert draft.status_code == 201 and draft.json()["status"] == "draft"
    tomorrow = (datetime.now(timezone.utc) + timedelta(days=1)).date().isoformat()
    r = client.put(f"/api/admin/campaigns/{draft.json()['id']}", headers=admin, json={"name": "Later", "audience": {"key": "gone_quiet"}, "subject": "s", "body": "b", "send_mode": "at", "send_date": tomorrow, "action": "schedule"})
    assert r.json()["status"] == "scheduled"
    assert client.post(f"/api/admin/campaigns/{draft.json()['id']}/cancel", headers=admin).json() == {"status": "draft"}
    assert not deliveries(db, draft.json()["id"])
    copy = client.post(f"/api/admin/campaigns/{draft.json()['id']}/duplicate", headers=admin).json()
    assert copy["name"] == "Later (copy)" and copy["status"] == "draft"


def test_only_super_admins_reach_members(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    admin = open_admin(client, verified_user, codes)
    user_by_email(db, "adaeze@example.com")["admin_role"] = "analyst"
    for method, path in (("get", "/api/admin/engagement"), ("get", "/api/admin/comms"), ("post", "/api/admin/campaigns/audience")):
        r = getattr(client, method)(path, headers=admin, **({"json": {"key": "everyone"}} if method == "post" else {}))
        assert r.status_code == 403, path
    assert client.get("/api/admin/comms", headers=h(tunde)).status_code == 403


def test_suspended_members_are_never_in_a_group(client, db, outbox, verified_user, admin_emails, codes):
    other_member(client, outbox)
    t = quiet(db)
    t["suspended_at"] = datetime.now(timezone.utc)
    admin = open_admin(client, verified_user, codes)
    data = client.get("/api/admin/engagement?group=gone_quiet", headers=admin).json()
    assert data["total"] == 0


def test_individual_message_arrives_in_messages(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    admin = open_admin(client, verified_user, codes)
    t = user_by_email(db, "tunde@example.com")
    r = client.post(f"/api/admin/members/{t['_id']}/message", headers=admin, json={"body": "Hi Tunde, how is the journey going?"})
    assert r.status_code == 201, r.text
    convo = r.json()["conversation_id"]
    inbox = client.get("/api/messages/conversations", headers=h(tunde)).json()
    rows = inbox.get("conversations") or inbox.get("rows") or inbox.get("items") or []
    assert [row["relation"] for row in rows if row["id"] == convo] == ["Becoming team"]
    assert client.get(f"/api/messages/conversations/{convo}", headers=h(tunde)).json()["relation"] == "Becoming team"
    assert client.get(f"/api/messages/conversations/{convo}", headers=admin).json()["relation"] != "Becoming team"
    history = client.get("/api/admin/comms", headers=admin).json()["history"]
    assert history[0]["kind"] == "individual" and history[0]["result"] == "—"
    r = client.post(f"/api/messages/conversations/{convo}/messages", headers=h(tunde), json={"body": "Going well, thanks!"})
    assert r.status_code == 201, r.text
    assert client.get("/api/admin/comms", headers=admin).json()["history"][0]["result"] == "Replied"
    assert client.post(f"/api/admin/members/{t['_id']}/message", headers=admin, json={"body": "   "}).status_code == 422


def test_templates_preview_and_ai_draft(client, db, outbox, verified_user, admin_emails, codes, monkeypatch):
    other_member(client, outbox)
    admin = open_admin(client, verified_user, codes)
    templates = client.get("/api/admin/templates", headers=admin).json()["templates"]
    assert len(templates) == 6 and templates[0]["name"] == "Gentle check-in"
    r = client.post("/api/admin/templates", headers=admin, json={"name": "Mine", "subject": "Hi {first_name}", "body": "Short and kind."})
    assert r.status_code == 201
    assert len(client.get("/api/admin/templates", headers=admin).json()["templates"]) == 7
    t = user_by_email(db, "tunde@example.com")
    p = client.post("/api/admin/campaigns/preview", headers=admin, json={"subject": "Hi {first_name}", "body": "{circle_name}", "user_id": str(t["_id"])}).json()
    assert p == {"name": "Tunde Kareem", "subject": "Hi Tunde", "body": "your Growth Circle"}

    async def fake(system, messages, **kwargs):
        assert "Tunde" not in messages[0]["text"]  # Nothing about members goes to the AI.
        return {"subject": "A fresh start, {first_name}", "body": "Hi {first_name}, {secret} one small step.", "button": "Start"}

    monkeypatch.setattr("app.services.ai.generate", fake)
    monkeypatch.setattr("app.services.ai.is_configured", lambda: True)
    d = client.post("/api/admin/campaigns/draft-ai", headers=admin, json={"audience_key": "gone_quiet"}).json()
    assert d["subject"] == "A fresh start, {first_name}" and "{secret}" not in d["body"]


def test_in_app_announcement_can_open_messages(client, db, outbox, verified_user, admin_emails, codes):
    """Step 47: news for everyone (like live chat) as a card on Today, no email."""
    tunde = other_member(client, outbox)
    admin = open_admin(client, verified_user, codes)
    c = campaign(client, admin, kind="announcement", name="Live chat", audience={"key": "everyone"}, subject="New: chat in real time",
                 body="Messages now arrive the moment they're sent.", button="Open messages", target="messages", email=False)
    sent = [d for d in deliveries(db, c["id"]) if d["status"] == "sent"]
    tunde_id = user_by_email(db, "tunde@example.com")["_id"]
    mine = next(d for d in sent if d["user_id"] == tunde_id)
    assert mine["in_app"] and not mine["email"]
    assert not [m for m in db.email_outbox.docs if m["key"] == "becoming"]
    latest = client.get("/api/team-messages/latest", headers=h(tunde)).json()["message"]
    assert latest["title"] == "New: chat in real time" and latest["button"] == "Open messages"
    assert latest["link"] == f"/messages?cm={mine['_id']}"
