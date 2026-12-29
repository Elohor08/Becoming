"""Invite a friend, Step 44."""

from tests.conftest import bearer
from tests.test_admin import admin_emails, codes, open_admin, user_by_email  # noqa: F401  (fixtures)
from tests.test_journeys import h
from tests.test_young_members import years_ago


def join(client, outbox, username, invited_by, birth_date="1996-04-04", verify=True):
    body = {"name": f"{username.title()} Friend", "username": username, "email": f"{username}@example.com", "password": "password123", "birth_date": birth_date, "invited_by": invited_by}
    r = client.post("/auth/register", json=body)
    assert r.status_code == 201, r.text
    if verify:
        client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    return bearer(r.json()["access_token"])


def test_invite_link_page_and_joining(client, outbox, db, verified_user):
    mine = client.get("/api/invites/me", headers=h(verified_user)).json()
    assert mine == {"path": "/join/adaeze", "joined": 0}

    # Anyone can open the page; it shows only a first name.
    page = client.get("/api/invites/adaeze").json()
    assert page == {"username": "adaeze", "first_name": "Adaeze"}
    assert client.get("/api/invites/nobody-here").json()["first_name"] is None

    # Signed up but not confirmed yet: nothing happens.
    tunde = join(client, outbox, "tunde", "adaeze", verify=False)
    assert client.get("/api/invites/me", headers=h(verified_user)).json()["joined"] == 0
    assert not db.follows.docs

    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    assert client.get("/api/invites/me", headers=h(verified_user)).json()["joined"] == 1
    pairs = {(f["follower_id"], f["followee_id"]) for f in db.follows.docs}
    a, t = user_by_email(db, "adaeze@example.com")["_id"], user_by_email(db, "tunde@example.com")["_id"]
    assert pairs == {(a, t), (t, a)}
    note = next(n for n in db.notifications.docs if n["kind"] == "invite_joined")
    assert note["user_id"] == a and t in note["actor_ids"]
    listed = client.get("/api/notifications", headers=h(verified_user)).json()
    rows = listed["notifications"] if isinstance(listed, dict) else listed
    assert any(r["kind"] == "invite_joined" and r["link"] == "/u/tunde" for r in rows)
    assert tunde


def test_unknown_invites_still_sign_up(client, outbox, db):
    join(client, outbox, "ngozi", "no-such-person")
    assert user_by_email(db, "ngozi@example.com")["invited_by"] is None
    assert not db.follows.docs


def test_private_and_young_inviters_stay_anonymous(client, outbox, db, verified_user):
    db.profiles.docs.append({"user_id": user_by_email(db, "adaeze@example.com")["_id"], "visibility": "private"})
    assert client.get("/api/invites/adaeze").json()["first_name"] is None
    join(client, outbox, "kemi", None, birth_date=years_ago(15))
    assert client.get("/api/invites/kemi").json() == {"username": "kemi", "first_name": None}


def test_admins_see_who_invited_whom(client, outbox, db, verified_user, codes, admin_emails):  # noqa: F811
    join(client, outbox, "tunde", "adaeze")
    headers = open_admin(client, verified_user, codes)
    tunde = user_by_email(db, "tunde@example.com")
    detail = client.get(f"/api/admin/members/{tunde['_id']}", headers=headers).json()
    assert detail["invited_by"] == "adaeze" and detail["invited_count"] == 0
    me = client.get(f"/api/admin/members/{user_by_email(db, 'adaeze@example.com')['_id']}", headers=headers).json()
    assert me["invited_count"] == 1
    overview = client.get("/api/admin/overview", headers=headers).json()
    assert overview["cards"]["registered"]["invited"] == 1
