"""Sharing a reached milestone outside Becoming (Step 32)."""

import pytest

from app.services import media
from tests.test_journeys import details, h, make_journey, other_member

PNG = b"\x89PNG\r\n\x1a\n" + b"x" * 100


@pytest.fixture
def cloud(monkeypatch):
    stored, destroyed = [], []

    async def upload_public(data, folder):
        stored.append(folder)
        return {"public_id": f"becoming/{folder}/pic{len(stored)}", "secure_url": f"https://res.example.com/pic{len(stored)}.png"}

    async def destroy(public_id, resource="image", kind="authenticated"):
        destroyed.append((public_id, kind))

    monkeypatch.setattr(media, "upload_public", upload_public)
    monkeypatch.setattr(media, "destroy", destroy)
    return stored, destroyed


def reached(client, auth, n=1):
    """A private journey with its first n stops reached; returns the stops."""
    journey = make_journey(client, auth)
    stops = details(client, auth, journey["id"])["stops"]
    for stop in stops[:n]:
        done = client.put(f"/api/milestones/{stop['id']}/status", json={"completed": True, "note": "secret thoughts"}, headers=h(auth))
        assert done.status_code == 200, done.text
    return journey, stops


def test_share_link_shows_only_what_was_chosen(client, verified_user, cloud):
    journey, stops = reached(client, verified_user, 2)

    # Not reached yet: nothing to share.
    assert client.get(f"/api/shares/milestone/{stops[2]['id']}", headers=h(verified_user)).status_code == 422

    draft = client.get(f"/api/shares/milestone/{stops[1]['id']}", headers=h(verified_user)).json()
    assert draft["id"] is None and draft["active"] is False
    assert draft["facts"]["stop"] == 2 and draft["facts"]["stops_total"] == 3
    assert draft["facts"]["journey_title"] == "Become a Frontend Developer"
    assert draft["caption"] == "Stop 2 of 3: Build 3 small apps. #Becoming"

    saved = client.put(f"/api/shares/milestone/{stops[1]['id']}", json={"caption": "Three apps done!"}, headers=h(verified_user)).json()
    slug = saved["id"]
    assert saved["active"] and slug

    # Anyone with the link, no account needed. The journey itself is private.
    public = client.get(f"/api/shares/public/{slug}")
    assert public.status_code == 200, public.text
    page = public.json()
    assert page["name"] == "Adaeze Okafor" and page["username"] == "adaeze"
    assert page["stop_line"] == "Stop 2 of 3 on \u201cBecome a Frontend Developer\u201d"
    assert page["caption"] == "Three apps done!"
    assert page["preview"]["title"] == "Adaeze reached a milestone: Build 3 small apps"
    assert "secret" not in public.text  # The private note never leaves.

    # Anonymous, without the journey's name.
    client.put(f"/api/shares/milestone/{stops[1]['id']}", json={"show_name": False, "show_journey": False}, headers=h(verified_user))
    page = client.get(f"/api/shares/public/{slug}").json()
    assert page["name"] is None and page["username"] is None and page["initials"] is None
    assert page["stop_line"] == "Stop 2 of 3 on my journey"
    assert "Adaeze" not in str(page)

    # The same milestone keeps the same link.
    again = client.put(f"/api/shares/milestone/{stops[1]['id']}", json={}, headers=h(verified_user)).json()
    assert again["id"] == slug


def test_picture_cheers_and_turning_off(client, outbox, verified_user, cloud):
    stored, destroyed = cloud
    _, stops = reached(client, verified_user)
    slug = client.put(f"/api/shares/milestone/{stops[0]['id']}", json={}, headers=h(verified_user)).json()["id"]

    assert client.post(f"/api/shares/{slug}/image", content=b"not a png", headers=h(verified_user)).status_code == 422
    pic = client.post(f"/api/shares/{slug}/image", content=PNG, headers=h(verified_user))
    assert pic.status_code == 200 and pic.json()["image_url"].endswith("pic1.png")
    client.post(f"/api/shares/{slug}/image", content=PNG, headers=h(verified_user))
    assert destroyed == [("becoming/share/" + stored[0].split("/")[1] + "/pic1", "upload")]  # The old picture goes.
    assert client.get(f"/api/shares/public/{slug}").json()["image_url"].endswith("pic2.png")

    # Someone else can't change it.
    tunde = other_member(client, outbox)
    assert client.post(f"/api/shares/{slug}/image", content=PNG, headers=h(tunde)).status_code == 404
    assert client.delete(f"/api/shares/{slug}", headers=h(tunde)).status_code == 404

    # Cheering needs an account; once each; the owner hears about it.
    assert client.post(f"/api/shares/public/{slug}/cheer").status_code == 401
    assert client.post(f"/api/shares/public/{slug}/cheer", headers=h(tunde)).json()["cheers"] == 1
    assert client.post(f"/api/shares/public/{slug}/cheer", headers=h(tunde)).json()["cheers"] == 1
    assert client.post(f"/api/shares/public/{slug}/cheer", headers=h(verified_user)).json()["cheers"] == 1
    kinds = [n["kind"] for n in client.get("/api/notifications", headers=h(verified_user)).json()]
    assert kinds.count("milestone_cheer") == 1

    # Turning it off breaks the link and removes the picture.
    assert client.delete(f"/api/shares/{slug}", headers=h(verified_user)).status_code == 204
    assert client.get(f"/api/shares/public/{slug}").status_code == 404
    assert destroyed[-1] == ("becoming/share/" + stored[1].split("/")[1] + "/pic2", "upload")

    # Unmarking the milestone also stops an active link.
    client.put(f"/api/shares/milestone/{stops[0]['id']}", json={}, headers=h(verified_user))
    assert client.get(f"/api/shares/public/{slug}").status_code == 200
    client.put(f"/api/milestones/{stops[0]['id']}/status", json={"completed": False}, headers=h(verified_user))
    assert client.get(f"/api/shares/public/{slug}").status_code == 404


def test_deleting_the_journey_removes_its_shares(client, db, verified_user, cloud):
    journey, stops = reached(client, verified_user)
    slug = client.put(f"/api/shares/milestone/{stops[0]['id']}", json={}, headers=h(verified_user)).json()["id"]
    client.post(f"/api/shares/{slug}/image", content=PNG, headers=h(verified_user))
    assert client.delete(f"/api/journeys/{journey['id']}", headers=h(verified_user)).status_code == 204
    assert client.get(f"/api/shares/public/{slug}").status_code == 404
    assert cloud[1] and cloud[1][-1][1] == "upload"
