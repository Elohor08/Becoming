"""Running a circle, Step 27: the admin overview and analytics, the activity
log with its filters, the moderator's home, the switcher and the "role
ended" state (screens/13)."""

from tests.test_circles import circle_body, join, make_circle
from tests.test_community import onboard_everyone, post, third_member
from tests.test_journeys import h, other_member
from tests.test_safety import member_id


def _setup(client, verified_user, outbox, db, **fields):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    onboard_everyone(db)
    circle = make_circle(client, verified_user, weekly_checkins=True, rules="1. Be kind\n2. No selling", **fields)
    cid = circle["id"]
    join(client, tunde, cid)
    join(client, ngozi, cid)
    return tunde, ngozi, cid


def test_overview_and_analytics_for_admins_only(client, verified_user, outbox, db):
    tunde, ngozi, cid = _setup(client, verified_user, outbox, db)
    pid = post(client, tunde, circle_id=cid, body="Week 1: my first page is live").json()["id"]
    client.post(f"/api/posts/{pid}/comments", json={"body": "Well done!"}, headers=h(verified_user))
    client.post("/api/reports", json={"target_type": "post", "target_id": pid, "reason": "spam", "details": "Selling"}, headers=h(ngozi))

    page = client.get(f"/api/circles/{cid}/manage/overview", headers=h(verified_user))
    assert page.status_code == 200, page.text
    data = page.json()
    stats = data["stats"]
    assert stats["members"] == 3 and stats["new_this_month"] == 3
    assert stats["active_week"] == 2 and stats["posts_comments"] == 2 and stats["reports"] == 1
    # Ngozi joined this week and hasn't posted yet; Tunde has.
    assert data["waiting"] == {"requests": 0, "oldest_request": None, "reports": 1, "welcome": 1}
    assert data["discussions"][0]["replies"] == 1 and data["discussions"][0]["author"] == "Tunde Bello"
    assert data["coming_up"][0]["kind"] == "checkin" and data["coming_up"][0]["title"].startswith("Saturday check-in #")
    assert data["growth"][-1]["members"] == 3 and data["growth"][-1]["active"] == 2

    stats = client.get(f"/api/circles/{cid}/manage/analytics", headers=h(verified_user)).json()
    assert stats["since_start"] and stats["tiles"]["members"] == 3 and stats["tiles"]["monthly_active"] == 2
    assert stats["tiles"]["monthly_share"] == 67 and stats["tiles"]["posts_comments"] == 2
    assert stats["series"][-1]["new"] == 3 and stats["series"][-1]["inactive"] == 0
    assert stats["retention"]["joined"] == 0  # Nobody has had a month yet.
    assert client.get(f"/api/circles/{cid}/manage/analytics", params={"months": 5}, headers=h(verified_user)).status_code == 422

    # Moderators get their own home, not the admin console.
    tid = member_id(client, verified_user, "tunde", cid)
    client.put(f"/api/circles/{cid}/manage/members/{tid}/role", json={"role": "moderator"}, headers=h(verified_user))
    assert client.get(f"/api/circles/{cid}/manage/overview", headers=h(tunde)).status_code == 403
    assert client.get(f"/api/circles/{cid}/manage/analytics", headers=h(tunde)).status_code == 403
    home = client.get(f"/api/circles/{cid}/manage/home", headers=h(tunde)).json()
    assert home["first_name"] == "Tunde" and home["role"] == "moderator" and home["owner_name"] == "Adaeze Okafor"
    assert home["open_reports"] == 1 and home["to_welcome"] == 1 and home["welcome"][0]["person"]["username"] == "ngozi"
    assert home["rules"] == ["Be kind", "No selling"]
    assert client.get(f"/api/circles/{cid}/manage/home", headers=h(ngozi)).status_code == 403


def test_activity_log_titles_roles_and_filters(client, verified_user, outbox, db):
    tunde, ngozi, cid = _setup(client, verified_user, outbox, db)
    tid, nid = member_id(client, verified_user, "tunde", cid), member_id(client, verified_user, "ngozi", cid)
    client.put(f"/api/circles/{cid}/manage/members/{tid}/role", json={"role": "moderator"}, headers=h(verified_user))
    client.post(f"/api/circles/{cid}/manage/members/{nid}/action", json={"action": "warn", "reason": "Be kind"}, headers=h(tunde))
    client.post(f"/api/circles/{cid}/manage/members/{nid}/action", json={"action": "mute", "days": 1}, headers=h(tunde))
    changed = client.put(f"/api/circles/{cid}", json=circle_body(rules="Be kind", visibility="private", weekly_checkins=True), headers=h(verified_user))
    assert changed.status_code == 200, changed.text
    # Saving without changes adds nothing.
    client.put(f"/api/circles/{cid}", json=circle_body(rules="Be kind", visibility="private", weekly_checkins=True), headers=h(verified_user))

    log = client.get(f"/api/circles/{cid}/manage/log", headers=h(verified_user)).json()
    assert [(e["title"], e["moderator_role"]) for e in log] == [
        ("Changed settings", "owner"),
        ("Muted member for 1 day", "moderator"),
        ("Warned member", "moderator"),
        ("Appointed moderator", "owner"),
    ]
    assert log[0]["changed"] == "Rules · New members need approval" and log[2]["target"] == "Ngozi Adeyemi"

    by_tunde = client.get(f"/api/circles/{cid}/manage/log", params={"actor": tid}, headers=h(verified_user)).json()
    assert [e["action"] for e in by_tunde] == ["mute", "warn"]
    roles = client.get(f"/api/circles/{cid}/manage/log", params={"kind": "roles", "days": 30}, headers=h(verified_user)).json()
    assert [e["title"] for e in roles] == ["Appointed moderator"]
    assert client.get(f"/api/circles/{cid}/manage/log", params={"days": 12}, headers=h(verified_user)).status_code == 422
    people = client.get(f"/api/circles/{cid}/manage/log/people", headers=h(verified_user)).json()
    assert [p["name"] for p in people] == ["Adaeze Okafor", "Tunde Bello"]

    # Ending the role: the log says so, and Tunde sees why he can't manage any more.
    client.put(f"/api/circles/{cid}/manage/members/{tid}/role", json={"role": "member"}, headers=h(verified_user))
    assert client.get(f"/api/circles/{cid}/manage/log", headers=h(verified_user)).json()[0]["title"] == "Ended moderator role"
    mine = client.get(f"/api/circles/{cid}", headers=h(tunde)).json()
    assert not mine["can_moderate"] and mine["role_ended"]["by"] == "Adaeze Okafor" and mine["role_ended"]["role"] == "moderator"
    assert client.get(f"/api/circles/{cid}", headers=h(ngozi)).json()["role_ended"] is None


def test_switcher_lists_circles_you_run_with_what_is_waiting(client, verified_user, outbox, db):
    tunde, ngozi, cid = _setup(client, verified_user, outbox, db)
    private = make_circle(client, verified_user, name="Lagos Tech Women", visibility="private")
    join(client, tunde, private["id"], answer="I'd like to learn with you")
    pid = post(client, tunde, circle_id=cid).json()["id"]
    client.post("/api/reports", json={"target_type": "post", "target_id": pid, "reason": "spam", "details": "Selling"}, headers=h(ngozi))

    rows = client.get("/api/circles/managing", headers=h(verified_user)).json()
    assert [(r["name"], r["role"], r["waiting"]) for r in rows] == [("Frontend Builders", "owner", 1), ("Lagos Tech Women", "owner", 1)]
    assert client.get("/api/circles/managing", headers=h(ngozi)).json() == []


def test_moderator_warns_from_a_report(client, verified_user, outbox, db):
    tunde, ngozi, cid = _setup(client, verified_user, outbox, db)
    tid = member_id(client, verified_user, "tunde", cid)
    client.put(f"/api/circles/{cid}/manage/members/{tid}/role", json={"role": "moderator"}, headers=h(verified_user))
    pid = post(client, ngozi, circle_id=cid, body="This is a stupid question honestly").json()["id"]
    client.post("/api/reports", json={"target_type": "post", "target_id": pid, "reason": "harassment", "details": "Rude"}, headers=h(verified_user))

    warned = client.post(f"/api/circles/{cid}/manage/reports/decide", json={"target_type": "post", "target_id": pid, "decision": "warn"}, headers=h(tunde))
    assert warned.status_code == 200 and warned.json() == {"status": "resolved"}
    row = next(r for r in client.get(f"/api/circles/{cid}/manage/members", headers=h(verified_user)).json()["members"] if r["person"]["username"] == "ngozi")
    assert row["warnings"] == 1
    assert client.get(f"/api/circles/{cid}/manage/reports", headers=h(tunde)).json() == []
    assert client.get(f"/api/circles/{cid}/manage/log", headers=h(verified_user)).json()[0]["title"] == "Warned member"
