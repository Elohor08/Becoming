"""Safety for younger members, Step 43: date of birth at sign-up, under-13s
can't join, and under-18s only hear from people they follow."""

from datetime import date

from app.services.age import age_on
from tests.conftest import bearer, register
from tests.test_admin import admin_emails, codes, open_admin, user_by_email  # noqa: F401  (fixtures)
from tests.test_community import onboard_everyone
from tests.test_journeys import h


def years_ago(years: int, days: int = 0) -> str:
    today = date.today()
    born = today.replace(year=today.year - years)
    return date.fromordinal(born.toordinal() - days).isoformat()


def member(client, outbox, username, birth_date):
    data = register(client, username=username, email=f"{username}@example.com", name=f"{username.title()} Test", birth_date=birth_date)
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    return bearer(data["access_token"])


def test_sign_up_needs_a_date_of_birth_and_age_13(client):
    body = {"name": "Kid", "username": "kiddo", "email": "kid@example.com", "password": "password123"}
    assert client.post("/auth/register", json=body).status_code == 422
    # Twelve and a day short of thirteen: not yet.
    young = client.post("/auth/register", json={**body, "birth_date": years_ago(13, -1)})
    assert young.status_code == 422 and "13 or older" in young.text
    assert client.post("/auth/register", json={**body, "birth_date": "2099-01-01"}).status_code == 422
    assert client.post("/auth/register", json={**body, "birth_date": "31/05/2001"}).status_code == 422
    ok = client.post("/auth/register", json={**body, "birth_date": years_ago(13)})
    assert ok.status_code == 201, ok.text
    assert ok.json()["user"]["under_18"] is True


def test_age_counts_birthdays():
    assert age_on("2000-06-15", date(2018, 6, 14)) == 17
    assert age_on("2000-06-15", date(2018, 6, 15)) == 18
    assert age_on(None) is None


def test_under_18s_only_hear_from_people_they_follow(client, outbox, db):
    adult = member(client, outbox, "tunde", "1990-01-01")
    teen = member(client, outbox, "kemi", years_ago(15))
    onboard_everyone(db)

    # Not findable, not messageable, not invitable by a stranger.
    found = client.get("/api/people", params={"q": "kemi"}, headers=h(adult)).json()
    assert not any(p["username"] == "kemi" for p in (found["people"] if isinstance(found, dict) else found))
    blocked = client.post("/api/messages/conversations", json={"username": "kemi", "body": "Hi there"}, headers=h(adult))
    assert blocked.status_code == 403, blocked.text
    assert client.post("/api/partners/invite", json={"username": "kemi"}, headers=h(adult)).status_code == 403

    # The teen's setting is locked to "people I follow".
    settings = client.get("/api/settings", headers=h(teen)).json()
    assert settings["under_18"] is True and settings["privacy"]["messages_from"] == "following"
    saved = client.put("/api/settings", json={"privacy": {**settings["privacy"], "messages_from": "everyone"}}, headers=h(teen)).json()
    assert saved["privacy"]["messages_from"] == "following"

    # Once the teen follows the adult, the adult can find and message them.
    assert client.post("/api/people/tunde/follow", headers=h(teen)).status_code in (200, 201), "follow"
    found = client.get("/api/people", params={"q": "kemi"}, headers=h(adult)).json()
    assert any(p["username"] == "kemi" for p in (found["people"] if isinstance(found, dict) else found))
    sent = client.post("/api/messages/conversations", json={"username": "kemi", "body": "Thanks for the follow"}, headers=h(adult))
    assert sent.status_code == 201, sent.text

    # The teen can still message adults in the usual way.
    other = member(client, outbox, "ngozi", "1988-03-03")
    onboard_everyone(db)
    assert client.post("/api/messages/conversations", json={"username": "ngozi", "body": "Hello"}, headers=h(teen)).status_code == 201
    assert other


def test_adults_are_unchanged_and_older_accounts_count_as_adults(client, outbox, db, verified_user):
    adult = member(client, outbox, "tunde", "1990-01-01")
    onboard_everyone(db)
    # verified_user is an adult: strangers' messages arrive as requests as before.
    assert client.post("/api/messages/conversations", json={"username": "adaeze", "body": "Hi"}, headers=h(adult)).status_code == 201

    # A member from before Step 43 has no date of birth: an adult until they add one.
    old = user_by_email(db, "tunde@example.com")
    old["birth_date"] = None
    assert client.get("/api/settings", headers=h(adult)).json()["under_18"] is False
    added = client.put("/api/settings/birth-date", json={"birth_date": years_ago(16)}, headers=h(adult))
    assert added.status_code == 200 and added.json()["under_18"] is True
    # It can't then be changed to switch the protections off.
    again = client.put("/api/settings/birth-date", json={"birth_date": "1990-01-01"}, headers=h(adult))
    assert again.status_code == 409


def test_admins_see_an_under_18_label(client, outbox, db, verified_user, codes, admin_emails):  # noqa: F811
    member(client, outbox, "kemi", years_ago(15))
    kemi = user_by_email(db, "kemi@example.com")
    headers = open_admin(client, verified_user, codes)
    r = client.get(f"/api/admin/members/{kemi['_id']}", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["under_18"] is True
    assert "birth" not in r.text
