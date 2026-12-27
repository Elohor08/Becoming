"""Step 13: community challenges."""

from datetime import timedelta

from app.services.days import iso, today_in
from tests.test_circles import make_circle
from tests.test_community import third_member
from tests.test_journeys import TZ, h, other_member


def today():
    return today_in(TZ)


def listing(client, auth, tab="discover"):
    response = client.get("/api/challenges", params={"tab": tab}, headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def starter(client, auth, title="7 Days of Financial Awareness"):
    return next(c for c in listing(client, auth)["challenges"] if c["title"] == title)


def detail(client, auth, cid):
    response = client.get(f"/api/challenges/{cid}", headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def body(**fields):
    return {
        "title": "21 Days of Consistency",
        "description": "Show up every day.",
        "category": "personal",
        "days": 21,
        "start_date": iso(today() + timedelta(days=3)),
        "activity": "Do one small thing toward your goal.",
        "prompt": "What did you do today?",
        "rules": ["One small thing counts", ""],
        **fields,
    }


def test_starters_are_real_and_self_paced(client, verified_user):
    data = listing(client, verified_user)
    titles = [c["title"] for c in data["challenges"]]
    assert titles == [
        "30 Days of Learning a New Skill",
        "7 Days of Financial Awareness",
        "21 Days of Daily Reflection",
        "30 Days of Physical Activity",
        "14 Days of Journaling",
    ]
    assert all(c["participants"] == 0 and c["self_paced"] and c["official"] and c["status"] == "open" for c in data["challenges"])
    assert data["counts"] == {"joined": 0, "completed": 0}
    # Listing again doesn't add them twice.
    assert len(listing(client, verified_user)["challenges"]) == 5
    one = detail(client, verified_user, data["challenges"][0]["id"])
    assert one["creator"] == {"kind": "becoming", "name": "the Becoming team"} and one["required"] == 24


def test_join_check_in_progress_and_everyone(client, verified_user, outbox, db):
    tunde = other_member(client, outbox)
    cid = starter(client, verified_user)["id"]
    joined = client.post(f"/api/challenges/{cid}/join", headers=h(verified_user))
    assert joined.status_code == 200, joined.text
    assert joined.json()["me"]["day"] == 1 and joined.json()["me"]["start"] == iso(today())
    assert client.post(f"/api/challenges/{cid}/join", headers=h(verified_user)).status_code == 409
    assert listing(client, verified_user)["counts"]["joined"] == 1

    # An empty check-in is refused; a ticked one counts, and sending again updates it.
    assert client.post(f"/api/challenges/{cid}/checkins", json={}, headers=h(verified_user)).status_code == 422
    first = client.post(f"/api/challenges/{cid}/checkins", json={"text": "Spent ₦2,000 on lunch", "shared": False}, headers=h(verified_user))
    assert first.status_code == 200 and first.json()["done"] == 0
    again = client.post(f"/api/challenges/{cid}/checkins", json={"text": "Lunch and transport", "did_activity": True, "shared": True}, headers=h(verified_user)).json()
    assert again["done"] == 1 and again["checkin"]["day"] == 1
    assert len(db.challenge_checkins.docs) == 1

    # Pretend Adaeze joined 3 days ago and missed day 2.
    part = next(p for p in db.challenge_participants.docs)
    part["start_date"] = iso(today() - timedelta(days=3))
    for c in db.challenge_checkins.docs:
        c["day"], c["date"] = 4, iso(today())
    db.challenge_checkins.docs.append(
        {**db.challenge_checkins.docs[0], "_id": __import__("bson").ObjectId(), "day": 1, "date": iso(today() - timedelta(days=3))}
    )
    db.challenge_checkins.docs.append(
        {**db.challenge_checkins.docs[0], "_id": __import__("bson").ObjectId(), "day": 3, "date": iso(today() - timedelta(days=1))}
    )
    mine = detail(client, verified_user, cid)
    assert mine["me"]["day"] == 4 and mine["me"]["done"] == 3
    assert [d["state"] for d in mine["me"]["days"]] == ["done", "missed", "done", "done", "future", "future", "future"]
    assert mine["me"]["missed"] == [2]
    assert mine["checked_in_yesterday"] == 100 and mine["participants"] == 1

    # Tunde sees the shared check-in, not the private one.
    client.post(f"/api/challenges/{cid}/join", headers=h(tunde))
    theirs = detail(client, tunde, cid)
    assert theirs["participants"] == 2 and theirs["me"]["day"] == 1
    assert {r["person"]["username"] for r in theirs["recent"]} == {"adaeze"}


def test_completion_counts_days_done_not_streaks(client, verified_user, db):
    cid = starter(client, verified_user)["id"]
    client.post(f"/api/challenges/{cid}/join", headers=h(verified_user))
    part = db.challenge_participants.docs[0]
    part["start_date"] = iso(today() - timedelta(days=10))
    from bson import ObjectId

    for day in (1, 2, 4, 5, 6, 7):  # missed day 3: 6 of 7 still completes.
        db.challenge_checkins.docs.append(
            {"_id": ObjectId(), "challenge_id": ObjectId(cid), "user_id": part["user_id"], "day": day, "date": "x", "did_activity": True, "shared": False, "text": None, "created_at": __import__("datetime").datetime.now()}
        )
    done = listing(client, verified_user, "completed")
    assert [c["title"] for c in done["challenges"]] == ["7 Days of Financial Awareness"]
    assert done["challenges"][0]["me"]["completed"] is True and done["counts"] == {"joined": 0, "completed": 1}
    # Ended: no more check-ins.
    assert client.post(f"/api/challenges/{cid}/checkins", json={"did_activity": True}, headers=h(verified_user)).status_code == 409


def test_leave_takes_check_ins_and_rejoining_starts_afresh(client, verified_user, db):
    cid = starter(client, verified_user)["id"]
    client.post(f"/api/challenges/{cid}/join", headers=h(verified_user))
    client.post(f"/api/challenges/{cid}/checkins", json={"did_activity": True}, headers=h(verified_user))
    assert client.post(f"/api/challenges/{cid}/leave", headers=h(verified_user)).status_code == 204
    assert db.challenge_checkins.docs == [] and db.challenge_participants.docs == []
    assert client.post(f"/api/challenges/{cid}/leave", headers=h(verified_user)).status_code == 409
    again = client.post(f"/api/challenges/{cid}/join", headers=h(verified_user)).json()
    assert again["me"]["done"] == 0


def test_create_fixed_challenge_and_rules(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    bad = [
        body(days=10),
        body(category="cooking"),
        body(start_date=iso(today() - timedelta(days=1))),
        body(start_date=iso(today() + timedelta(days=90))),
        body(title="Hi"),
    ]
    for b in bad:
        assert client.post("/api/challenges", json=b, headers=h(verified_user)).status_code == 422, b
    made = client.post("/api/challenges", json=body(), headers=h(verified_user))
    assert made.status_code == 201, made.text
    cid = made.json()["id"]
    mine = detail(client, verified_user, cid)
    assert mine["status"] == "upcoming" and mine["joined"] and mine["rules"] == ["One small thing counts"] and mine["required"] == 17
    assert mine["can_delete"] is True and mine["creator"]["username"] == "adaeze"
    # Before it starts nobody can check in.
    assert client.post(f"/api/challenges/{cid}/checkins", json={"did_activity": True}, headers=h(verified_user)).status_code == 409

    joined = client.post(f"/api/challenges/{cid}/join", headers=h(tunde)).json()
    assert joined["me"]["start"] == mine["start"]
    assert client.delete(f"/api/challenges/{cid}", headers=h(tunde)).status_code == 403
    assert client.delete(f"/api/challenges/{cid}", headers=h(verified_user)).status_code == 409
    client.post(f"/api/challenges/{cid}/leave", headers=h(tunde))
    assert client.delete(f"/api/challenges/{cid}", headers=h(verified_user)).status_code == 204


def test_circle_challenges_stay_in_the_circle(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    circle = make_circle(client, verified_user)
    assert client.post("/api/challenges", json=body(circle_id=circle["id"]), headers=h(tunde)).status_code == 403
    cid = client.post("/api/challenges", json=body(circle_id=circle["id"]), headers=h(verified_user)).json()["id"]
    assert detail(client, verified_user, cid)["circle"]["name"] == circle["name"]
    assert client.get(f"/api/challenges/{cid}", headers=h(tunde)).status_code == 404
    assert all(c["id"] != cid for c in listing(client, tunde)["challenges"])


def test_blocked_creators_are_hidden_and_limits(client, verified_user, outbox):
    tunde = other_member(client, outbox)
    cid = client.post("/api/challenges", json=body(), headers=h(tunde)).json()["id"]
    assert client.post("/api/people/tunde/block", headers=h(verified_user)).status_code == 204
    assert client.get(f"/api/challenges/{cid}", headers=h(verified_user)).status_code == 404
    # Three new challenges a day.
    for n in range(2):
        assert client.post("/api/challenges", json=body(title=f"Challenge number {n}"), headers=h(tunde)).status_code == 201
    assert client.post("/api/challenges", json=body(title="One too many"), headers=h(tunde)).status_code == 429


def test_account_deletion_keeps_challenges_others_joined(client, verified_user, outbox, db):
    ngozi = third_member(client, outbox)
    kept = client.post("/api/challenges", json=body(), headers=h(verified_user)).json()["id"]
    client.post("/api/challenges", json=body(title="Nobody joins this one"), headers=h(verified_user))
    client.post(f"/api/challenges/{kept}/join", headers=h(ngozi))
    gone = client.post("/api/settings/delete-account", json={"password": "password123"}, headers=h(verified_user))
    assert gone.status_code == 204, gone.text
    left = detail(client, ngozi, kept)
    assert left["creator"]["kind"] == "gone" and left["participants"] == 1
    assert len([c for c in db.challenges.docs if not c.get("official")]) == 1
