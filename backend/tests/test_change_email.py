"""Step 36: changing a verified email from Settings."""

from tests.test_journeys import other_member


def ask(client, auth, email, password="password123"):
    return client.post("/auth/email/change", json={"email": email, "password": password}, headers=auth)


def test_change_email_after_confirming_the_new_address(client, verified_user, outbox):
    # Wrong password, same address, someone else's address: refused.
    assert ask(client, verified_user, "ada.new@example.com", "nope").status_code == 403
    assert ask(client, verified_user, "ADAEZE@example.com").status_code == 422
    other_member(client, outbox)
    assert ask(client, verified_user, "tunde@example.com").status_code == 409

    response = ask(client, verified_user, "Ada.New@example.com")
    assert response.status_code == 200, response.text
    assert response.json() == {"pending_email": "ada.new@example.com"}
    link = next(m for m in reversed(outbox.sent) if m["kind"] == "email_change")
    assert link["to"] == "ada.new@example.com"
    notice = next(m for m in reversed(outbox.sent) if m["kind"] == "email_change_notice")
    assert notice["to"] == "adaeze@example.com"

    # Nothing changes until the link is opened.
    current = client.get("/api/settings", headers=verified_user).json()
    assert current["email"] == "adaeze@example.com" and current["pending_email"] == "ada.new@example.com"
    assert client.post("/auth/login", json={"identifier": "ada.new@example.com", "password": "password123"}).status_code == 401

    # Resending too soon waits; a new link replaces the old one.
    assert client.post("/auth/email/change/resend", headers=verified_user).status_code == 429

    # Opened signed out, on any device.
    done = client.post("/auth/email/change/confirm", json={"token": link["token"]})
    assert done.status_code == 200 and done.json() == {"email": "ada.new@example.com"}
    assert outbox.sent[-1] == {"kind": "email_changed", "to": "adaeze@example.com", "new_email": "ada.new@example.com"}
    me = client.get("/auth/me", headers=verified_user).json()
    assert me["email"] == "ada.new@example.com" and me["email_verified"]
    assert client.get("/api/settings", headers=verified_user).json()["pending_email"] is None
    assert client.post("/auth/login", json={"identifier": "ada.new@example.com", "password": "password123"}).status_code == 200
    assert client.post("/auth/login", json={"identifier": "adaeze@example.com", "password": "password123"}).status_code == 401

    # The link works once.
    assert client.post("/auth/email/change/confirm", json={"token": link["token"]}).status_code == 400


def test_cancel_and_replaced_links_stop_working(client, verified_user, outbox):
    ask(client, verified_user, "first@example.com")
    first = outbox.last_token("email_change")
    ask(client, verified_user, "second@example.com")
    second = outbox.last_token("email_change")
    # Only the newest request counts.
    assert client.post("/auth/email/change/confirm", json={"token": first}).status_code == 400

    assert client.post("/auth/email/change/cancel", headers=verified_user).json() == {"pending_email": None}
    assert client.post("/auth/email/change/confirm", json={"token": second}).status_code == 400
    assert client.get("/auth/me", headers=verified_user).json()["email"] == "adaeze@example.com"
    assert client.post("/auth/email/change/resend", headers=verified_user).status_code == 409
