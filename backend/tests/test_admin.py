"""Step 22: admin access, the emailed code, Overview, Members, Member
activity and the audit log."""

from datetime import datetime, timedelta, timezone

import pytest
from bson import ObjectId

from app.config import settings
from tests.conftest import bearer, register
from tests.test_journeys import h


@pytest.fixture
def codes(monkeypatch):
    """Captures the admin code emails instead of sending them."""
    sent = []

    async def fake(to, subject, text, html_body, link=None):
        sent.append({"to": to, "subject": subject, "code": subject.rsplit(" ", 1)[-1]})
        return True

    monkeypatch.setattr("app.routers.admin.send_email", fake)
    return sent


@pytest.fixture
def admin_emails(monkeypatch):
    monkeypatch.setattr(settings, "ADMIN_EMAILS", ["adaeze@example.com"])


def user_by_email(db, email):
    return next(u for u in db.users.docs if u.get("email") == email)


def other_member(client, outbox, username="tunde", email="tunde@example.com", name="Tunde Kareem"):
    data = register(client, username=username, email=email, name=name)
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    return bearer(data["access_token"])


def open_admin(client, auth, codes):
    """Asks for a code, enters it, returns headers with the admin pass."""
    r = client.post("/api/admin/code", headers=h(auth))
    assert r.status_code == 200, r.text
    r = client.post("/api/admin/verify", headers=h(auth), json={"code": codes[-1]["code"]})
    assert r.status_code == 200, r.text
    return {**h(auth), "X-Admin-Pass": r.json()["pass"]}


def test_members_cannot_open_admin_tools(client, db, verified_user, codes):
    assert client.get("/api/admin/me", headers=h(verified_user)).json() == {"admin": False}
    assert client.post("/api/admin/code", headers=h(verified_user)).status_code == 403
    r = client.get("/api/admin/overview", headers=h(verified_user))
    assert r.status_code == 403 and r.json()["detail"] == "You don't have access to the admin tools."
    assert codes == []


def test_first_admin_from_setting_is_recorded(client, db, verified_user, admin_emails):
    me = client.get("/api/admin/me", headers=h(verified_user)).json()
    assert me["admin"] and me["role"] == "super_admin"
    assert user_by_email(db, "adaeze@example.com")["admin_role"] == "super_admin"
    entries = db.audit_log.docs
    assert len(entries) == 1 and entries[0]["action"] == "Granted super admin" and entries[0]["actor_role"] == "system"
    client.get("/api/admin/me", headers=h(verified_user))
    assert len(db.audit_log.docs) == 1  # Only once.


def test_unverified_email_is_not_made_admin(client, db, admin_emails):
    data = register(client)
    r = client.get("/api/admin/me", headers=h(bearer(data["access_token"])))
    assert r.status_code == 403  # Must verify the email first.
    assert not user_by_email(db, "adaeze@example.com").get("admin_role")


def test_code_is_needed_and_works_once(client, db, verified_user, admin_emails, codes):
    r = client.get("/api/admin/overview", headers=h(verified_user))
    assert r.status_code == 403 and "code we emailed" in r.json()["detail"]
    assert client.post("/api/admin/code", headers=h(verified_user)).status_code == 200
    assert codes[-1]["to"] == "adaeze@example.com" and len(codes[-1]["code"]) == 6
    # A second code within a minute is refused.
    assert client.post("/api/admin/code", headers=h(verified_user)).status_code == 429
    wrong = "000000" if codes[-1]["code"] != "000000" else "111111"
    assert client.post("/api/admin/verify", headers=h(verified_user), json={"code": wrong}).status_code == 400
    r = client.post("/api/admin/verify", headers=h(verified_user), json={"code": codes[-1]["code"]})
    assert r.status_code == 200
    headers = {**h(verified_user), "X-Admin-Pass": r.json()["pass"]}
    assert client.get("/api/admin/overview", headers=headers).status_code == 200
    # The same code can't be used again.
    assert client.post("/api/admin/verify", headers=h(verified_user), json={"code": codes[-1]["code"]}).status_code == 400


def test_too_many_wrong_codes_lock_it(client, db, verified_user, admin_emails, codes):
    client.post("/api/admin/code", headers=h(verified_user))
    right = codes[-1]["code"]
    wrong = "000000" if right != "000000" else "111111"
    for _ in range(5):
        client.post("/api/admin/verify", headers=h(verified_user), json={"code": wrong})
    assert client.post("/api/admin/verify", headers=h(verified_user), json={"code": right}).status_code == 400


def test_pass_belongs_to_one_person_and_ends_with_role(client, db, outbox, verified_user, admin_emails, codes):
    headers = open_admin(client, verified_user, codes)
    tunde = other_member(client, outbox)
    stolen = {**h(tunde), "X-Admin-Pass": headers["X-Admin-Pass"]}
    assert client.get("/api/admin/overview", headers=stolen).status_code == 403
    # Revoking the role ends access at once.
    db.users.docs[db.users.docs.index(user_by_email(db, "adaeze@example.com"))]["admin_role"] = None
    settings.ADMIN_EMAILS = []
    assert client.get("/api/admin/overview", headers=headers).status_code == 403


def test_analyst_sees_numbers_but_not_members(client, db, verified_user, codes):
    user_by_email(db, "adaeze@example.com")["admin_role"] = "analyst"
    headers = open_admin(client, verified_user, codes)
    assert client.get("/api/admin/overview", headers=headers).status_code == 200
    assert client.get("/api/admin/members", headers=headers).status_code == 403
    assert client.get("/api/admin/audit", headers=headers).status_code == 403


def test_overview_counts(client, db, outbox, verified_user, admin_emails, codes):
    other_member(client, outbox)
    me = user_by_email(db, "adaeze@example.com")
    today = datetime.now(timezone.utc).date()
    db.habit_logs.docs.append({"_id": ObjectId(), "habit_id": ObjectId(), "owner_id": me["_id"], "date": today.isoformat()})
    headers = open_admin(client, verified_user, codes)
    r = client.get("/api/admin/overview?days=30", headers=headers)
    assert r.status_code == 200, r.text
    data = r.json()
    assert data["cards"]["registered"]["value"] == 2 and data["cards"]["registered"]["new"] == 2
    assert data["cards"]["weekly_active"]["value"] == 1
    assert len(data["series"]) == 30 and data["series"][-1]["active"] == 1
    assert sum(s["signups"] for s in data["series"]) == 2
    assert data["state_total"] == 2
    assert {s["key"] for s in data["states"]} >= {"onboarding_incomplete", "inactive", "returning"}


def test_members_list_filters_and_export(client, db, outbox, verified_user, admin_emails, codes):
    other_member(client, outbox)
    headers = open_admin(client, verified_user, codes)
    data = client.get("/api/admin/members", headers=headers).json()
    assert data["total"] == 2 and {m["name"] for m in data["members"]} == {"Adaeze Okafor", "Tunde Kareem"}
    assert "email" not in data["members"][0]
    found = client.get("/api/admin/members?q=tunde", headers=headers).json()
    assert [m["name"] for m in found["members"]] == ["Tunde Kareem"]
    # Just joined and not set up yet: "new" for the first 3 days (rules.py).
    by_state = client.get("/api/admin/members?state=new", headers=headers).json()
    assert by_state["total"] == 2
    csv = client.get("/api/admin/members.csv", headers=headers)
    assert csv.status_code == 200 and "Tunde Kareem" in csv.text and "@example.com" not in csv.text
    assert any(e["action"] == "Exported members" for e in db.audit_log.docs)


def test_member_activity_hides_private_details(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    t = user_by_email(db, "tunde@example.com")
    db.activity_events.docs.append(
        {"_id": ObjectId(), "owner_id": t["_id"], "type": "milestone_completed", "data": {"title": "My secret milestone"}, "created_at": datetime.now(timezone.utc)}
    )
    db.journal_entries.docs.append({"_id": ObjectId(), "owner_id": t["_id"], "date": "2026-12-01", "body": "Private journal words"})
    headers = open_admin(client, verified_user, codes)
    r = client.get(f"/api/admin/members/{t['_id']}", headers=headers)
    assert r.status_code == 200
    text = r.text
    assert "My secret milestone" not in text and "Private journal words" not in text
    assert "tunde@example.com" not in text and r.json()["email"].startswith("tunde@...")
    assert any("private details hidden" in a["text"] for a in r.json()["recent"])
    assert client.get(f"/api/admin/members/{ObjectId()}", headers=headers).status_code == 404


def test_circle_moderation_reaches_audit_log(client, db, outbox, verified_user, admin_emails, codes):
    circle = client.post(
        "/api/circles", headers=h(verified_user), json={"name": "Frontend Builders", "purpose": "Learning frontend together, one step at a time.", "category": "career"}
    ).json()
    tunde = other_member(client, outbox)
    assert client.post(f"/api/circles/{circle['id']}/join", headers=h(tunde), json={}).status_code in (200, 201)
    t = user_by_email(db, "tunde@example.com")
    r = client.put(f"/api/circles/{circle["id"]}/manage/members/{t["_id"]}/role", headers=h(verified_user), json={"role": "moderator"})
    assert r.status_code == 200, r.text
    headers = open_admin(client, verified_user, codes)
    data = client.get("/api/admin/audit", headers=headers).json()
    entry = next(e for e in data["entries"] if e["action"] == "Changed a member's role")
    assert entry["affected"] == "Tunde Kareem → moderator" and entry["community"] == "Frontend Builders"
    assert entry["role"] == "community_admin"  # She acted as the circle owner, before opening the admin tools.
    only = client.get("/api/admin/audit?action=Granted%20super%20admin", headers=headers).json()
    assert [e["action"] for e in only["entries"]] == ["Granted super admin"]
    assert client.get("/api/admin/audit.csv", headers=headers).status_code == 200


def test_audit_log_cannot_be_changed_from_the_api(client, verified_user, admin_emails, codes):
    headers = open_admin(client, verified_user, codes)
    assert client.delete("/api/admin/audit", headers=headers).status_code == 405
    assert client.put("/api/admin/audit", headers=headers, json={}).status_code == 405


def test_where_each_member_got_to(client, db, outbox, verified_user, admin_emails, codes):
    """Step 51: the stage on the list and member page, the funnel on Overview,
    and each journey as category and stops, never its title."""
    tunde = other_member(client, outbox)
    t = user_by_email(db, "tunde@example.com")
    t["onboarded_at"] = datetime.now(timezone.utc)
    made = client.post(
        "/api/journeys",
        json={"title": "My secret journey", "category": "health", "goals": [{"title": "Secret goal", "milestones": [{"title": "Run 3K"}, {"title": "Run 5K"}]}]},
        headers=h(tunde),
    ).json()
    stop = client.get(f"/api/journeys/{made['id']}", headers=h(tunde)).json()["stops"][0]
    client.put(f"/api/milestones/{stop['id']}/status", json={"completed": True}, headers=h(tunde))
    headers = open_admin(client, verified_user, codes)

    rows = {m["name"]: m for m in client.get("/api/admin/members", headers=headers).json()["members"]}
    assert rows["Tunde Kareem"]["stage"]["key"] == "milestone" and rows["Tunde Kareem"]["stage"]["of"] == 6
    assert rows["Adaeze Okafor"]["stage"]["key"] == "signed_up" and rows["Adaeze Okafor"]["stage"]["active"] is True

    r = client.get(f"/api/admin/members/{t['_id']}", headers=headers)
    data = r.json()
    steps = {s["key"]: s["reached"] for s in data["steps"]}
    assert steps["setup"] and steps["journey"] and steps["milestone"] and not steps["habit"] and not steps["checkin"]
    assert data["journeys"] == [{"category": "Health and Fitness", "status": "Active", "stops_reached": 1, "stops_total": 2}]
    assert "My secret journey" not in r.text and "Secret goal" not in r.text and "Run 3K" not in r.text

    funnel = {f["key"]: f["count"] for f in client.get("/api/admin/overview", headers=headers).json()["funnel"]}
    assert funnel["signed_up"] == 2 and funnel["journey"] == 1 and funnel["milestone"] == 1 and funnel["habit"] == 0
    assert "Got to" in client.get("/api/admin/members.csv", headers=headers).text
