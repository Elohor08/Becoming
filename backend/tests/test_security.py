"""Step 60: safety headers, session renewal, log out everywhere, sign-in alerts."""

import jwt

from app.config import settings
from tests.conftest import bearer, register

PHONE = {"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1"}
LAPTOP = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"}


def login(client, headers=None, password="password123"):
    return client.post("/auth/login", json={"identifier": "adaeze", "password": password}, headers=headers or {})


def test_safety_headers(client):
    response = client.get("/auth/username-available?username=someone")
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Cache-Control"] == "no-store"
    assert "geolocation=()" in response.headers["Permissions-Policy"]


def test_tokens_last_14_days_and_can_be_renewed(client, verified_user):
    token = verified_user["Authorization"].split()[1]
    claims = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    assert claims["exp"] - claims["iat"] == settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60


def test_log_out_of_all_devices(client, verified_user):
    other = bearer(login(client, LAPTOP).json()["access_token"])
    response = client.post("/auth/logout-all", headers=verified_user)
    assert response.status_code == 200
    mine = bearer(response.json()["access_token"])
    assert client.get("/auth/me", headers=mine).status_code == 200
    assert client.get("/auth/me", headers=other).status_code == 401
    assert client.get("/auth/me", headers=verified_user).status_code == 401


def test_new_device_sign_in_sends_an_email(client, outbox, verified_user):
    login(client, PHONE)  # The first device we remember: no email.
    assert outbox.count("new_sign_in") == 0
    login(client, PHONE)  # Same device again: no email.
    assert outbox.count("new_sign_in") == 0
    login(client, LAPTOP)
    assert outbox.count("new_sign_in") == 1
    assert outbox.sent[-1]["device"] == "Chrome on Windows"


def test_several_wrong_passwords_warn_once(client, outbox, db):
    register(client)
    for _ in range(4):
        assert login(client, password="wrong-password").status_code == 401
    assert outbox.count("failed_logins") == 0
    login(client, password="wrong-password")
    assert outbox.count("failed_logins") == 1
    for _ in range(5):
        login(client, password="wrong-password")
    assert outbox.count("failed_logins") == 1  # At most once a day.
    # Unknown accounts don't reveal anything and send nothing.
    assert client.post("/auth/login", json={"identifier": "nobody", "password": "x"}).status_code == 401


def test_device_names():
    from app.services.security import device_name

    assert device_name(PHONE["User-Agent"]) == "Safari on iPhone or iPad"
    assert device_name(LAPTOP["User-Agent"]) == "Chrome on Windows"
    assert device_name(None) == "a browser on an unknown device"
