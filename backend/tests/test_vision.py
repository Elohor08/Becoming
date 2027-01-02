"""Vision boards: boards, items, photos (Cloudinary replaced by a stand-in),
linking aspirations to journeys, review, and privacy."""

import pytest

from app.services import media
from tests.test_journeys import h, make_journey, other_member


@pytest.fixture
def cloud(monkeypatch):
    """Stands in for Cloudinary: remembers what was stored and deleted."""
    store = {"uploads": [], "deleted": []}

    async def upload(data, folder):
        public_id = f"becoming/{folder}/photo{len(store['uploads'])}"
        store["uploads"].append(public_id)
        return {"public_id": public_id, "format": "jpg", "width": 800, "height": 600, "bytes": len(data)}

    async def fetch(public_id, size="full"):
        return f"{public_id}:{size}".encode(), "image/webp"

    async def destroy(public_id):
        store["deleted"].append(public_id)

    monkeypatch.setattr(media, "upload", upload)
    monkeypatch.setattr(media, "fetch", fetch)
    monkeypatch.setattr(media, "destroy", destroy)
    return store


def new_board(client, auth, **fields):
    response = client.post("/api/vision/boards", json={"title": "2027: The year I build", "category": "career", **fields}, headers=h(auth))
    assert response.status_code == 201, response.text
    return response.json()


def item(item_id, kind="aspiration", **fields):
    defaults = {"text": "Ship 3 products people use"} if kind != "image" else {}
    return {"id": item_id, "kind": kind, "x": 28, "y": 150, "w": 300, "h": 190, **defaults, **fields}


def save(client, auth, board, items, **fields):
    body = {key: board[key] for key in ("title", "description", "category", "layout", "background", "visibility")}
    response = client.put(f"/api/vision/boards/{board['id']}", json={**body, **fields, "items": items}, headers=h(auth))
    return response


def upload(client, auth, data=b"\xff\xd8fake-jpeg"):
    response = client.post("/api/vision/images", content=data, headers={**h(auth), "Content-Type": "image/jpeg"})
    assert response.status_code == 201, response.text
    return response.json()


def test_boards_start_private_and_empty(client, verified_user):
    board = new_board(client, verified_user)
    assert board["visibility"] == "private" and board["items"] == [] and board["layout"] == "freeform"
    listed = client.get("/api/vision/boards", headers=h(verified_user)).json()
    assert [b["title"] for b in listed["boards"]] == ["2027: The year I build"]
    assert listed["review_due"] is None  # Brand new.


def test_save_items_and_counts(client, verified_user):
    board = new_board(client, verified_user)
    journey = make_journey(client, verified_user)
    items = [
        item("a1", journey_id=journey["id"]),
        item("a2", text="Run a 10K", colour="rust"),
        item("t1", kind="text", text="2027", size="xl"),
        item("q1", kind="affirmation", text="I finish what I start."),
        item("s1", kind="image", scene="sunrise"),
    ]
    response = save(client, verified_user, board, items, background="mist")
    assert response.status_code == 200, response.text
    saved = response.json()
    assert saved["aspirations"] == 2 and saved["linked"] == 1 and saved["background"] == "mist"
    assert saved["journeys"][journey["id"]]["title"] == journey["title"]
    assert [i["id"] for i in saved["items"]] == ["a1", "a2", "t1", "q1", "s1"]


def test_items_are_checked(client, verified_user, outbox):
    board = new_board(client, verified_user)
    assert save(client, verified_user, board, [item("a1", text="")]).status_code == 422  # Empty aspiration.
    assert save(client, verified_user, board, [item("p1", kind="image")]).status_code == 422  # Picture with no image.
    assert save(client, verified_user, board, [item("a1"), item("a1")]).status_code == 422  # Same id twice.
    tunde = other_member(client, outbox)
    their_journey = make_journey(client, tunde)
    assert save(client, verified_user, board, [item("a1", journey_id=their_journey["id"])]).status_code == 404


def test_turn_aspiration_into_journey_link_and_achieve(client, verified_user):
    board = new_board(client, verified_user)
    save(client, verified_user, board, [item("a1")])
    journey = make_journey(client, verified_user, title="Ship my first product", aspiration="Ship 3 products people use")
    linked = client.post(f"/api/vision/boards/{board['id']}/items/a1/link", json={"journey_id": journey["id"]}, headers=h(verified_user)).json()
    assert linked["items"][0]["journey_id"] == journey["id"] and linked["linked"] == 1
    done = client.post(f"/api/vision/boards/{board['id']}/items/a1/achieved", json={"achieved": True}, headers=h(verified_user)).json()
    assert done["items"][0]["achieved_on"] and done["achieved"] == 1
    unlinked = client.post(f"/api/vision/boards/{board['id']}/items/a1/link", json={"journey_id": None}, headers=h(verified_user)).json()
    assert unlinked["items"][0]["journey_id"] is None


def test_duplicate_review_and_delete(client, verified_user):
    board = new_board(client, verified_user, visibility="public")
    save(client, verified_user, board, [item("a1")])
    copy = client.post(f"/api/vision/boards/{board['id']}/duplicate", headers=h(verified_user)).json()
    assert copy["title"] == "Copy of 2027: The year I build" and copy["visibility"] == "private" and len(copy["items"]) == 1
    reviewed = client.post(f"/api/vision/boards/{board['id']}/review", headers=h(verified_user)).json()
    assert reviewed["last_reviewed_on"]
    assert client.delete(f"/api/vision/boards/{board['id']}", headers=h(verified_user)).status_code == 204
    assert client.get(f"/api/vision/boards/{board['id']}", headers=h(verified_user)).status_code == 404


def test_review_is_due_after_a_month(client, verified_user, db):
    from datetime import datetime, timedelta, timezone

    board = new_board(client, verified_user)
    save(client, verified_user, board, [item("a1")])
    db.vision_boards.docs[0]["created_at"] = datetime.now(timezone.utc) - timedelta(days=40)
    due = client.get("/api/vision/boards", headers=h(verified_user)).json()["review_due"]
    assert due == {"id": board["id"], "title": board["title"]}
    client.post(f"/api/vision/boards/{board['id']}/review", headers=h(verified_user))
    assert client.get("/api/vision/boards", headers=h(verified_user)).json()["review_due"] is None


def test_upload_use_and_delete_photo(client, verified_user, cloud):
    photo = upload(client, verified_user)
    assert cloud["uploads"][0].startswith("becoming/vision/")
    board = new_board(client, verified_user)
    assert save(client, verified_user, board, [item("p1", kind="image", image_id=photo["id"])]).status_code == 200
    listed = client.get("/api/vision/images", headers=h(verified_user)).json()
    assert listed[0]["used"] is True
    file = client.get(f"/api/vision/images/{photo['id']}/file?size=thumb", headers=h(verified_user))
    assert file.status_code == 200 and file.content.endswith(b":thumb") and file.headers["content-type"] == "image/webp"
    assert client.delete(f"/api/vision/images/{photo['id']}", headers=h(verified_user)).status_code == 204
    assert cloud["deleted"] == cloud["uploads"]
    assert client.get(f"/api/vision/boards/{board['id']}", headers=h(verified_user)).json()["items"] == []


def test_upload_limits(client, verified_user, cloud):
    empty = client.post("/api/vision/images", content=b"", headers={**h(verified_user), "Content-Type": "image/jpeg"})
    assert empty.status_code == 422
    big = client.post("/api/vision/images", content=b"x" * (media.MAX_BYTES + 1), headers={**h(verified_user), "Content-Type": "image/jpeg"})
    assert big.status_code == 413
    assert cloud["uploads"] == []


def test_private_boards_and_photos_stay_private(client, verified_user, outbox, cloud):
    photo = upload(client, verified_user)
    board = new_board(client, verified_user)
    save(client, verified_user, board, [item("p1", kind="image", image_id=photo["id"])])
    tunde = other_member(client, outbox)
    assert client.get(f"/api/vision/boards/{board['id']}", headers=h(tunde)).status_code == 404
    assert client.get(f"/api/vision/images/{photo['id']}/file", headers=h(tunde)).status_code == 404
    assert client.get(f"/api/vision/images/{photo['id']}/file?board={board['id']}", headers=h(tunde)).status_code == 404
    assert client.put(f"/api/vision/boards/{board['id']}", json={"title": "Mine now", "items": []}, headers=h(tunde)).status_code == 404
    assert client.delete(f"/api/vision/images/{photo['id']}", headers=h(tunde)).status_code == 404
    assert client.get("/api/vision/boards", headers=h(tunde)).json()["boards"] == []


def test_public_board_shows_its_photos_but_not_private_journeys(client, verified_user, outbox, cloud):
    photo = upload(client, verified_user)
    other_photo = upload(client, verified_user)
    journey = make_journey(client, verified_user)  # Private by default.
    board = new_board(client, verified_user, visibility="public")
    save(client, verified_user, board, [item("p1", kind="image", image_id=photo["id"]), item("a1", journey_id=journey["id"])])
    tunde = other_member(client, outbox)
    seen = client.get(f"/api/vision/boards/{board['id']}", headers=h(tunde)).json()
    assert seen["is_owner"] is False and seen["journeys"] == {}
    assert next(i for i in seen["items"] if i["id"] == "a1")["journey_id"] is None
    assert client.get(f"/api/vision/images/{photo['id']}/file?board={board['id']}", headers=h(tunde)).status_code == 200
    # A photo that isn't on that board stays hidden.
    assert client.get(f"/api/vision/images/{other_photo['id']}/file?board={board['id']}", headers=h(tunde)).status_code == 404


def test_new_boards_default_setting_and_export(client, verified_user):
    settings = client.get("/api/settings", headers=h(verified_user)).json()
    assert settings["privacy"]["boards_public"] is False
    new_board(client, verified_user)
    exported = client.get("/api/settings/export", headers=h(verified_user)).json()
    assert len(exported["vision_boards"]) == 1


def test_delete_account_removes_photos(client, verified_user, cloud):
    upload(client, verified_user)
    response = client.post("/api/settings/delete-account", json={"password": "password123"}, headers=h(verified_user))
    assert response.status_code == 204, response.text
    assert cloud["deleted"] == cloud["uploads"]


def test_library_pictures(client, verified_user):
    """Step 66: pictures from the Becoming library are named, not uploaded."""
    import os

    from app.vision_library import LIBRARY

    board = new_board(client, verified_user)
    saved = save(client, verified_user, board, [item("l1", kind="image", library="sunrise-run", detail="Run a half marathon")])
    assert saved.status_code == 200, saved.text
    assert saved.json()["items"][0]["library"] == "sunrise-run"
    assert save(client, verified_user, board, [item("l2", kind="image", library="not-a-picture")]).status_code == 422

    # Every name on the list has a drawing the app can serve.
    folder = os.path.join(os.path.dirname(__file__), "..", "..", "frontend", "public", "library")
    assert LIBRARY == {name[:-4] for name in os.listdir(folder) if name.endswith(".svg")}
