"""Profile, My Becoming identities, settings, your data, password change."""

from tests.conftest import bearer
from tests.test_journeys import details, h, make_journey, other_member


def save_profile(client, auth, **fields):
    body = {"name": "Adaeze Okafor", "username": "adaeze", **fields}
    return client.put("/api/profile/me", json=body, headers=h(auth))


def test_profile_starts_public_with_sensible_defaults(client, verified_user):
    me = client.get("/api/profile/me", headers=h(verified_user)).json()
    assert me["visibility"] == "public"
    assert me["cover_colour"] == "sunrise"
    assert all(me["sections"].values())
    assert me["username"] == "adaeze"


def test_edit_profile_saves_and_shows_publicly(client, verified_user, outbox):
    response = save_profile(
        client,
        verified_user,
        name="Adaeze O.",
        location="Lagos, Nigeria",
        bio="Building for Lagos.",
        statement="A confident frontend developer.",
        interests=["career", "health"],
        links={"website": "adaeze.dev", "github": "", "linkedin": None},
        cover_colour="night",
    )
    assert response.status_code == 200, response.text
    assert response.json()["links"] == {"website": "adaeze.dev", "github": None, "linkedin": None}
    other = other_member(client, outbox)
    public = client.get("/api/profile/u/ADAEZE", headers=h(other)).json()
    assert public["name"] == "Adaeze O."
    assert public["statement"] == "A confident frontend developer."
    assert public["links"] == {"website": "adaeze.dev"}
    assert public["is_owner"] is False
    assert "email" not in public


def test_unsafe_links_are_refused(client, verified_user):
    response = save_profile(client, verified_user, links={"website": "javascript:alert(1)"})
    assert response.status_code == 422


def test_username_change_checks_it_is_free(client, verified_user, outbox):
    other_member(client, outbox)  # "tunde"
    assert save_profile(client, verified_user, username="Tunde").status_code == 409
    assert save_profile(client, verified_user, username="ada_builds").status_code == 200
    assert client.get("/auth/me", headers=verified_user).json()["username"] == "ada_builds"


def test_public_profile_shows_only_public_journeys_and_no_notes(client, verified_user, outbox):
    public = make_journey(client, verified_user, title="Run a marathon", visibility="public")
    make_journey(client, verified_user, title="Secret plan")
    stop = details(client, verified_user, public["id"])["stops"][0]
    client.put(f"/api/milestones/{stop['id']}/status", json={"completed": True, "note": "my private note", "on_timeline": True}, headers=h(verified_user))
    other = other_member(client, outbox)
    view = client.get("/api/profile/u/adaeze", headers=h(other))
    text = view.text
    assert [j["title"] for j in view.json()["journeys"]] == ["Run a marathon"]
    assert view.json()["journeys"][0]["stops_reached"] == 1
    assert [s["title"] for s in view.json()["stops_reached"]] == [stop["title"]]
    assert "Secret plan" not in text and "my private note" not in text


def test_private_profile_is_hidden_from_others_but_not_you(client, verified_user, outbox):
    save_profile(client, verified_user, visibility="private")
    other = other_member(client, outbox)
    assert client.get("/api/profile/u/adaeze", headers=h(other)).status_code == 403
    assert client.get("/api/profile/u/adaeze", headers=h(verified_user)).status_code == 200
    assert client.get("/api/profile/u/nobody_here", headers=h(other)).status_code == 404


def test_only_public_journeys_can_be_featured(client, verified_user):
    private = make_journey(client, verified_user, title="Secret plan")
    public = make_journey(client, verified_user, title="Run a marathon", visibility="public")
    assert save_profile(client, verified_user, featured_journey_ids=[private["id"]]).status_code == 422
    assert save_profile(client, verified_user, featured_journey_ids=[public["id"]]).status_code == 200
    view = client.get("/api/profile/u/adaeze", headers=h(verified_user)).json()
    assert view["journeys"][0]["featured"] is True


def test_hidden_sections_are_left_out(client, verified_user, outbox):
    make_journey(client, verified_user, visibility="public")
    save_profile(client, verified_user, statement="Hello", sections={"journeys": False, "becoming": False})
    view = client.get("/api/profile/u/adaeze", headers=h(other_member(client, outbox))).json()
    assert view["journeys"] == [] and view["statement"] is None


def test_identities_with_journeys_primary_edit_delete(client, verified_user):
    first = client.post("/api/identities", json={"title": "Becoming a Frontend Developer", "category": "career", "why": "Work I'm proud of"}, headers=h(verified_user)).json()
    assert first["primary"] is True  # The first identity is the headline.
    second = client.post("/api/identities", json={"title": "Becoming Healthier", "category": "health"}, headers=h(verified_user)).json()
    assert second["primary"] is False
    make_journey(client, verified_user, identity_id=first["id"])
    listed = client.get("/api/identities", headers=h(verified_user)).json()
    assert listed[0]["journeys"][0]["stops_total"] == 3
    assert client.post(f"/api/identities/{second['id']}/primary", headers=h(verified_user)).json()["primary"] is True
    updated = client.put(f"/api/identities/{first['id']}", json={"title": "Becoming a Senior Developer", "category": "career", "description": "Lead projects"}, headers=h(verified_user)).json()
    assert updated["title"] == "Becoming a Senior Developer" and updated["primary"] is False
    assert client.delete(f"/api/identities/{first['id']}", headers=h(verified_user)).status_code == 204
    journeys = client.get("/api/journeys", headers=h(verified_user)).json()
    assert journeys[0]["identity_id"] is None  # The journey stays.


def test_identities_belong_to_their_owner(client, verified_user, outbox):
    mine = client.post("/api/identities", json={"title": "Becoming a Writer"}, headers=h(verified_user)).json()
    other = other_member(client, outbox)
    assert client.put(f"/api/identities/{mine['id']}", json={"title": "Taken over"}, headers=h(other)).status_code == 404
    assert client.delete(f"/api/identities/{mine['id']}", headers=h(other)).status_code == 404
    assert client.get("/api/identities", headers=h(other)).json() == []


def test_settings_save_and_public_profile_switch_is_shared(client, verified_user):
    current = client.get("/api/settings", headers=h(verified_user)).json()
    assert current["privacy"]["public_profile"] is True
    assert current["notifications"]["reminders"] == {"in_app": True, "email": False, "push": True, "when": "both"}
    assert current["notifications"]["deadlines"]["email"] is True and current["general"]["quiet_on"] is True
    body = {
        "privacy": {**current["privacy"], "public_profile": False, "journeys_public": True},
        "notifications": {**current["notifications"], "followers": {"in_app": False, "email": False}},
    }
    saved = client.put("/api/settings", json=body, headers=h(verified_user)).json()
    assert saved["privacy"]["public_profile"] is False and saved["privacy"]["journeys_public"] is True
    assert saved["notifications"]["followers"] == {"in_app": False, "email": False, "push": True, "when": None}
    assert client.get("/api/profile/me", headers=h(verified_user)).json()["visibility"] == "private"


def test_export_has_your_data_and_no_secrets(client, verified_user):
    make_journey(client, verified_user)
    client.post("/api/journal", json={"title": "Night notes", "body": "Hello"}, headers=h(verified_user))
    data = client.get("/api/settings/export", headers=h(verified_user)).json()
    assert data["account"]["email"] == "adaeze@example.com"
    assert "password_hash" not in data["account"] and "token_version" not in data["account"]
    assert len(data["journeys"]) == 1 and data["journal_entries"][0]["body"] == "Hello"


def test_delete_account_needs_password_and_removes_everything(client, verified_user, db, outbox):
    make_journey(client, verified_user)
    assert client.post("/api/settings/delete-account", json={"password": "wrong-one"}, headers=h(verified_user)).status_code == 403
    assert client.post("/api/settings/delete-account", json={"password": "password123", "birth_date": "1995-05-01"}, headers=h(verified_user)).status_code == 204
    assert client.get("/auth/me", headers=verified_user).status_code == 401
    assert db.journeys.docs == [] and db.users.docs == []
    # The email can be used again.
    response = client.post("/auth/register", json={"name": "Adaeze", "username": "adaeze", "email": "adaeze@example.com", "password": "password123", "birth_date": "1995-05-01"})
    assert response.status_code == 201


def test_change_password_signs_out_other_sessions(client, verified_user):
    wrong = client.post("/auth/password/change", json={"current_password": "nope", "new_password": "newpassword1"}, headers=verified_user)
    assert wrong.status_code == 403
    same = client.post("/auth/password/change", json={"current_password": "password123", "new_password": "password123"}, headers=verified_user)
    assert same.status_code == 422
    response = client.post("/auth/password/change", json={"current_password": "password123", "new_password": "newpassword1"}, headers=verified_user)
    assert response.status_code == 200
    assert client.get("/auth/me", headers=verified_user).status_code == 401  # The old session.
    assert client.get("/auth/me", headers=bearer(response.json()["access_token"])).status_code == 200
    assert client.post("/auth/login", json={"identifier": "adaeze", "password": "newpassword1"}).status_code == 200
