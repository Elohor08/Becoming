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
    r = client.post("/auth/register", json={"name": "Other", "username": "adaeze", "email": "b@x.com", "password": "password123", "birth_date": "1995-05-01"})
    assert r.status_code == 409 and "username" in r.json()["detail"]
    r = client.post("/auth/register", json={"name": "Other", "username": "other1", "email": "ADAEZE@example.com", "password": "password123", "birth_date": "1995-05-01"})
    assert r.status_code == 409 and "email" in r.json()["detail"]


def test_invalid_usernames_rejected(client):
    for index, bad in enumerate(["ab", "a" * 31, "bad name", "émile", "admin", "x-y"]):
        r = client.post("/auth/register", json={"name": "Some One", "username": bad, "email": f"u{index}@x.com", "password": "password123", "birth_date": "1995-05-01"})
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
        r = client.post("/auth/login", json={"identifier": identifier, "password": "password123", "birth_date": "1995-05-01"})
        assert r.status_code == 200, identifier
    assert client.post("/auth/login", json={"email": "adaeze@example.com", "password": "password123", "birth_date": "1995-05-01"}).status_code == 200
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
    assert client.post("/auth/login", json={"identifier": "adaeze", "password": "password123", "birth_date": "1995-05-01"}).status_code == 401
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


def _failing_sender(monkeypatch, outbox):
    from app import auth

    async def refuse(to, name, token):
        outbox.sent.append({"kind": "verify", "to": to, "token": token})
        return False

    monkeypatch.setattr(auth, "send_verification_email", refuse)


def test_register_says_when_email_did_not_go(client, outbox, monkeypatch):
    _failing_sender(monkeypatch, outbox)
    assert register(client)["email_sent"] is False


def test_register_says_when_email_went(client, outbox):
    assert register(client)["email_sent"] is True


def test_failed_resend_is_reported_and_can_be_retried(client, outbox, db, monkeypatch):
    _failing_sender(monkeypatch, outbox)
    token = register(client)["access_token"]  # This send fails too, so no cooldown starts.
    headers = {"Authorization": f"Bearer {token}"}
    first = client.post("/auth/verification/resend", headers=headers)
    assert first.status_code == 503
    assert "couldn't send" in first.json()["detail"]
    # A failed send doesn't start the cooldown.
    assert client.post("/auth/verification/resend", headers=headers).status_code == 503


def test_brevo_request_shape(monkeypatch):
    from app.config import settings
    from app.services import email

    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "brevo")
    monkeypatch.setattr(settings, "BREVO_API_KEY", "test-key")
    monkeypatch.setattr(settings, "EMAIL_FROM_ADDRESS", "sender@example.com")
    name, url, headers, body = email._request("amaka@example.com", "Hi", "text", "<p>html</p>")
    assert name == "Brevo" and url.endswith("/v3/smtp/email")
    assert headers["api-key"] == "test-key"
    assert body["sender"] == {"name": "Becoming", "email": "sender@example.com"}
    assert body["to"] == [{"email": "amaka@example.com"}]


def test_no_provider_means_log_only(monkeypatch):
    from app.config import settings
    from app.services import email

    monkeypatch.setattr(settings, "EMAIL_PROVIDER", "brevo")
    monkeypatch.setattr(settings, "EMAIL_FROM_ADDRESS", None)
    assert email._request("a@example.com", "s", "t", "h") is None


# ---------- "How to use Becoming" email (Step 54) ----------


def test_guide_email_once_after_verifying(client, outbox, db):
    token = register(client)["access_token"]
    assert outbox.count("guide") == 0
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    assert outbox.count("guide") == 1
    assert outbox.sent[-1]["to"] == "adaeze@example.com"
    # A reset later doesn't send it again.
    client.post("/auth/password/forgot", json={"email": "adaeze@example.com"})
    client.post("/auth/password/reset", json={"token": outbox.last_token("reset"), "password": "new-password-1"})
    assert outbox.count("guide") == 1
    # The reset signed the old session out, as always.
    assert client.get("/auth/me", headers=bearer(token)).status_code == 401


def test_guide_email_after_reset_that_verifies(client, outbox, db):
    register(client)
    client.post("/auth/password/forgot", json={"email": "adaeze@example.com"})
    client.post("/auth/password/reset", json={"token": outbox.last_token("reset"), "password": "new-password-1"})
    assert outbox.count("guide") == 1
    # Members who joined before Step 54 (verified, no flag) don't get it on a reset.
    register(client, username="older", email="older@example.com")
    user = next(u for u in db.users.docs if u["email"] == "older@example.com")
    user["email_verified"] = True
    client.post("/auth/password/forgot", json={"email": "older@example.com"})
    client.post("/auth/password/reset", json={"token": outbox.last_token("reset"), "password": "new-password-1"})
    assert outbox.count("guide") == 1


def test_guide_email_wording():
    import asyncio
    from app.services import email

    sent = {}

    async def fake(to, subject, text, page, link=None):
        sent.update(to=to, subject=subject, text=text, page=page)
        return True

    original = email.send_email
    email.send_email = fake
    try:
        asyncio.run(email.send_guide_email("a@example.com", "Adaeze <Okafor>"))
    finally:
        email.send_email = original
    assert sent["subject"] == "Welcome to Becoming: here's how to start"
    assert "Hi Adaeze" in sent["text"] and "/guide" in sent["text"] and "Build my system" in sent["text"]
    assert "Read the full guide" in sent["page"] and "/journeys/new" in sent["page"]
