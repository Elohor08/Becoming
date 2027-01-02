"""Step 65: saving a half-filled "New journey" form as a draft."""

from tests.test_journeys import h, other_member

FORM = {"title": "Run a half marathon", "category": "health", "why": "", "goals": [{"title": "Run 10k", "milestones": ["Run 5k"]}, {"title": "", "milestones": []}]}


def test_save_list_open_update_and_delete_a_draft(client, verified_user, outbox):
    saved = client.post("/api/journey-drafts", json={"data": FORM}, headers=h(verified_user))
    assert saved.status_code == 201, saved.text
    draft = saved.json()
    assert draft["title"] == "Run a half marathon" and draft["goals"] == 1 and draft["data"] == FORM

    listed = client.get("/api/journey-drafts", headers=h(verified_user)).json()
    assert [d["id"] for d in listed] == [draft["id"]] and "data" not in listed[0]

    changed = client.put(f"/api/journey-drafts/{draft['id']}", json={"data": {**FORM, "title": "  Run a full   marathon "}}, headers=h(verified_user)).json()
    assert changed["title"] == "Run a full marathon"
    assert client.get(f"/api/journey-drafts/{draft['id']}", headers=h(verified_user)).json()["data"]["title"] == "  Run a full   marathon "

    # Drafts are not journeys: nothing else sees them.
    assert client.get("/api/journeys", headers=h(verified_user)).json() == []

    # Only the owner can open one.
    tunde = other_member(client, outbox)
    assert client.get(f"/api/journey-drafts/{draft['id']}", headers=h(tunde)).status_code == 404
    assert client.delete(f"/api/journey-drafts/{draft['id']}", headers=h(tunde)).status_code == 404

    assert client.delete(f"/api/journey-drafts/{draft['id']}", headers=h(verified_user)).status_code == 204
    assert client.get("/api/journey-drafts", headers=h(verified_user)).json() == []


def test_draft_limits(client, verified_user):
    too_long = {"title": "x", "why": "y" * 21_000}
    assert client.post("/api/journey-drafts", json={"data": too_long}, headers=h(verified_user)).status_code == 422
    # An empty form can still be saved; it just has no title yet.
    assert client.post("/api/journey-drafts", json={"data": {}}, headers=h(verified_user)).json()["title"] == ""
    for _ in range(19):
        client.post("/api/journey-drafts", json={"data": FORM}, headers=h(verified_user))
    assert client.post("/api/journey-drafts", json={"data": FORM}, headers=h(verified_user)).status_code == 422
