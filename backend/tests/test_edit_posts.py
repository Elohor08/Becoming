"""Editing your own posts and replies, Step 40."""

from tests.test_circles import join, make_circle
from tests.test_community import onboard_everyone, post
from tests.test_journeys import h, other_member


def test_edit_post_keeps_encouragements_and_marks_it_edited(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    pid = post(client, verified_user).json()["id"]
    client.put(f"/api/posts/{pid}/encourage", headers=h(tunde))
    client.post(f"/api/posts/{pid}/comments", json={"body": "Well done!"}, headers=h(tunde))

    # Saving the same words changes nothing.
    same = client.patch(f"/api/posts/{pid}", json={"body": "Shipped my first page today."}, headers=h(verified_user)).json()
    assert same["edited"] is False

    edited = client.patch(f"/api/posts/{pid}", json={"body": "  Shipped my first two pages today.  ", "link": "example.com/work"}, headers=h(verified_user))
    assert edited.status_code == 200, edited.text
    body = edited.json()
    assert body["body"] == "Shipped my first two pages today."
    assert body["link"] == "https://example.com/work"
    assert body["edited"] is True
    assert body["encourage_count"] == 1 and body["reply_count"] == 1

    seen = client.get(f"/api/posts/{pid}", headers=h(tunde)).json()
    assert seen["body"] == "Shipped my first two pages today." and seen["edited"] is True

    # Only the author edits, and the usual rules apply.
    assert client.patch(f"/api/posts/{pid}", json={"body": "Mine now"}, headers=h(tunde)).status_code == 404
    assert client.patch(f"/api/posts/{pid}", json={"body": "   "}, headers=h(verified_user)).status_code == 422
    assert client.patch(f"/api/posts/{pid}", json={"body": "x", "link": "a b"}, headers=h(verified_user)).status_code == 422
    assert client.patch(f"/api/posts/{pid}", json={"body": "x" * 2001}, headers=h(verified_user)).status_code == 422


def test_edit_reply_and_its_rules(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    pid = post(client, verified_user).json()["id"]
    reply = client.post(f"/api/posts/{pid}/comments", json={"body": "Grat work"}, headers=h(tunde)).json()
    assert reply["edited"] is False

    fixed = client.patch(f"/api/comments/{reply['id']}", json={"body": "Great work"}, headers=h(tunde))
    assert fixed.status_code == 200, fixed.text
    assert fixed.json()["body"] == "Great work" and fixed.json()["edited"] is True
    listed = client.get(f"/api/posts/{pid}/comments", headers=h(verified_user)).json()
    flat = [r for r in (listed["replies"] if isinstance(listed, dict) else listed)]
    assert any(r["id"] == reply["id"] and r["body"] == "Great work" and r["edited"] for r in flat)

    assert client.patch(f"/api/comments/{reply['id']}", json={"body": "Hijacked"}, headers=h(verified_user)).status_code == 404
    assert client.patch(f"/api/comments/{reply['id']}", json={"body": "  "}, headers=h(tunde)).status_code == 422

    client.delete(f"/api/comments/{reply['id']}", headers=h(tunde))
    assert client.patch(f"/api/comments/{reply['id']}", json={"body": "Back"}, headers=h(tunde)).status_code == 404


def test_muted_members_cannot_edit_in_their_circle(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    circle = make_circle(client, verified_user)
    join(client, tunde, circle["id"])
    pid = post(client, tunde, circle_id=circle["id"]).json()["id"]
    rid = client.post(f"/api/posts/{pid}/comments", json={"body": "Me again"}, headers=h(tunde)).json()["id"]
    for m in db.circle_members.docs:
        if m["role"] == "member":
            m["status"] = "muted"
    assert client.patch(f"/api/posts/{pid}", json={"body": "Changed"}, headers=h(tunde)).status_code == 403
    assert client.patch(f"/api/comments/{rid}", json={"body": "Changed"}, headers=h(tunde)).status_code == 403
