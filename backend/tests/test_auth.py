from app.services import rate_limit
from tests.conftest import bearer, register


# ---------- Usernames and log in ----------


def test_register_returns_unverified_session_and_sends_email(client, outbox):
    data = register(client, username="Adaeze")
    assert data["user"]["username"] == "Adaeze"
    assert data["user"]["email_verified"] is False
    assert data["user"]["onboarded"] is False
    assert data["access_token"]
    assert outbox.count("verify") == 1


def test_duplicate_username_any_case_and_email(client):
    register(client, username="Adaeze")
    r = client.post("/auth/register", json={"name": "Other", "username": "adaeze", "email": "b@x.com", "password": "password123"})
    assert r.status_code == 409 and "username" in r.json()["detail"]
    r = client.post("/auth/register", json={"name": "Other", "username": "other1", "email": "ADAEZE@example.com", "password": "password123"})
    assert r.status_code == 409 and "email" in r.json()["detail"]


def test_invalid_usernames_rejected(client):
    for index, bad in enumerate(["ab", "a" * 31, "bad name", "émile", "admin", "x-y"]):
        r = client.post("/auth/register", json={"name": "Some One", "username": bad, "email": f"u{index}@x.com", "password": "password123"})
        assert r.status_code == 422, bad


def test_username_check_suggests_two(client):
    register(client)
    data = client.get("/auth/username-available", params={"username": "ADAEZE", "name": "Adaeze Okafor"}).json()
    assert data["available"] is False
    assert len(data["suggestions"]) == 2
    assert data["message"].startswith("That username is taken. Try ")
    assert client.get("/auth/username-available", params={"username": "free.name"}).json()["available"] is True


def test_login_with_email_or_username(client):
    register(client)
    for identifier in ["adaeze@example.com", "ADAEZE@EXAMPLE.COM", "adaeze", "AdAeZe"]:
        r = client.post("/auth/login", json={"identifier": identifier, "password": "password123"})
        assert r.status_code == 200, identifier
    assert client.post("/auth/login", json={"email": "adaeze@example.com", "password": "password123"}).status_code == 200
    assert client.post("/auth/login", json={"identifier": "adaeze", "password": "nope"}).status_code == 401


# ---------- Hard email verification ----------


def test_unverified_account_is_blocked_from_the_app(client):
    token = register(client)["access_token"]
    assert client.get("/auth/me", headers=bearer(token)).status_code == 200
    r = client.get("/api/onboarding", headers=bearer(token))
    assert r.status_code == 403 and "verify" in r.json()["detail"]
    assert client.get("/api/journeys", headers=bearer(token)).status_code == 403


def test_verification_link_unlocks_account_once(client, outbox):
    token = register(client)["access_token"]
    link = outbox.last_token("verify")
    assert client.post("/auth/verification/confirm", json={"token": link}).status_code == 200
    assert client.get("/auth/me", headers=bearer(token)).json()["email_verified"] is True
    assert client.get("/api/onboarding", headers=bearer(token)).status_code == 200
    # Single use.
    assert client.post("/auth/verification/confirm", json={"token": link}).status_code == 400


def test_resend_has_cooldown_and_replaces_old_link(client, outbox, db):
    token = register(client)["access_token"]
    first = outbox.last_token("verify")
    r = client.post("/auth/verification/resend", headers=bearer(token))
    assert r.status_code == 429 and "seconds" in r.json()["detail"]
    # Pretend a minute has passed.
    for doc in db.auth_tokens.docs:
        doc["created_at"] = doc["created_at"].replace(year=2000)
    assert client.post("/auth/verification/resend", headers=bearer(token)).json()["sent"] is True
    second = outbox.last_token("verify")
    assert second != first
    assert client.post("/auth/verification/confirm", json={"token": first}).status_code == 400
    assert client.post("/auth/verification/confirm", json={"token": second}).status_code == 200


def test_expired_verification_link_refused(client, outbox, db):
    register(client)
    for doc in db.auth_tokens.docs:
        doc["expires_at"] = doc["expires_at"].replace(year=2000)
    assert client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")}).status_code == 400


def test_change_email_before_verifying(client, outbox):
    token = register(client)["access_token"]
    register(client, username="taken.one", email="taken@example.com")
    r = client.post("/auth/change-email", json={"email": "taken@example.com"}, headers=bearer(token))
    assert r.status_code == 409
    r = client.post("/auth/change-email", json={"email": "New.Address@example.com"}, headers=bearer(token))
    assert r.status_code == 200 and r.json()["email"] == "new.address@example.com"
    assert outbox.sent[-1]["to"] == "new.address@example.com"
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    r = client.post("/auth/change-email", json={"email": "x@example.com"}, headers=bearer(token))
    assert r.status_code == 400


# ---------- Password reset ----------


def test_forgot_password_same_answer_for_unknown_email(client, outbox):
    register(client)
    known = client.post("/auth/password/forgot", json={"email": "adaeze@example.com"})
    unknown = client.post("/auth/password/forgot", json={"email": "nobody@example.com"})
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert outbox.count("reset") == 1


def test_reset_changes_password_signs_out_and_verifies(client, outbox):
    old_token = register(client)["access_token"]
    client.post("/auth/password/forgot", json={"email": "adaeze@example.com"})
    link = outbox.last_token("reset")
    assert client.post("/auth/password/reset", json={"token": link, "password": "short"}).status_code == 422
    assert client.post("/auth/password/reset", json={"token": link, "password": "new-password-1"}).status_code == 200
    # Old session no longer works; old password neither; new one does.
    assert client.get("/auth/me", headers=bearer(old_token)).status_code == 401
    assert client.post("/auth/login", json={"identifier": "adaeze", "password": "password123"}).status_code == 401
    login = client.post("/auth/login", json={"identifier": "adaeze", "password": "new-password-1"}).json()
    assert login["user"]["email_verified"] is True
    # The link is single use.
    assert client.post("/auth/password/reset", json={"token": link, "password": "another-pass-2"}).status_code == 400


def test_reset_link_expires(client, outbox, db):
    register(client)
    client.post("/auth/password/forgot", json={"email": "adaeze@example.com"})
    for doc in db.auth_tokens.docs:
        doc["expires_at"] = doc["expires_at"].replace(year=2000)
    r = client.post("/auth/password/reset", json={"token": outbox.last_token("reset"), "password": "new-password-1"})
    assert r.status_code == 400


def test_login_is_rate_limited(client, monkeypatch):
    from app.config import settings

    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    rate_limit.reset_all()
    codes = [client.post("/auth/login", json={"identifier": "x@example.com", "password": "nope"}).status_code for _ in range(11)]
    assert codes[:10] == [401] * 10
    assert codes[10] == 429
