"""Step 64: up to four pictures on a post, and reposting public posts."""

from tests.test_community import make_private, post, third_member
from tests.test_journeys import h, other_member
from tests.test_uploads import cloud, uploaded  # noqa: F401  (cloud is a fixture)


def test_a_post_can_carry_four_pictures(client, verified_user, outbox, cloud, db):
    pictures = [uploaded(client, verified_user, "post")["id"] for _ in range(5)]
    assert post(client, verified_user, image_upload_ids=pictures).status_code == 422  # Five is too many.
    created = post(client, verified_user, image_upload_ids=pictures[:3]).json()
    assert created["image_ids"] == pictures[:3] and created["image_id"] == pictures[0]

    tunde = other_member(client, outbox)
    for picture in pictures[:3]:
        assert client.get(f"/api/uploads/{picture}/file", headers=h(tunde)).status_code == 200
    # A picture already on a post can't go on another.
    assert post(client, verified_user, image_upload_ids=[pictures[1], pictures[3]]).status_code == 422

    # Deleting one picture takes it off the post and keeps the rest.
    assert client.delete(f"/api/uploads/{pictures[0]}", headers=h(verified_user)).status_code == 204
    again = client.get(f"/api/posts/{created['id']}", headers=h(verified_user)).json()
    assert again["image_ids"] == pictures[1:3] and again["image_id"] == pictures[1]

    # Deleting the post deletes its pictures.
    before = len(cloud["deleted"])
    assert client.delete(f"/api/posts/{created['id']}", headers=h(verified_user)).status_code == 204
    assert len(cloud["deleted"]) == before + 2


def test_repost_a_public_post(client, verified_user, outbox, db):
    original = post(client, verified_user, body="Finished the React course!").json()
    tunde = other_member(client, outbox)

    repost = post(client, tunde, body="", repost_of=original["id"]).json()
    assert repost["repost"]["id"] == original["id"]
    assert repost["repost"]["body"] == "Finished the React course!"
    assert repost["repost"]["author"]["name"] == "Adaeze Okafor"
    assert repost["type"] == original["type"]

    seen = client.get(f"/api/posts/{original['id']}", headers=h(tunde)).json()
    assert seen["repost_count"] == 1 and seen["reposted"] is True
    # Once each; not your own; words are optional only on a repost.
    assert post(client, tunde, body="", repost_of=original["id"]).status_code == 409
    assert post(client, verified_user, repost_of=original["id"]).status_code == 422
    assert post(client, tunde, body="").status_code == 422

    # The author hears about it.
    notes = client.get("/api/notifications", headers=h(verified_user)).json()
    items = notes.get("notifications", notes) if isinstance(notes, dict) else notes
    assert any(n["kind"] == "post_reposted" for n in items)

    # Reposting a repost reposts the original.
    ngozi = third_member(client, outbox)
    second = post(client, ngozi, body="Love this", repost_of=repost["id"]).json()
    assert second["repost"]["id"] == original["id"]
    assert client.get(f"/api/posts/{original['id']}", headers=h(tunde)).json()["repost_count"] == 2

    # Deleting a repost takes it back.
    assert client.delete(f"/api/posts/{second['id']}", headers=h(ngozi)).status_code == 204
    assert client.get(f"/api/posts/{original['id']}", headers=h(tunde)).json()["repost_count"] == 1


def test_reposts_hide_what_the_viewer_cannot_see(client, verified_user, outbox, db):
    original = post(client, verified_user, body="A public win").json()
    tunde = other_member(client, outbox)
    repost = post(client, tunde, body="Worth reading", repost_of=original["id"]).json()
    ngozi = third_member(client, outbox)

    make_private(client, verified_user, "adaeze", "Adaeze Okafor")
    shown = client.get(f"/api/posts/{repost['id']}", headers=h(ngozi)).json()
    assert shown["repost"] == {"missing": True}
    assert shown["body"] == "Worth reading"

    # Circle posts can't be reposted.
    client.put("/api/profile/me", json={"name": "Adaeze Okafor", "username": "adaeze", "visibility": "public"}, headers=h(verified_user))
    db.posts.docs[0]["circle_id"] = db.posts.docs[0]["author_id"]
    db.posts.docs[0]["visibility"] = "circle"
    assert post(client, ngozi, body="", repost_of=original["id"]).status_code in (404, 422)
