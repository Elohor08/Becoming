"""Growth Circles and replies, Step 9: creating and joining circles, private
circles and join requests, circle posts and check-ins, replies, and who can
see what."""

from tests.test_community import feed, onboard_everyone, post, third_member
from tests.test_journeys import h, other_member


def circle_body(**fields):
    return {
        "name": "Frontend Builders",
        "purpose": "People learning to build websites, sharing progress every week.",
        "category": "career",
        "colour": "sky",
        **fields,
    }


def make_circle(client, auth, **fields):
    response = client.post("/api/circles", json=circle_body(**fields), headers=h(auth))
    assert response.status_code == 201, response.text
    return response.json()


def join(client, auth, circle_id, **body):
    return client.post(f"/api/circles/{circle_id}/join", json=body, headers=h(auth))


# Creating and finding circles


def test_create_circle_makes_the_creator_owner(client, verified_user):
    circle = make_circle(client, verified_user, rules="1. Be kind\n- Share what you tried\n\n", rules_required=True)
    assert circle["membership"] == "member" and circle["role"] == "owner"
    assert circle["can_manage"] and circle["can_moderate"] and circle["member_count"] == 1
    assert circle["rules"] == ["Be kind", "Share what you tried"]

    # Names are unique, ignoring case and extra spaces.
    again = client.post("/api/circles", json=circle_body(name="  frontend   builders "), headers=h(verified_user))
    assert again.status_code == 409
    assert client.post("/api/circles", json=circle_body(name="Hi"), headers=h(verified_user)).status_code == 422
    assert client.post("/api/circles", json=circle_body(category="nope"), headers=h(verified_user)).status_code == 422


def test_directory_tabs_search_and_suggestions(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    make_circle(client, tunde, name="Python Learners", topic="Learn Python", based_on="journey")
    make_circle(client, tunde, name="Money Habits", category="finance", purpose="Saving a little every week, together.")
    client.put("/api/profile/me", json={"name": "Adaeze Okafor", "username": "adaeze", "interests": ["finance"]}, headers=h(verified_user))

    suggested = client.get("/api/circles", headers=h(verified_user)).json()
    assert suggested["my_count"] == 0
    assert suggested["circles"][0]["name"] == "Money Habits"  # Matches her interest first.

    by_topic = client.get("/api/circles", params={"tab": "all", "topic": "python"}, headers=h(verified_user)).json()["circles"]
    assert [c["name"] for c in by_topic] == ["Python Learners"]
    found = client.get("/api/circles", params={"tab": "all", "q": "money"}, headers=h(verified_user)).json()["circles"]
    assert [c["name"] for c in found] == ["Money Habits"]
    mine = client.get("/api/circles", params={"tab": "mine"}, headers=h(tunde)).json()
    assert mine["my_count"] == 2 and len(mine["circles"]) == 2
    assert client.get("/api/circles", params={"topic": "nope"}, headers=h(verified_user)).status_code == 422


def test_only_managers_change_settings_and_only_the_owner_deletes(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    circle = make_circle(client, verified_user)
    join(client, tunde, circle["id"])
    assert client.put(f"/api/circles/{circle['id']}", json=circle_body(name="Taken Over"), headers=h(tunde)).status_code == 403
    changed = client.put(f"/api/circles/{circle['id']}", json=circle_body(name="Web Builders"), headers=h(verified_user))
    assert changed.status_code == 200 and changed.json()["name"] == "Web Builders"
    assert client.delete(f"/api/circles/{circle['id']}", headers=h(tunde)).status_code == 403
    assert client.delete(f"/api/circles/{circle['id']}", headers=h(verified_user)).status_code == 204
    assert client.get(f"/api/circles/{circle['id']}", headers=h(tunde)).status_code == 404


# Joining and leaving


def test_join_public_circle_with_rules_and_leave(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    circle = make_circle(client, verified_user, rules="Be kind", rules_required=True)
    assert join(client, tunde, circle["id"]).status_code == 422  # Must agree to the rules.
    joined = join(client, tunde, circle["id"], agree_rules=True).json()
    assert joined["membership"] == "member" and joined["role"] == "member" and joined["member_count"] == 2

    members = client.get(f"/api/circles/{circle['id']}/members", headers=h(tunde)).json()
    assert [(m["person"]["username"], m["role"]) for m in members] == [("adaeze", "owner"), ("tunde", "member")]

    left = client.delete(f"/api/circles/{circle['id']}/join", headers=h(tunde)).json()
    assert left["membership"] == "none" and left["member_count"] == 1
    # The owner can't leave without handing the circle on.
    assert client.delete(f"/api/circles/{circle['id']}/join", headers=h(verified_user)).status_code == 422


def test_private_circle_requests_answers_and_approval(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    circle = make_circle(client, verified_user, visibility="private", join_question="What are you working on?")
    cid = circle["id"]

    # Outsiders see the summary only.
    outside = client.get(f"/api/circles/{cid}", headers=h(tunde)).json()
    assert outside["membership"] == "none" and outside["member_preview"] == [] and outside["rules"] == []
    assert client.get(f"/api/circles/{cid}/members", headers=h(tunde)).status_code == 403
    assert client.get(f"/api/circles/{cid}/posts", headers=h(tunde)).status_code == 403

    assert join(client, tunde, cid).status_code == 422  # The question needs an answer.
    asked = join(client, tunde, cid, answer="A portfolio site").json()
    assert asked["membership"] == "pending" and asked["member_count"] == 1
    join(client, ngozi, cid, answer="Learning CSS")

    assert client.get(f"/api/circles/{cid}/requests", headers=h(tunde)).status_code == 403
    requests = client.get(f"/api/circles/{cid}/requests", headers=h(verified_user)).json()
    assert [(r["person"]["username"], r["answer"]) for r in requests] == [("tunde", "A portfolio site"), ("ngozi", "Learning CSS")]
    assert client.get(f"/api/circles/{cid}", headers=h(verified_user)).json()["pending_requests"] == 2

    approved = client.post(f"/api/circles/{cid}/requests/{requests[0]['id']}", json={"decision": "approve"}, headers=h(verified_user))
    assert approved.json() == {"status": "approved", "member_count": 2}
    client.post(f"/api/circles/{cid}/requests/{requests[1]['id']}", json={"decision": "decline"}, headers=h(verified_user))
    again = client.post(f"/api/circles/{cid}/requests/{requests[1]['id']}", json={"decision": "approve"}, headers=h(verified_user))
    assert again.status_code == 404  # Already answered.

    assert client.get(f"/api/circles/{cid}", headers=h(tunde)).json()["membership"] == "member"
    assert client.get(f"/api/circles/{cid}", headers=h(ngozi)).json()["membership"] == "none"
    assert client.get(f"/api/circles/{cid}/posts", headers=h(tunde)).status_code == 200


def test_banned_members_cannot_find_the_circle(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    circle = make_circle(client, verified_user)
    join(client, tunde, circle["id"])
    for m in db.circle_members.docs:
        if m["role"] == "member":
            m["status"] = "banned"
    assert client.get(f"/api/circles/{circle['id']}", headers=h(tunde)).status_code == 404
    assert join(client, tunde, circle["id"]).status_code == 404
    assert client.get("/api/circles", params={"tab": "all"}, headers=h(tunde)).json()["circles"] == []


# Circle posts


def test_circle_posts_stay_inside_the_circle(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    onboard_everyone(db)
    circle = make_circle(client, verified_user)
    join(client, tunde, circle["id"])

    assert post(client, ngozi, circle_id=circle["id"]).status_code == 403  # Not a member.
    made = post(client, tunde, circle_id=circle["id"], body="Stuck on flexbox, any tips?", type="question")
    assert made.status_code == 201, made.text
    assert made.json()["circle"]["name"] == "Frontend Builders"
    pid = made.json()["id"]

    assert client.get(f"/api/posts/{pid}", headers=h(verified_user)).status_code == 200
    assert client.get(f"/api/posts/{pid}", headers=h(ngozi)).status_code in (403, 404)
    assert pid not in [p["id"] for p in feed(client, ngozi)]
    assert pid in [p["id"] for p in feed(client, verified_user, view="circles")]
    assert client.put(f"/api/posts/{pid}/save", headers=h(ngozi)).status_code in (403, 404)

    listed = client.get(f"/api/circles/{circle['id']}/posts", headers=h(tunde)).json()
    assert [p["id"] for p in listed] == [pid]
    discussions = client.get("/api/community/discussions", headers=h(verified_user)).json()
    assert discussions["has_circles"] and [p["id"] for p in discussions["posts"]] == [pid]
    assert client.get("/api/community/discussions", headers=h(ngozi)).json() == {"posts": [], "has_circles": False}

    # After leaving, the post is out of reach.
    client.delete(f"/api/circles/{circle['id']}/join", headers=h(tunde))
    assert client.get(f"/api/posts/{pid}", headers=h(tunde)).status_code == 200  # Still the author.
    client.delete(f"/api/circles/{circle['id']}/join", headers=h(verified_user))  # Owner: refused, stays.
    assert client.get(f"/api/posts/{pid}", headers=h(verified_user)).status_code == 200


def test_muted_members_can_read_but_not_post_or_reply(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    circle = make_circle(client, verified_user)
    join(client, tunde, circle["id"])
    pid = post(client, verified_user, circle_id=circle["id"]).json()["id"]
    for m in db.circle_members.docs:
        if m["role"] == "member":
            m["status"] = "muted"
    assert client.get(f"/api/circles/{circle['id']}/posts", headers=h(tunde)).status_code == 200
    assert client.get(f"/api/circles/{circle['id']}", headers=h(tunde)).json()["muted"] is True
    assert post(client, tunde, circle_id=circle["id"]).status_code == 403
    assert client.post(f"/api/posts/{pid}/comments", json={"body": "Hi"}, headers=h(tunde)).status_code == 403


def test_weekly_checkins(client, verified_user, outbox, db):
    onboard_everyone(db)
    plain = make_circle(client, verified_user, name="No Checkins")
    assert post(client, verified_user, circle_id=plain["id"], checkin=True).status_code == 422
    assert post(client, verified_user, checkin=True).status_code == 422  # Check-ins belong to a circle.

    circle = make_circle(client, verified_user, weekly_checkins=True)
    before = client.get(f"/api/circles/{circle['id']}/checkin", headers=h(verified_user)).json()
    assert before["enabled"] and before["done_this_week"] is False
    made = post(client, verified_user, circle_id=circle["id"], checkin=True, body="This week: finished the navbar.")
    assert made.status_code == 201 and made.json()["checkin"] is True
    assert client.get(f"/api/circles/{circle['id']}/checkin", headers=h(verified_user)).json()["done_this_week"] is True
    tab = client.get(f"/api/circles/{circle['id']}/posts", params={"tab": "checkins"}, headers=h(verified_user)).json()
    assert [p["id"] for p in tab] == [made.json()["id"]]


def test_resources_tab_and_helpful_sort(client, verified_user, outbox, db):
    onboard_everyone(db)
    circle = make_circle(client, verified_user)
    cid = circle["id"]
    post(client, verified_user, circle_id=cid, body="Plain update")
    res = post(client, verified_user, circle_id=cid, type="resource", body="Great CSS guide", link="example.com/css").json()
    tab = client.get(f"/api/circles/{cid}/posts", params={"tab": "resources"}, headers=h(verified_user)).json()
    assert [p["id"] for p in tab] == [res["id"]]
    assert client.get(f"/api/circles/{cid}", headers=h(verified_user)).json()["resource_count"] == 1
    client.post(f"/api/posts/{res['id']}/comments", json={"body": "Thanks!"}, headers=h(verified_user))
    helpful = client.get(f"/api/circles/{cid}/posts", params={"sort": "helpful"}, headers=h(verified_user)).json()
    assert helpful[0]["id"] == res["id"]


# Replies


def test_replies_thread_one_level_and_top_reply(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    onboard_everyone(db)
    pid = post(client, verified_user, type="question", body="How do you stay consistent?").json()["id"]

    first = client.post(f"/api/posts/{pid}/comments", json={"body": "Small daily goals."}, headers=h(tunde))
    assert first.status_code == 201 and first.json()["reply_count"] == 1
    fid = first.json()["id"]
    second = client.post(f"/api/posts/{pid}/comments", json={"body": "Same here", "parent_id": fid}, headers=h(ngozi)).json()
    # A reply to a reply joins the same thread.
    deeper = client.post(f"/api/posts/{pid}/comments", json={"body": "Agreed", "parent_id": second["id"]}, headers=h(verified_user)).json()
    assert deeper["parent_id"] == fid
    assert client.post(f"/api/posts/{pid}/comments", json={"body": "   "}, headers=h(tunde)).status_code == 422

    assert client.put(f"/api/comments/{fid}/encourage", headers=h(ngozi)).json() == {"encouraged": True, "encourage_count": 1}
    assert client.put(f"/api/comments/{fid}/encourage", headers=h(ngozi)).json()["encourage_count"] == 1

    threads = client.get(f"/api/posts/{pid}/comments", headers=h(verified_user)).json()
    assert len(threads) == 1 and threads[0]["top"] is True and len(threads[0]["replies"]) == 2
    assert threads[0]["replies"][1]["is_author_of_post"] is True

    cards = feed(client, verified_user)
    card = next(p for p in cards if p["id"] == pid)
    assert card["reply_count"] == 3


def test_deleting_replies_keeps_the_conversation_readable(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    pid = post(client, verified_user).json()["id"]
    parent = client.post(f"/api/posts/{pid}/comments", json={"body": "Parent"}, headers=h(tunde)).json()
    child = client.post(f"/api/posts/{pid}/comments", json={"body": "Child", "parent_id": parent["id"]}, headers=h(verified_user)).json()

    assert client.delete(f"/api/comments/{parent['id']}", headers=h(verified_user)).status_code == 404  # Not hers.
    assert client.delete(f"/api/comments/{parent['id']}", headers=h(tunde)).status_code == 204
    threads = client.get(f"/api/posts/{pid}/comments", headers=h(verified_user)).json()
    assert threads[0]["deleted"] is True and threads[0]["body"] is None and threads[0]["author"] is None
    assert len(threads[0]["replies"]) == 1

    # When the last reply under it goes, the blanked one goes too.
    client.delete(f"/api/comments/{child['id']}", headers=h(verified_user))
    assert client.get(f"/api/posts/{pid}/comments", headers=h(verified_user)).json() == []
    assert client.get(f"/api/posts/{pid}", headers=h(verified_user)).json()["reply_count"] == 0

    # Deleting the post removes its replies.
    client.post(f"/api/posts/{pid}/comments", json={"body": "Another"}, headers=h(tunde))
    client.delete(f"/api/posts/{pid}", headers=h(verified_user))
    assert db.comments.docs == []


def test_replies_on_circle_posts_need_membership(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    circle = make_circle(client, verified_user)
    pid = post(client, verified_user, circle_id=circle["id"]).json()["id"]
    assert client.get(f"/api/posts/{pid}/comments", headers=h(tunde)).status_code in (403, 404)
    assert client.post(f"/api/posts/{pid}/comments", json={"body": "Hi"}, headers=h(tunde)).status_code in (403, 404)
    join(client, tunde, circle["id"])
    assert client.post(f"/api/posts/{pid}/comments", json={"body": "Hi"}, headers=h(tunde)).status_code == 201


# Profiles and deleting an account


def test_shared_circles_only_show_circles_the_viewer_is_in(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    shared = make_circle(client, verified_user)
    make_circle(client, verified_user, name="Her Own Circle")
    join(client, tunde, shared["id"])
    seen = client.get("/api/profile/u/adaeze", headers=h(tunde)).json()["shared_circles"]
    assert seen == [{"id": shared["id"], "name": "Frontend Builders"}]


def test_deleting_an_account_hands_circles_on(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    kept = make_circle(client, verified_user)
    make_circle(client, verified_user, name="Only Me Here")
    join(client, tunde, kept["id"])
    pid = post(client, tunde, circle_id=kept["id"]).json()["id"]
    client.post(f"/api/posts/{pid}/comments", json={"body": "From Adaeze"}, headers=h(verified_user))

    gone = client.post("/api/settings/delete-account", json={"password": "password123"}, headers=h(verified_user))
    assert gone.status_code == 204, gone.text

    circle = client.get(f"/api/circles/{kept['id']}", headers=h(tunde)).json()
    assert circle["role"] == "owner" and circle["member_count"] == 1
    assert [c["name"] for c in db.circles.docs] == ["Frontend Builders"]  # The empty circle went.
    assert client.get(f"/api/posts/{pid}/comments", headers=h(tunde)).json() == []
