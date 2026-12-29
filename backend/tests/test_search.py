"""Step 39: the search box at the top of every page."""

from tests.test_circles import make_circle
from tests.test_community import onboard_everyone
from tests.test_journeys import h, make_journey, other_member


def search(client, auth, q):
    response = client.get("/api/search", params={"q": q}, headers=h(auth))
    assert response.status_code == 200, response.text
    return response.json()


def test_search_finds_people_circles_challenges_and_your_own_things(client, db, verified_user, outbox):
    tunde = other_member(client, outbox)
    onboard_everyone(db)
    make_circle(client, tunde, name="Frontend Builders")
    make_journey(client, verified_user)  # "Become a Frontend Developer"
    client.post("/api/habits", json={"title": "Frontend practice", "frequency": "daily"}, headers=h(verified_user))
    client.post("/api/tasks", json={"title": "Fix my frontend CV"}, headers=h(verified_user))
    client.post("/api/journal", json={"title": "Week one", "body": "Frontend is hard but fun."}, headers=h(verified_user))
    # Tunde's private things never show up for Adaeze.
    client.post("/api/journal", json={"title": "Frontend worries", "body": "Private"}, headers=h(tunde))
    make_journey(client, tunde, title="Frontend for Tunde")

    found = search(client, verified_user, "frontend")
    assert [c["name"] for c in found["circles"]] == ["Frontend Builders"]
    kinds = sorted((y["kind"], y["title"]) for y in found["yours"])
    assert kinds == [
        ("habit", "Frontend practice"),
        ("journal", "Week one"),
        ("journey", "Become a Frontend Developer"),
        ("task", "Fix my frontend CV"),
    ]
    assert all(y["link"].startswith("/") for y in found["yours"])

    # People by name; challenges by title.
    assert [p["username"] for p in search(client, verified_user, "tun")["people"]] == ["tunde"]
    assert [c["title"] for c in search(client, verified_user, "financial")["challenges"]] == ["7 Days of Financial Awareness"]

    # Too short: nothing searched.
    assert search(client, verified_user, "f") == {"q": "f", "people": [], "circles": [], "challenges": [], "yours": []}


def test_blocked_people_do_not_show(client, db, verified_user, outbox):
    other_member(client, outbox)
    onboard_everyone(db)
    assert [p["username"] for p in search(client, verified_user, "tunde")["people"]] == ["tunde"]
    assert client.post("/api/people/tunde/block", headers=h(verified_user)).status_code == 204
    assert search(client, verified_user, "tunde")["people"] == []
