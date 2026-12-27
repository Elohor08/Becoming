"""Step 10: notifications, blocking, reports and running a circle."""

from tests.test_circles import join, make_circle
from tests.test_community import feed, onboard_everyone, post, third_member
from tests.test_journeys import h, other_member


def notes(client, auth, tab="all"):
    response = client.get("/api/notifications", params={"tab": tab}, headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def unread(client, auth):
    return client.get("/api/notifications/unread-count", headers=h(auth)).json()["count"]


def member_id(client, auth, username, circle_id):
    members = client.get(f"/api/circles/{circle_id}/members", headers=h(auth)).json()
    return next(m["person"]["id"] for m in members if m["person"]["username"] == username)


# Notifications


def test_encouragements_group_and_replies_notify(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    onboard_everyone(db)
    pid = post(client, verified_user, body="Shipped my portfolio today.").json()["id"]

    client.put(f"/api/posts/{pid}/encourage", headers=h(tunde))
    client.put(f"/api/posts/{pid}/encourage", headers=h(ngozi))
    client.put(f"/api/posts/{pid}/encourage", headers=h(verified_user))  # Your own: no notification.
    items = notes(client, verified_user)
    assert len(items) == 1
    assert items[0]["kind"] == "post_encouraged" and items[0]["actor"]["username"] == "ngozi" and items[0]["others"] == 1
    assert items[0]["snippet"] == "Shipped my portfolio today." and items[0]["link"] == f"/community/posts/{pid}"

    # Taking it back drops out of the group.
    client.delete(f"/api/posts/{pid}/encourage", headers=h(ngozi))
    assert notes(client, verified_user)[0]["actor"]["username"] == "tunde"

    reply = client.post(f"/api/posts/{pid}/comments", json={"body": "Well done!"}, headers=h(tunde)).json()
    client.post(f"/api/posts/{pid}/comments", json={"body": "Thanks", "parent_id": reply["id"]}, headers=h(verified_user))
    assert notes(client, verified_user)[0]["kind"] == "post_reply"
    assert notes(client, tunde)[0]["kind"] == "comment_reply"

    assert unread(client, verified_user) == 2
    assert notes(client, verified_user, "circles") == []
    assert client.post("/api/notifications/read-all", headers=h(verified_user)).status_code == 204
    assert unread(client, verified_user) == 0


def test_follow_notifies_and_settings_switch_it_off(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    client.post("/api/people/adaeze/follow", headers=h(tunde))
    first = notes(client, verified_user)
    assert first[0]["kind"] == "new_follower" and first[0]["link"] == "/u/tunde"
    client.post(f"/api/notifications/{first[0]['id']}/read", headers=h(verified_user))
    assert unread(client, verified_user) == 0

    settings = client.get("/api/settings", headers=h(tunde)).json()
    settings["notifications"]["followers"]["in_app"] = False
    client.put("/api/settings", json={"privacy": settings["privacy"], "notifications": settings["notifications"]}, headers=h(tunde))
    client.post("/api/people/tunde/follow", headers=h(verified_user))
    assert notes(client, tunde) == []


def test_circle_notifications(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    circle = make_circle(client, verified_user, visibility="private")
    join(client, tunde, circle["id"])
    asked = notes(client, verified_user, "circles")
    assert asked[0]["kind"] == "join_request" and asked[0]["link"].endswith("/manage/requests")
    rid = client.get(f"/api/circles/{circle['id']}/requests", headers=h(verified_user)).json()[0]["id"]
    client.post(f"/api/circles/{circle['id']}/requests/{rid}", json={"decision": "approve"}, headers=h(verified_user))
    got = notes(client, tunde)
    assert got[0]["kind"] == "request_approved" and got[0]["circle"]["name"] == "Frontend Builders"


# Blocking


def test_blocking_hides_both_ways(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    client.post("/api/people/tunde/follow", headers=h(verified_user))
    client.post("/api/people/adaeze/follow", headers=h(tunde))
    pid = post(client, tunde, body="Tunde's public post").json()["id"]
    mine = post(client, verified_user, body="Adaeze's public post").json()["id"]

    assert client.post("/api/people/tunde/block", headers=h(verified_user)).status_code == 204
    assert client.post("/api/people/adaeze/block", headers=h(verified_user)).status_code == 422
    assert db.follows.docs == []
    assert [b["username"] for b in client.get("/api/people/blocked", headers=h(verified_user)).json()] == ["tunde"]

    # Neither sees the other's profile or posts.
    assert client.get("/api/profile/u/tunde", headers=h(verified_user)).status_code == 404
    assert client.get("/api/profile/u/adaeze", headers=h(tunde)).status_code == 404
    assert client.get(f"/api/posts/{pid}", headers=h(verified_user)).status_code == 404
    assert client.get(f"/api/posts/{mine}", headers=h(tunde)).status_code == 404
    assert pid not in [p["id"] for p in feed(client, verified_user)]
    assert mine not in [p["id"] for p in feed(client, tunde)]
    assert client.post("/api/people/adaeze/follow", headers=h(tunde)).status_code == 404
    assert client.put(f"/api/posts/{mine}/encourage", headers=h(tunde)).status_code == 404

    client.delete("/api/people/tunde/block", headers=h(verified_user))
    assert client.get("/api/profile/u/tunde", headers=h(verified_user)).status_code == 200


def test_blocked_people_vanish_inside_circles(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    circle = make_circle(client, verified_user)
    join(client, tunde, circle["id"])
    theirs = post(client, tunde, circle_id=circle["id"], body="From Tunde").json()["id"]
    mine = post(client, verified_user, circle_id=circle["id"], body="From Adaeze").json()["id"]
    client.post(f"/api/posts/{mine}/comments", json={"body": "Reply from Tunde"}, headers=h(tunde))
    client.post("/api/people/adaeze/block", headers=h(tunde))

    listed = [p["id"] for p in client.get(f"/api/circles/{circle['id']}/posts", headers=h(verified_user)).json()]
    assert listed == [mine]
    assert client.get(f"/api/posts/{mine}/comments", headers=h(verified_user)).json() == []
    assert [p["id"] for p in client.get(f"/api/circles/{circle['id']}/posts", headers=h(tunde)).json()] == [theirs]


# Reports


def test_reports_go_to_circle_moderators_without_reporter(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    onboard_everyone(db)
    circle = make_circle(client, verified_user)
    join(client, tunde, circle["id"])
    join(client, ngozi, circle["id"])
    pid = post(client, tunde, circle_id=circle["id"], body="DM me for a guaranteed job, ₦50k fee").json()["id"]

    assert client.post("/api/reports", json={"target_type": "post", "target_id": pid, "reason": "spam"}, headers=h(tunde)).status_code == 422
    sent = client.post("/api/reports", json={"target_type": "post", "target_id": pid, "reason": "spam", "details": "Scam"}, headers=h(ngozi))
    assert sent.status_code == 201 and "moderators" in sent.json()["message"]
    # Reporting again updates the same report.
    client.post("/api/reports", json={"target_type": "post", "target_id": pid, "reason": "spam"}, headers=h(ngozi))
    assert len(db.reports.docs) == 1

    assert client.get(f"/api/circles/{circle['id']}/manage/reports", headers=h(ngozi)).status_code == 403
    queue = client.get(f"/api/circles/{circle['id']}/manage/reports", headers=h(verified_user)).json()
    assert len(queue) == 1 and queue[0]["count"] == 1 and queue[0]["reason_label"] == "Spam or selling"
    assert queue[0]["person"]["username"] == "tunde"
    assert "ngozi" not in str(queue)  # Never who reported it.
    assert client.get(f"/api/circles/{circle['id']}", headers=h(verified_user)).json()["open_reports"] == 1

    decided = client.post(
        f"/api/circles/{circle['id']}/manage/reports/decide",
        json={"target_type": "post", "target_id": pid, "decision": "remove_and_member", "note": "Selling breaks rule 3"},
        headers=h(verified_user),
    )
    assert decided.status_code == 200, decided.text
    assert client.get(f"/api/posts/{pid}", headers=h(verified_user)).status_code == 404
    assert client.get(f"/api/circles/{circle['id']}", headers=h(tunde)).json()["membership"] == "none"
    told = {n["kind"] for n in notes(client, tunde)}
    assert {"content_removed", "mod_action"} <= told
    removed = client.get(f"/api/circles/{circle['id']}/manage/log", params={"removed_only": True}, headers=h(verified_user)).json()
    assert removed[0]["content"]["body"].startswith("DM me")
    assert client.get(f"/api/circles/{circle['id']}/manage/reports", headers=h(verified_user)).json() == []


def test_report_member_and_circle_and_dismiss(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    circle = make_circle(client, verified_user)
    join(client, tunde, circle["id"])
    ok = client.post("/api/reports", json={"target_type": "member", "target_id": "adaeze", "reason": "fake_account", "circle_id": circle["id"]}, headers=h(tunde))
    assert ok.status_code == 201
    general = client.post("/api/reports", json={"target_type": "circle", "target_id": circle["id"], "reason": "hate"}, headers=h(tunde))
    assert "Becoming team" in general.json()["message"]
    # Adaeze can't act on a report about herself as owner... but she can see and dismiss it.
    queue = client.get(f"/api/circles/{circle['id']}/manage/reports", headers=h(verified_user)).json()
    assert [r["target_type"] for r in queue] == ["member"]
    client.post(
        f"/api/circles/{circle['id']}/manage/reports/decide",
        json={"target_type": "member", "target_id": queue[0]["target_id"], "decision": "dismiss"},
        headers=h(verified_user),
    )
    assert client.get(f"/api/circles/{circle['id']}/manage/reports", headers=h(verified_user)).json() == []


# Running a circle


def test_roles_and_permissions(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    circle = make_circle(client, verified_user)
    cid = circle["id"]
    join(client, tunde, cid)
    join(client, ngozi, cid)
    tid, nid = member_id(client, verified_user, "tunde", cid), member_id(client, verified_user, "ngozi", cid)
    me = member_id(client, verified_user, "adaeze", cid)

    assert client.get(f"/api/circles/{cid}/manage/members", headers=h(tunde)).status_code == 403
    made = client.put(f"/api/circles/{cid}/manage/members/{tid}/role", json={"role": "moderator"}, headers=h(verified_user))
    assert made.json() == {"role": "moderator"}
    assert notes(client, tunde)[0]["kind"] == "role_changed"

    rows = client.get(f"/api/circles/{cid}/manage/members", headers=h(tunde)).json()["members"]
    assert [(r["person"]["username"], r["role"]) for r in rows] == [("adaeze", "owner"), ("tunde", "moderator"), ("ngozi", "member")]

    # A moderator can warn and mute, but not remove, change roles or touch the owner.
    assert client.post(f"/api/circles/{cid}/manage/members/{nid}/action", json={"action": "warn", "reason": "Be kind"}, headers=h(tunde)).status_code == 200
    assert client.post(f"/api/circles/{cid}/manage/members/{nid}/action", json={"action": "remove"}, headers=h(tunde)).status_code == 403
    assert client.put(f"/api/circles/{cid}/manage/members/{nid}/role", json={"role": "moderator"}, headers=h(tunde)).status_code == 403
    assert client.post(f"/api/circles/{cid}/manage/members/{me}/action", json={"action": "warn"}, headers=h(tunde)).status_code == 403
    assert client.post(f"/api/circles/{cid}/manage/members/{tid}/action", json={"action": "warn"}, headers=h(tunde)).status_code == 422

    muted = client.post(f"/api/circles/{cid}/manage/members/{nid}/action", json={"action": "mute", "days": 7}, headers=h(tunde))
    assert muted.status_code == 200
    row = next(r for r in client.get(f"/api/circles/{cid}/manage/members", headers=h(verified_user)).json()["members"] if r["person"]["username"] == "ngozi")
    assert row["status"] == "muted" and row["warnings"] == 1 and row["muted_until"]
    assert post(client, ngozi, circle_id=cid).status_code == 403
    told = notes(client, ngozi)[0]
    assert told["kind"] == "mod_action" and told["action"] == "mute" and told["days"] == 7

    client.post(f"/api/circles/{cid}/manage/members/{nid}/action", json={"action": "unmute"}, headers=h(tunde))
    assert post(client, ngozi, circle_id=cid).status_code == 201

    log = client.get(f"/api/circles/{cid}/manage/log", headers=h(verified_user)).json()
    assert [entry["action"] for entry in log] == ["unmute", "mute", "warn", "role"]


def test_ban_remove_and_unban(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    circle = make_circle(client, verified_user)
    cid = circle["id"]
    join(client, tunde, cid)
    tid = member_id(client, verified_user, "tunde", cid)
    for body in ("one", "two"):
        post(client, tunde, circle_id=cid, body=body)

    banned = client.post(f"/api/circles/{cid}/manage/members/{tid}/action", json={"action": "ban", "reason": "Spam", "remove_recent": True}, headers=h(verified_user))
    assert banned.json() == {"action": "ban", "member_count": 1, "removed": 2}
    assert client.get(f"/api/circles/{cid}", headers=h(tunde)).status_code == 404
    assert join(client, tunde, cid).status_code == 404
    banned_rows = client.get(f"/api/circles/{cid}/manage/members", params={"status": "banned"}, headers=h(verified_user)).json()["members"]
    assert [r["person"]["username"] for r in banned_rows] == ["tunde"]
    assert client.post(f"/api/circles/{cid}/manage/members/{tid}/action", json={"action": "mute"}, headers=h(verified_user)).status_code == 422

    client.post(f"/api/circles/{cid}/manage/members/{tid}/action", json={"action": "unban"}, headers=h(verified_user))
    assert join(client, tunde, cid).json()["membership"] == "member"
    client.post(f"/api/circles/{cid}/manage/members/{tid}/action", json={"action": "remove"}, headers=h(verified_user))
    assert client.get(f"/api/circles/{cid}", headers=h(tunde)).json()["membership"] == "none"


def test_only_owner_makes_admins_and_admins_cant_touch_admins(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    circle = make_circle(client, verified_user)
    cid = circle["id"]
    join(client, tunde, cid)
    join(client, ngozi, cid)
    tid, nid = member_id(client, verified_user, "tunde", cid), member_id(client, verified_user, "ngozi", cid)
    client.put(f"/api/circles/{cid}/manage/members/{tid}/role", json={"role": "admin"}, headers=h(verified_user))
    assert client.put(f"/api/circles/{cid}/manage/members/{nid}/role", json={"role": "admin"}, headers=h(tunde)).status_code == 403
    assert client.put(f"/api/circles/{cid}/manage/members/{nid}/role", json={"role": "moderator"}, headers=h(tunde)).status_code == 200
    client.put(f"/api/circles/{cid}/manage/members/{nid}/role", json={"role": "admin"}, headers=h(verified_user))
    assert client.post(f"/api/circles/{cid}/manage/members/{nid}/action", json={"action": "remove"}, headers=h(tunde)).status_code == 403


def test_approve_all_and_moderator_removes_post(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    onboard_everyone(db)
    circle = make_circle(client, verified_user, visibility="private")
    cid = circle["id"]
    join(client, tunde, cid, answer="hi")
    join(client, ngozi, cid, answer="hello")
    done = client.post(f"/api/circles/{cid}/manage/requests/approve-all", headers=h(verified_user)).json()
    assert done == {"approved": 2, "member_count": 3}

    pid = post(client, tunde, circle_id=cid, body="Off-topic crypto signals").json()["id"]
    assert client.post(f"/api/circles/{cid}/manage/content/remove", json={"target_type": "post", "target_id": pid}, headers=h(ngozi)).status_code == 403
    gone = client.post(f"/api/circles/{cid}/manage/content/remove", json={"target_type": "post", "target_id": pid, "reason": "Off-topic"}, headers=h(verified_user))
    assert gone.status_code == 200
    assert client.get(f"/api/posts/{pid}", headers=h(tunde)).status_code == 404
    assert notes(client, tunde)[0]["kind"] == "content_removed"


def test_deleting_account_clears_safety_records(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    client.post("/api/people/adaeze/block", headers=h(tunde))
    client.post("/api/people/tunde/follow", headers=h(verified_user))  # Blocked: refused.
    client.post("/api/reports", json={"target_type": "member", "target_id": "tunde", "reason": "spam"}, headers=h(verified_user))
    client.post("/api/settings/delete-account", json={"password": "password123"}, headers=h(verified_user))
    assert db.blocks.docs == [] and db.reports.docs == []
