"""Step 23: Communities, Roles and invitations, Reports and escalations,
account suspension."""

from datetime import datetime, timedelta, timezone

from tests.test_admin import admin_emails, codes, open_admin, other_member, user_by_email  # noqa: F401
from tests.test_journeys import h

PURPOSE = "Learning frontend together, one step at a time."


def circle(client, auth, name="Frontend Builders", **extra):
    r = client.post("/api/circles", headers=h(auth), json={"name": name, "purpose": PURPOSE, "category": "career", **extra})
    assert r.status_code == 201, r.text
    return r.json()


def post_in(client, auth, circle_id, body="Join my savings pool, send 20k get 35k back."):
    r = client.post("/api/posts", headers=h(auth), json={"type": "progress", "body": body, "circle_id": circle_id})
    assert r.status_code == 201, r.text
    return r.json()


def test_suspended_circle_is_read_only_and_listed(client, db, outbox, verified_user, admin_emails, codes):
    c = circle(client, verified_user)
    tunde = other_member(client, outbox)
    assert client.post(f"/api/circles/{c['id']}/join", headers=h(tunde), json={}).status_code == 200
    admin = open_admin(client, verified_user, codes)
    data = client.get("/api/admin/communities", headers=admin).json()
    row = data["communities"][0]
    assert row["name"] == "Frontend Builders" and row["admin"] == "Adaeze Okafor" and row["members"] == 2

    r = client.post(f"/api/admin/communities/{c['id']}/suspend", headers=admin, json={"reason": "other"})
    assert r.status_code == 422  # "Something else" needs a note.
    r = client.post(f"/api/admin/communities/{c['id']}/suspend", headers=admin, json={"reason": "scams", "note": "Please refocus.", "days": 7})
    assert r.status_code == 200, r.text
    assert client.post("/api/posts", headers=h(tunde), json={"type": "progress", "body": "Hello", "circle_id": c["id"]}).status_code == 403
    details = client.get(f"/api/circles/{c['id']}", headers=h(tunde)).json()
    assert details["state"] == "suspended" and details["state_reason"].startswith("Repeated scams")
    ngozi = other_member(client, outbox, "ngozi", "ngozi@example.com", "Ngozi Adeyemi")
    assert client.post(f"/api/circles/{c['id']}/join", headers=h(ngozi), json={}).status_code == 403
    # The owner is told.
    assert any(n["kind"] == "community_status" and n.get("action") == "suspended" for n in db.notifications.docs)
    assert client.get("/api/admin/communities", headers=admin).json()["communities"][0]["health"] == "suspended"

    assert client.post(f"/api/admin/communities/{c['id']}/restore", headers=admin, json={}).status_code == 200
    assert client.post("/api/posts", headers=h(tunde), json={"type": "progress", "body": "Back again", "circle_id": c["id"]}).status_code == 201
    actions = [e["action"] for e in db.audit_log.docs]
    assert "Suspended community" in actions and "Restored community" in actions


def test_archived_circle_leaves_directory(client, db, outbox, verified_user, admin_emails, codes):
    c = circle(client, verified_user)
    tunde = other_member(client, outbox)
    admin = open_admin(client, verified_user, codes)
    assert client.post(f"/api/admin/communities/{c['id']}/archive", headers=admin, json={}).status_code == 422
    assert client.post(f"/api/admin/communities/{c['id']}/archive", headers=admin, json={"reason": "Inactive 90 days"}).status_code == 200
    listed = client.get("/api/circles?tab=all", headers=h(tunde)).json()["circles"]
    assert listed == []
    assert client.post(f"/api/circles/{c['id']}/join", headers=h(tunde), json={}).status_code == 403
    assert client.post(f"/api/admin/communities/{c['id']}/unarchive", headers=admin).status_code == 200
    assert len(client.get("/api/circles?tab=all", headers=h(tunde)).json()["circles"]) == 1


def test_no_admin_circle_needs_attention(client, db, outbox, verified_user, admin_emails, codes):
    c = circle(client, verified_user)
    owner = next(m for m in db.circle_members.docs if m["role"] == "owner")
    owner["role"] = "member"
    admin = open_admin(client, verified_user, codes)
    data = client.get("/api/admin/communities", headers=admin).json()
    assert data["communities"][0]["health"] == "needs_admin"
    assert data["attention"][0]["kind"] == "needs_admin" and data["cards"]["admins"]["need_one"] == 1


def test_appoint_by_invitation(client, db, outbox, verified_user, admin_emails, codes):
    c = circle(client, verified_user)
    ifeoma = other_member(client, outbox, "ifeoma", "ifeoma@example.com", "Ifeoma Uche")
    admin = open_admin(client, verified_user, codes)
    found = client.get("/api/admin/appoint/people?q=ifeo", headers=admin).json()
    assert found[0]["name"] == "Ifeoma Uche" and found[0]["blocked"] is None
    person = found[0]["id"]
    body = {"user_id": person, "circle_ids": [c["id"]], "role": "admin", "message": "Would you lead this community?", "expires_days": 7}
    r = client.post("/api/admin/invites", headers=admin, json=body)
    assert r.status_code == 201, r.text
    invite = r.json()
    # Nothing changes until she accepts.
    assert not any(m["user_id"] == user_by_email(db, "ifeoma@example.com")["_id"] for m in db.circle_members.docs)
    roles = client.get("/api/admin/roles", headers=admin).json()
    assert roles["invites"][0]["person"] == "Ifeoma Uche"

    mine = client.get("/api/role-invites", headers=h(ifeoma)).json()
    assert len(mine) == 1 and mine[0]["communities"][0]["name"] == "Frontend Builders"
    assert any(n["kind"] == "role_invite" for n in db.notifications.docs)
    r = client.post(f"/api/role-invites/{invite['id']}/accept", headers=h(ifeoma))
    assert r.status_code == 200 and r.json()["circle_id"] == c["id"]
    details = client.get(f"/api/circles/{c['id']}", headers=h(ifeoma)).json()
    assert details["role"] == "admin" and details["can_manage"]
    assert client.post(f"/api/role-invites/{invite['id']}/accept", headers=h(ifeoma)).status_code == 422

    roles = client.get("/api/admin/roles", headers=admin).json()
    row = next(p for p in roles["people"] if p["name"] == "Ifeoma Uche")
    assert row["role"] == "community_admin" and row["scope"] == "Frontend Builders"
    # Revoking takes the role away at once.
    r = client.post(f"/api/admin/roles/{person}/revoke", headers=admin, json={"scope": "community"})
    assert r.status_code == 200
    assert client.get(f"/api/circles/{c['id']}", headers=h(ifeoma)).json()["role"] == "member"


def test_withdrawn_and_other_peoples_invites(client, db, outbox, verified_user, admin_emails, codes):
    c = circle(client, verified_user)
    ifeoma = other_member(client, outbox, "ifeoma", "ifeoma@example.com", "Ifeoma Uche")
    tunde = other_member(client, outbox)
    admin = open_admin(client, verified_user, codes)
    uid = str(user_by_email(db, "ifeoma@example.com")["_id"])
    invite = client.post("/api/admin/invites", headers=admin, json={"user_id": uid, "circle_ids": [c["id"]], "role": "moderator", "message": "Hi"}).json()
    assert client.get(f"/api/role-invites/{invite['id']}", headers=h(tunde)).status_code == 404
    assert client.post(f"/api/admin/invites/{invite['id']}/withdraw", headers=admin).status_code == 200
    assert client.post(f"/api/role-invites/{invite['id']}/accept", headers=h(ifeoma)).status_code == 422
    # Saved without sending: the member sees nothing until it's sent.
    draft = client.post("/api/admin/invites", headers=admin, json={"user_id": uid, "circle_ids": [c["id"]], "role": "moderator", "message": "Hi", "send": False}).json()
    assert client.get("/api/role-invites", headers=h(ifeoma)).json() == []
    assert client.post(f"/api/admin/invites/{draft['id']}/send", headers=admin).status_code == 200
    assert len(client.get("/api/role-invites", headers=h(ifeoma)).json()) == 1


def test_recently_warned_member_cannot_be_appointed(client, db, outbox, verified_user, admin_emails, codes):
    c = circle(client, verified_user)
    tunde = other_member(client, outbox)
    client.post(f"/api/circles/{c['id']}/join", headers=h(tunde), json={})
    t = user_by_email(db, "tunde@example.com")
    r = client.post(f"/api/circles/{c['id']}/manage/members/{t['_id']}/action", headers=h(verified_user), json={"action": "warn", "reason": "spam"})
    assert r.status_code == 200, r.text
    admin = open_admin(client, verified_user, codes)
    found = client.get("/api/admin/appoint/people?q=tunde", headers=admin).json()
    assert "warning" in found[0]["blocked"]
    r = client.post("/api/admin/invites", headers=admin, json={"user_id": str(t["_id"]), "circle_ids": [c["id"]], "role": "moderator", "message": "Hi"})
    assert r.status_code == 422


def test_platform_roles_keep_one_super_admin(client, db, outbox, verified_user, admin_emails, codes):
    admin = open_admin(client, verified_user, codes)
    me = user_by_email(db, "adaeze@example.com")
    assert client.post(f"/api/admin/roles/{me['_id']}/revoke", headers=admin, json={"scope": "platform"}).status_code == 422
    other_member(client, outbox)
    t = user_by_email(db, "tunde@example.com")
    t["admin_role"] = "super_admin"
    assert client.put(f"/api/admin/roles/{t['_id']}/platform", headers=admin, json={"role": "analyst"}).status_code == 200
    assert user_by_email(db, "tunde@example.com")["admin_role"] == "analyst"
    assert client.post(f"/api/admin/roles/{t['_id']}/revoke", headers=admin, json={"scope": "platform"}).status_code == 200
    assert user_by_email(db, "tunde@example.com")["admin_role"] is None


def test_analyst_cannot_manage_communities_roles_or_reports(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    user_by_email(db, "tunde@example.com")["admin_role"] = "analyst"
    t_admin = open_admin(client, tunde, codes)
    for url in ("/api/admin/communities", "/api/admin/roles", "/api/admin/reports"):
        assert client.get(url, headers=t_admin).status_code == 403


def test_escalate_send_back_and_platform_warning(client, db, outbox, verified_user, admin_emails, codes):
    c = circle(client, verified_user)
    tunde = other_member(client, outbox)
    ngozi = other_member(client, outbox, "ngozi", "ngozi@example.com", "Ngozi Adeyemi")
    for who in (tunde, ngozi):
        client.post(f"/api/circles/{c['id']}/join", headers=h(who), json={})
    post = post_in(client, tunde, c["id"])
    r = client.post("/api/reports", headers=h(ngozi), json={"target_type": "post", "target_id": post["id"], "reason": "spam", "details": "Asking for money"})
    assert r.status_code == 201
    # A note is needed to pass it up.
    body = {"target_type": "post", "target_id": post["id"], "decision": "escalate"}
    assert client.post(f"/api/circles/{c['id']}/manage/reports/decide", headers=h(verified_user), json=body).status_code == 422
    r = client.post(f"/api/circles/{c['id']}/manage/reports/decide", headers=h(verified_user), json={**body, "note": "He's in 4 other circles too."})
    assert r.status_code == 200 and r.json()["status"] == "escalated"
    assert client.get(f"/api/circles/{c['id']}/manage/reports", headers=h(verified_user)).json() == []

    admin = open_admin(client, verified_user, codes)
    data = client.get("/api/admin/reports", headers=admin).json()
    case = data["cases"][0]
    assert case["community"]["name"] == "Frontend Builders" and case["note"] == "He's in 4 other circles too."
    assert case["escalated_by"]["role"] == "community admin" and case["person"]["name"] == "Tunde Kareem"
    assert case["content"]["text"].startswith("Join my savings pool")
    assert data["cards"]["open"]["value"] == 1

    decide = {"target_type": "post", "target_id": post["id"], "reason": "community"}
    r = client.post("/api/admin/reports/decide", headers=admin, json={**decide, "decision": "send_back", "note": "Please handle this one."})
    assert r.status_code == 200
    back = client.get(f"/api/circles/{c['id']}/manage/reports", headers=h(verified_user)).json()
    assert back[0]["returned_note"] == "Please handle this one."
    assert client.get("/api/admin/reports", headers=admin).json()["cases"] == []

    # Escalated again, then warned.
    client.post(f"/api/circles/{c['id']}/manage/reports/decide", headers=h(verified_user), json={**body, "note": "Still happening."})
    r = client.post("/api/admin/reports/decide", headers=admin, json={**decide, "decision": "warn", "reason": "scam"})
    assert r.status_code == 200
    t = user_by_email(db, "tunde@example.com")
    assert t["team_warnings"] == 1
    assert any(n["kind"] == "team_warning" and n["user_id"] == t["_id"] for n in db.notifications.docs)
    closed = client.get("/api/admin/reports?status=closed", headers=admin).json()["cases"]
    assert closed[0]["decision"] == "warn"


def test_reports_outside_circles_reach_the_team(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    r = client.post("/api/reports", headers=h(verified_user), json={"target_type": "member", "target_id": "tunde", "reason": "fake_account"})
    assert r.status_code == 201, r.text
    admin = open_admin(client, verified_user, codes)
    case = client.get("/api/admin/reports", headers=admin).json()["cases"][0]
    assert case["community"] is None and case["escalated_by"] is None and case["type_label"] == "member"
    t = user_by_email(db, "tunde@example.com")
    # Sending back only works for cases from a community.
    body = {"target_type": "member", "target_id": str(t["_id"]), "reason": "no_breach"}
    assert client.post("/api/admin/reports/decide", headers=admin, json={**body, "decision": "send_back"}).status_code == 422
    assert client.post("/api/admin/reports/decide", headers=admin, json={**body, "decision": "no_action"}).status_code == 200
    assert client.post("/api/admin/reports/decide", headers=admin, json={**body, "decision": "no_action"}).status_code == 404
    assert tunde


def test_suspended_account_sees_only_the_notice(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    client.post("/api/reports", headers=h(verified_user), json={"target_type": "member", "target_id": "tunde", "reason": "harassment"})
    admin = open_admin(client, verified_user, codes)
    t = user_by_email(db, "tunde@example.com")
    body = {"target_type": "member", "target_id": str(t["_id"]), "decision": "suspend", "reason": "harassment", "days": 30}
    r = client.post("/api/admin/reports/decide", headers=admin, json=body)
    assert r.status_code == 200, r.text
    r = client.get("/api/today", headers=h(tunde))
    assert r.status_code == 403 and r.json()["detail"] == "ACCOUNT_SUSPENDED"
    me = client.get("/auth/me", headers=h(tunde)).json()
    assert me["suspended"]["reason"] == "Harassment or bullying" and me["suspended"]["until"]
    member = client.get(f"/api/admin/members/{t['_id']}", headers=admin).json()
    assert member["suspended"]["reason"] == "Harassment or bullying"
    assert client.post(f"/api/admin/members/{t['_id']}/unsuspend", headers=admin).status_code == 200
    assert client.get("/api/today", headers=h(tunde)).status_code == 200
    # Lifting it doesn't erase it from the count of recent suspensions.
    assert client.get("/api/admin/reports", headers=admin).json()["cards"]["suspended"]["value"] == 1
    # A suspension with an end date lifts itself.
    user_by_email(db, "tunde@example.com").update({"suspended_at": datetime.now(timezone.utc) - timedelta(days=8), "suspended_until": datetime.now(timezone.utc) - timedelta(days=1)})
    assert client.get("/api/today", headers=h(tunde)).status_code == 200


def test_admins_cannot_be_suspended_or_suspend_themselves(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    client.post("/api/reports", headers=h(tunde), json={"target_type": "member", "target_id": "adaeze", "reason": "other"})
    admin = open_admin(client, verified_user, codes)
    me = user_by_email(db, "adaeze@example.com")
    body = {"target_type": "member", "target_id": str(me["_id"]), "decision": "suspend", "reason": "other", "note": "x"}
    assert client.post("/api/admin/reports/decide", headers=admin, json=body).status_code == 422
