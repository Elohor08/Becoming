"""Community, Step 8: following, posts, the feed and Explore, and who can
see what."""

from datetime import datetime, timedelta, timezone

from tests.conftest import bearer, register
from tests.test_journeys import details, h, make_journey, other_member
from tests.test_profile import save_profile
from tests.test_uploads import JPEG, PDF, cloud, complete, send, uploaded  # noqa: F401  (cloud is a fixture)


def third_member(client, outbox, username="ngozi", name="Ngozi Adeyemi"):
    data = register(client, username=username, email=f"{username}@example.com", name=name)
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    return bearer(data["access_token"])


def onboard_everyone(db):
    for user in db.users.docs:
        user["onboarded_at"] = datetime.now(timezone.utc)


def post(client, auth, **fields):
    body = {"type": "progress", "body": "Shipped my first page today.", **fields}
    return client.post("/api/posts", json=body, headers=h(auth))


def feed(client, auth, view="relevant"):
    response = client.get("/api/community/feed", params={"view": view}, headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()["posts"]


def make_private(client, auth, username, name):
    response = client.put("/api/profile/me", json={"name": name, "username": username, "visibility": "private"}, headers=h(auth))
    assert response.status_code == 200, response.text


# Following


def test_follow_unfollow_and_counts(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    followed = client.post("/api/people/adaeze/follow", headers=h(tunde))
    assert followed.status_code == 200 and followed.json() == {"following": True, "followers": 1, "following_count": 0}
    assert client.post("/api/people/adaeze/follow", headers=h(tunde)).json()["followers"] == 1  # Twice is still once.

    profile = client.get("/api/profile/u/adaeze", headers=h(tunde)).json()
    assert profile["followers"] == 1 and profile["is_following"] is True
    assert client.get("/api/profile/u/tunde", headers=h(tunde)).json()["following_count"] == 1

    names = [p["username"] for p in client.get("/api/people/adaeze/followers", headers=h(verified_user)).json()]
    assert names == ["tunde"]
    assert [p["username"] for p in client.get("/api/people/tunde/following", headers=h(verified_user)).json()] == ["adaeze"]

    assert client.delete("/api/people/adaeze/follow", headers=h(tunde)).json()["followers"] == 0
    assert client.post("/api/people/tunde/follow", headers=h(tunde)).status_code == 422  # Not yourself.
    assert client.post("/api/people/nobody/follow", headers=h(tunde)).status_code == 404


def test_private_profiles_cannot_be_followed_and_leave_lists(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    client.post("/api/people/adaeze/follow", headers=h(tunde))
    make_private(client, tunde, "tunde", "Tunde Bello")

    # Tunde no longer appears among Adaeze's followers, and can't be followed.
    assert client.get("/api/people/adaeze/followers", headers=h(verified_user)).json() == []
    assert client.post("/api/people/tunde/follow", headers=h(verified_user)).status_code == 403
    assert client.get("/api/people/tunde/followers", headers=h(verified_user)).status_code == 403
    # Tunde can still see his own lists, and unfollow.
    assert client.get("/api/people/tunde/following", headers=h(tunde)).status_code == 200
    assert client.delete("/api/people/adaeze/follow", headers=h(tunde)).status_code == 200


def test_search_and_suggestions_respect_privacy_and_discovery(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    save_profile(client, verified_user, interests=["career"])
    client.put("/api/profile/me", json={"name": "Tunde Bello", "username": "tunde", "interests": ["career", "finance"]}, headers=h(tunde))
    client.put("/api/profile/me", json={"name": "Ngozi Adeyemi", "username": "ngozi", "interests": ["career"]}, headers=h(ngozi))
    onboard_everyone(db)

    found = client.get("/api/people", params={"q": "tun"}, headers=h(verified_user)).json()
    assert [p["username"] for p in found] == ["tunde"]
    by_interest = {p["username"] for p in client.get("/api/people", params={"interest": "career"}, headers=h(verified_user)).json()}
    assert by_interest == {"tunde", "ngozi"}  # Never yourself.
    assert {p["username"] for p in client.get("/api/people/suggested", headers=h(verified_user)).json()} == {"tunde", "ngozi"}

    # Ngozi turns off discovery; Tunde goes private.
    settings = client.get("/api/settings", headers=h(ngozi)).json()
    settings["privacy"]["discoverable"] = False
    client.put("/api/settings", json=settings, headers=h(ngozi))
    make_private(client, tunde, "tunde", "Tunde Bello")
    assert client.get("/api/people", params={"interest": "career"}, headers=h(verified_user)).json() == []
    assert client.get("/api/people/suggested", headers=h(verified_user)).json() == []
    assert client.get("/api/people", params={"q": "ngozi"}, headers=h(verified_user)).json() == []
    # Not discoverable is not private: her profile still opens and can be followed.
    assert client.post("/api/people/ngozi/follow", headers=h(verified_user)).status_code == 200


def test_people_by_journey_topic_uses_public_journeys_only(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    make_journey(client, tunde, title="Learn Python for data work", visibility="public")
    ngozi = third_member(client, outbox)
    make_journey(client, ngozi, title="Become a Python developer")  # Private.
    make_journey(client, verified_user, title="Learn Python basics")
    onboard_everyone(db)

    found = client.get("/api/people", params={"topic": "python"}, headers=h(verified_user)).json()
    assert [p["username"] for p in found] == ["tunde"]
    explore = client.get("/api/community/explore", headers=h(verified_user)).json()
    python = next(t for t in explore["topics"] if t["key"] == "python")
    assert python["people"] == 1 and python["yours"] == "Learn Python basics"
    assert client.get("/api/people", params={"topic": "nope"}, headers=h(verified_user)).status_code == 422


# Posts


def test_create_post_and_tidy_link(client, verified_user):
    created = post(client, verified_user, type="resource", link="tundekareem.dev/useeffect")
    assert created.status_code == 201, created.text
    data = created.json()
    assert data["link"] == "https://tundekareem.dev/useeffect"
    assert data["author"]["username"] == "adaeze" and data["is_mine"] is True
    assert data["encourage_count"] == 0 and data["saved"] is False
    assert post(client, verified_user, body="   ").status_code == 422
    assert post(client, verified_user, link="javascript:alert(1)").status_code == 422
    assert post(client, verified_user, type="rant").status_code == 422


def test_connected_journey_must_be_your_own_public_journey(client, verified_user, outbox, db):
    private = make_journey(client, verified_user)
    assert post(client, verified_user, journey_id=private["id"]).status_code == 422
    public = make_journey(client, verified_user, title="Run a 10k", category="health", visibility="public")
    data = post(client, verified_user, journey_id=public["id"]).json()
    assert data["journey"]["title"] == "Run a 10k" and data["journey"]["stops_total"] == 3
    assert data["category"] == "health"

    tunde = other_member(client, outbox)
    assert post(client, tunde, journey_id=public["id"]).status_code == 404

    # Making the journey private takes the card off the post.
    db.journeys.docs[-1]["visibility"] = "private"
    shown = client.get(f"/api/posts/{data['id']}", headers=h(tunde)).json()
    assert shown["journey"] is None


def test_sharing_a_milestone_makes_a_win_post(client, verified_user, outbox):
    journey = make_journey(client, verified_user, visibility="public")
    stop = details(client, verified_user, journey["id"])["stops"][0]
    early = post(client, verified_user, type="win", milestone_id=stop["id"])
    assert early.status_code == 422  # Not completed yet.

    complete(client, verified_user, stop["id"])
    shared = post(client, verified_user, type="win", body="Finished the course!", milestone_id=stop["id"]).json()
    assert shared["milestone"] == {"title": "Finish the React course"}
    assert shared["journey"]["stops_reached"] == 1

    # Un-completing the milestone takes it off the post.
    client.put(f"/api/milestones/{stop['id']}/status", json={"completed": False}, headers=h(verified_user))
    tunde = other_member(client, outbox)
    assert client.get(f"/api/posts/{shared['id']}", headers=h(tunde)).json()["milestone"] is None


def test_posts_disappear_while_the_author_is_private(client, verified_user, outbox):
    created = post(client, verified_user).json()
    tunde = other_member(client, outbox)
    assert client.get(f"/api/posts/{created['id']}", headers=h(tunde)).status_code == 200
    make_private(client, verified_user, "adaeze", "Adaeze Okafor")
    assert client.get(f"/api/posts/{created['id']}", headers=h(tunde)).status_code == 404
    assert client.put(f"/api/posts/{created['id']}/encourage", headers=h(tunde)).status_code == 404
    assert feed(client, tunde) == []
    # The author still sees their own post.
    assert [p["id"] for p in feed(client, verified_user)] == [created["id"]]


def test_encourage_and_save(client, verified_user, outbox):
    created = post(client, verified_user).json()
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    url = f"/api/posts/{created['id']}"
    assert client.put(f"{url}/encourage", headers=h(tunde)).json() == {"encouraged": True, "encourage_count": 1}
    assert client.put(f"{url}/encourage", headers=h(tunde)).json()["encourage_count"] == 1  # Once each.
    assert client.put(f"{url}/encourage", headers=h(ngozi)).json()["encourage_count"] == 2
    assert client.delete(f"{url}/encourage", headers=h(ngozi)).json()["encourage_count"] == 1
    assert client.get(url, headers=h(tunde)).json()["encouraged"] is True
    assert client.get(url, headers=h(ngozi)).json()["encouraged"] is False

    client.put(f"{url}/save", headers=h(tunde))
    saved = client.get("/api/posts/saved", headers=h(tunde)).json()
    assert [p["id"] for p in saved] == [created["id"]] and saved[0]["saved"] is True
    client.delete(f"{url}/save", headers=h(tunde))
    assert client.get("/api/posts/saved", headers=h(tunde)).json() == []


def test_only_the_author_can_delete_and_it_cleans_up(client, verified_user, outbox, db, cloud):
    picture = uploaded(client, verified_user, "post")
    created = post(client, verified_user, image_upload_id=picture["id"]).json()
    tunde = other_member(client, outbox)
    url = f"/api/posts/{created['id']}"
    client.put(f"{url}/encourage", headers=h(tunde))
    client.put(f"{url}/save", headers=h(tunde))
    assert client.delete(url, headers=h(tunde)).status_code == 404
    assert client.delete(url, headers=h(verified_user)).status_code == 204
    assert db.reactions.docs == [] and db.saved_posts.docs == []
    assert cloud["deleted"] == [cloud["uploads"][0]]


def test_post_pictures_follow_the_post(client, verified_user, outbox, cloud):
    picture = uploaded(client, verified_user, "post")
    tunde = other_member(client, outbox)
    file_url = f"/api/uploads/{picture['id']}/file"
    assert client.get(file_url, headers=h(tunde)).status_code == 404  # Not on a post yet.
    created = post(client, verified_user, image_upload_id=picture["id"]).json()
    assert created["image_id"] == picture["id"]
    assert client.get(file_url, headers=h(tunde)).status_code == 200
    # One picture, one post; documents are refused.
    assert post(client, verified_user, image_upload_id=picture["id"]).status_code == 422
    assert send(client, verified_user, "post", PDF).status_code == 422
    # Someone else's upload can't be used.
    theirs = uploaded(client, tunde, "post")
    assert post(client, verified_user, image_upload_id=theirs["id"]).status_code == 404

    make_private(client, verified_user, "adaeze", "Adaeze Okafor")
    assert client.get(file_url, headers=h(tunde)).status_code == 404


def test_too_many_posts_in_an_hour_is_refused(client, verified_user, db):
    for _ in range(20):
        db.posts.docs.append({"author_id": db.users.docs[0]["_id"], "type": "progress", "body": "x", "visibility": "public", "created_at": datetime.now(timezone.utc)})
    assert post(client, verified_user).status_code == 429


# Feed


def test_feed_views_and_relevance(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    ngozi = third_member(client, outbox)
    kemi = third_member(client, outbox, username="kemi", name="Kemi Bello")
    save_profile(client, verified_user, interests=["finance"])
    onboard_everyone(db)
    client.post("/api/people/tunde/follow", headers=h(verified_user))

    from_followed = post(client, tunde, body="From someone I follow").json()
    run = make_journey(client, kemi, title="Save for a flat", category="finance", visibility="public")
    on_topic = post(client, kemi, body="About money", journey_id=run["id"]).json()
    other = post(client, ngozi, body="Something else").json()

    relevant = [p["id"] for p in feed(client, verified_user)]
    assert set(relevant) == {from_followed["id"], on_topic["id"], other["id"]}
    assert relevant.index(other["id"]) == 2  # Followed and on-topic first.
    assert [p["id"] for p in feed(client, verified_user, "following")] == [from_followed["id"]]
    assert feed(client, verified_user, "circles") == []

    # Encouragements never change the order.
    for auth in (tunde, kemi):
        client.put(f"/api/posts/{other['id']}/encourage", headers=h(auth))
    assert [p["id"] for p in feed(client, verified_user)][2] == other["id"]


def test_feed_holds_two_weeks_and_skips_undiscoverable_strangers(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    old = post(client, tunde, body="Old news").json()
    for doc in db.posts.docs:
        if str(doc["_id"]) == old["id"]:
            doc["created_at"] = datetime.now(timezone.utc) - timedelta(days=15)
    fresh = post(client, tunde, body="Fresh").json()
    assert [p["id"] for p in feed(client, verified_user)] == [fresh["id"]]

    settings = client.get("/api/settings", headers=h(tunde)).json()
    settings["privacy"]["discoverable"] = False
    client.put("/api/settings", json=settings, headers=h(tunde))
    assert feed(client, verified_user) == []
    client.post("/api/people/tunde/follow", headers=h(verified_user))
    assert [p["id"] for p in feed(client, verified_user)] == [fresh["id"]]


def test_explore_counts_public_discoverable_people(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    client.put("/api/profile/me", json={"name": "Tunde Bello", "username": "tunde", "interests": ["health"]}, headers=h(tunde))
    ngozi = third_member(client, outbox)
    client.put("/api/profile/me", json={"name": "Ngozi Adeyemi", "username": "ngozi", "interests": ["health"], "visibility": "private"}, headers=h(ngozi))
    onboard_everyone(db)
    interests = {i["key"]: i["people"] for i in client.get("/api/community/explore", headers=h(verified_user)).json()["interests"]}
    assert interests["health"] == 1 and interests["career"] == 0


def test_deleting_an_account_removes_community_traces(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    mine = post(client, verified_user).json()
    theirs = post(client, tunde).json()
    client.put(f"/api/posts/{theirs['id']}/encourage", headers=h(verified_user))
    client.put(f"/api/posts/{mine['id']}/encourage", headers=h(tunde))
    client.put(f"/api/posts/{mine['id']}/save", headers=h(tunde))
    client.post("/api/people/tunde/follow", headers=h(verified_user))
    client.post("/api/people/adaeze/follow", headers=h(tunde))

    response = client.post("/api/settings/delete-account", json={"password": "password123"}, headers=h(verified_user))
    assert response.status_code == 204
    assert [str(p["_id"]) for p in db.posts.docs] == [theirs["id"]]
    assert db.posts.docs[0]["encourage_count"] == 0
    assert db.follows.docs == [] and db.reactions.docs == [] and db.saved_posts.docs == []


def test_share_a_habit_update(client, outbox, verified_user):
    """Step 63: a post can carry one of your habits, with its streak."""
    from datetime import timedelta

    from app.services.days import iso, today_in

    today = today_in("Africa/Lagos")
    headers = {**verified_user, "X-Timezone": "Africa/Lagos"}
    habit = client.post("/api/habits", json={"title": "Read 10 pages", "start_date": iso(today - timedelta(days=2))}, headers=headers).json()
    for back in (2, 1, 0):
        client.post(f"/api/habits/{habit['id']}/log", json={"date": iso(today - timedelta(days=back))}, headers=headers)
    post = client.post("/api/posts", json={"type": "progress", "body": "Three days in a row!", "habit_id": habit["id"]}, headers=headers)
    assert post.status_code == 201, post.text
    card = post.json()["habit"]
    assert card == {"title": "Read 10 pages", "schedule": "Daily", "category": None, "streak": 3, "unit": "days"}

    # Someone else's habit can't be attached.
    data = register(client, username="tunde", email="tunde@example.com", name="Tunde Bello")
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    other = bearer(data["access_token"])
    assert client.post("/api/posts", json={"type": "progress", "body": "Mine now", "habit_id": habit["id"]}, headers=other).status_code == 404
