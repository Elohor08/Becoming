"""Uploads: profile photo and cover, journey covers and milestone evidence
(Cloudinary replaced by a stand-in), and who may see each file."""

import pytest

from app.services import media
from tests.test_journeys import details, h, make_journey, other_member
from tests.test_profile import save_profile

JPEG = b"\xff\xd8fake-jpeg"
PDF = b"%PDF-1.4 fake certificate"


@pytest.fixture
def cloud(monkeypatch):
    """Stands in for Cloudinary: remembers what was stored and deleted."""
    store = {"uploads": [], "deleted": []}

    async def upload(data, folder):
        public_id = f"becoming/{folder}/file{len(store['uploads'])}"
        store["uploads"].append(public_id)
        return {"public_id": public_id, "format": "jpg", "bytes": len(data)}

    async def upload_document(data, folder, kind):
        public_id = f"becoming/{folder}/file{len(store['uploads'])}.{kind}"
        store["uploads"].append(public_id)
        return {"public_id": public_id, "bytes": len(data)}

    async def fetch(public_id, size="full"):
        return f"{public_id}:{size}".encode(), "image/webp"

    async def fetch_document(public_id):
        return b"%PDF-1.4", "application/pdf"

    async def destroy(public_id, resource="image"):
        store["deleted"].append(public_id)

    for name, fn in [("upload", upload), ("upload_document", upload_document), ("fetch", fetch), ("fetch_document", fetch_document), ("destroy", destroy)]:
        monkeypatch.setattr(media, name, fn)
    return store


def send(client, auth, purpose, data=JPEG, name=None):
    params = {"purpose": purpose, **({"name": name} if name else {})}
    return client.post("/api/uploads", params=params, content=data, headers={**h(auth), "Content-Type": "application/octet-stream"})


def uploaded(client, auth, purpose, data=JPEG, name=None):
    response = send(client, auth, purpose, data, name)
    assert response.status_code == 201, response.text
    return response.json()


def complete(client, auth, milestone_id, **fields):
    body = {"completed": True, "on_timeline": True, **fields}
    return client.put(f"/api/milestones/{milestone_id}/status", json=body, headers=h(auth))


def test_profile_photo_shows_on_account_and_replacing_deletes_the_old_one(client, verified_user, cloud):
    first = uploaded(client, verified_user, "photo")
    assert client.put("/api/profile/me/photo", json={"upload_id": first["id"]}, headers=h(verified_user)).json()["photo_id"] == first["id"]
    assert client.get("/auth/me", headers=h(verified_user)).json()["photo_id"] == first["id"]
    assert client.get("/api/profile/u/adaeze", headers=h(verified_user)).json()["photo_id"] == first["id"]

    second = uploaded(client, verified_user, "photo")
    client.put("/api/profile/me/photo", json={"upload_id": second["id"]}, headers=h(verified_user))
    assert cloud["deleted"] == [cloud["uploads"][0]]
    assert client.get(f"/api/uploads/{first['id']}/file", headers=h(verified_user)).status_code == 404

    client.put("/api/profile/me/photo", json={"upload_id": None}, headers=h(verified_user))
    assert client.get("/auth/me", headers=h(verified_user)).json()["photo_id"] is None
    assert len(cloud["deleted"]) == 2


def test_photo_and_cover_follow_profile_visibility(client, verified_user, outbox, cloud):
    photo = uploaded(client, verified_user, "photo")
    client.put("/api/profile/me/photo", json={"upload_id": photo["id"]}, headers=h(verified_user))
    cover = uploaded(client, verified_user, "cover")
    saved = save_profile(client, verified_user, cover_upload_id=cover["id"])
    assert saved.status_code == 200 and saved.json()["cover_id"] == cover["id"]

    other = other_member(client, outbox)
    for file in (photo, cover):
        response = client.get(f"/api/uploads/{file['id']}/file", params={"size": "thumb"}, headers=h(other))
        assert response.status_code == 200 and response.content.endswith(b":thumb")

    save_profile(client, verified_user, cover_upload_id=cover["id"], visibility="private")
    for file in (photo, cover):
        assert client.get(f"/api/uploads/{file['id']}/file", headers=h(other)).status_code == 404
        assert client.get(f"/api/uploads/{file['id']}/file", headers=h(verified_user)).status_code == 200

    # Choosing a scene again removes the uploaded cover.
    save_profile(client, verified_user, cover_upload_id=None)
    assert cover["id"] not in str(client.get("/api/profile/me", headers=h(verified_user)).json())


def test_someone_elses_upload_cannot_be_used(client, verified_user, outbox, cloud):
    other = other_member(client, outbox)
    theirs = uploaded(client, other, "photo")
    assert client.put("/api/profile/me/photo", json={"upload_id": theirs["id"]}, headers=h(verified_user)).status_code == 404
    # Nor one uploaded for a different purpose.
    evidence = uploaded(client, verified_user, "evidence")
    assert client.put("/api/profile/me/photo", json={"upload_id": evidence["id"]}, headers=h(verified_user)).status_code == 404
    assert client.delete(f"/api/uploads/{theirs['id']}", headers=h(verified_user)).status_code == 404


def test_upload_limits_and_types(client, verified_user, cloud):
    assert send(client, verified_user, "photo", data=b"").status_code == 422
    assert send(client, verified_user, "photo", data=b"x" * (media.MAX_BYTES + 1)).status_code == 413
    assert send(client, verified_user, "unknown").status_code == 422
    # Documents only as evidence; the server reads the bytes, not the name.
    assert send(client, verified_user, "photo", data=PDF, name="me.jpg").status_code == 422
    doc = uploaded(client, verified_user, "evidence", data=PDF, name="certificate.pdf")
    assert doc["kind"] == "document" and doc["format"] == "pdf" and doc["name"] == "certificate.pdf"
    response = client.get(f"/api/uploads/{doc['id']}/file", headers=h(verified_user))
    assert response.headers["content-type"] == "application/pdf" and "certificate.pdf" in response.headers["content-disposition"]


def test_journey_cover_shows_on_public_journeys_only(client, verified_user, outbox, cloud):
    cover = uploaded(client, verified_user, "journey_cover")
    journey = make_journey(client, verified_user, cover_upload_id=cover["id"])
    assert journey["cover_id"] == cover["id"]
    other = other_member(client, outbox)
    assert client.get(f"/api/uploads/{cover['id']}/file", headers=h(other)).status_code == 404

    body = {key: journey[key] for key in ("title", "category", "why", "visibility")}
    client.put(f"/api/journeys/{journey['id']}", json={**body, "visibility": "public", "cover_upload_id": cover["id"]}, headers=h(verified_user))
    assert client.get(f"/api/uploads/{cover['id']}/file", headers=h(other)).status_code == 200
    assert client.get("/api/profile/u/adaeze", headers=h(other)).json()["journeys"][0]["cover_id"] == cover["id"]

    # Replacing the cover deletes the old picture; deleting the journey deletes the new one.
    newer = uploaded(client, verified_user, "journey_cover")
    client.put(f"/api/journeys/{journey['id']}", json={**body, "visibility": "public", "cover_upload_id": newer["id"]}, headers=h(verified_user))
    assert cloud["deleted"] == [cloud["uploads"][0]]
    client.delete(f"/api/journeys/{journey['id']}", headers=h(verified_user))
    assert cloud["deleted"] == cloud["uploads"][:2]


def test_evidence_on_milestones_timeline_and_counts(client, verified_user, outbox, cloud):
    journey = make_journey(client, verified_user)
    stop = details(client, verified_user, journey["id"])["stops"][0]
    picture = uploaded(client, verified_user, "evidence", name="demo.png")
    certificate = uploaded(client, verified_user, "evidence", data=PDF, name="certificate.pdf")
    response = complete(client, verified_user, stop["id"], evidence_ids=[picture["id"], certificate["id"]], note="Private")
    assert response.status_code == 200, response.text
    assert [e["name"] for e in response.json()["evidence"]] == ["demo.png", "certificate.pdf"]

    timeline = client.get("/api/timeline", headers=h(verified_user)).json()
    milestone = next(i for i in timeline["items"] if i["type"] == "milestone")
    assert len(milestone["evidence"]) == 2 and timeline["counts"]["evidence"] == 2

    # Others: nothing while the journey is private.
    other = other_member(client, outbox)
    assert client.get(f"/api/uploads/{picture['id']}/file", headers=h(other)).status_code == 404
    body = {key: journey[key] for key in ("title", "category", "why")}
    client.put(f"/api/journeys/{journey['id']}", json={**body, "visibility": "public"}, headers=h(verified_user))
    assert client.get(f"/api/uploads/{picture['id']}/file", headers=h(other)).status_code == 200
    public = client.get("/api/profile/u/adaeze", headers=h(other)).json()
    assert len(public["stops_reached"][0]["evidence"]) == 2 and "Private" not in str(public)

    # Kept off the timeline: the evidence is no longer visible to others.
    complete(client, verified_user, stop["id"], on_timeline=False)
    assert client.get(f"/api/uploads/{picture['id']}/file", headers=h(other)).status_code == 404

    # Taking a file off deletes it; leaving evidence_ids out keeps what's there.
    response = complete(client, verified_user, stop["id"], evidence_ids=[certificate["id"]])
    assert [e["id"] for e in response.json()["evidence"]] == [certificate["id"]]
    assert cloud["deleted"] == [cloud["uploads"][0]]
    assert len(complete(client, verified_user, stop["id"]).json()["evidence"]) == 1


def test_at_most_five_evidence_files(client, verified_user, cloud):
    journey = make_journey(client, verified_user)
    stop = details(client, verified_user, journey["id"])["stops"][0]
    files = [uploaded(client, verified_user, "evidence")["id"] for _ in range(6)]
    assert complete(client, verified_user, stop["id"], evidence_ids=files).status_code == 422


def test_deleting_a_file_or_milestone_cleans_up(client, verified_user, cloud):
    journey = make_journey(client, verified_user)
    stops = details(client, verified_user, journey["id"])["stops"]
    first = uploaded(client, verified_user, "evidence")
    second = uploaded(client, verified_user, "evidence")
    complete(client, verified_user, stops[0]["id"], evidence_ids=[first["id"]])
    complete(client, verified_user, stops[1]["id"], evidence_ids=[second["id"]])

    assert client.delete(f"/api/uploads/{first['id']}", headers=h(verified_user)).status_code == 204
    assert details(client, verified_user, journey["id"])["stops"][0].get("evidence", []) == []
    client.delete(f"/api/milestones/{stops[1]['id']}", headers=h(verified_user))
    assert sorted(cloud["deleted"]) == sorted(cloud["uploads"])


def test_account_deletion_removes_every_upload(client, verified_user, cloud):
    uploaded(client, verified_user, "photo")
    uploaded(client, verified_user, "evidence", data=PDF)
    exported = client.get("/api/settings/export", headers=h(verified_user)).json()
    assert len(exported["uploads"]) == 2
    response = client.post("/api/settings/delete-account", json={"password": "password123"}, headers=h(verified_user))
    assert response.status_code == 204
    assert sorted(cloud["deleted"]) == sorted(cloud["uploads"])
