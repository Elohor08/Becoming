from tests.conftest import register, bearer


def test_onboarding_starts_with_account_details(client, verified_user):
    data = client.get("/api/onboarding", headers=verified_user).json()
    assert data["step"] == 1 and data["completed"] is False
    assert data["name"] == "Adaeze Okafor" and data["username"] == "adaeze"
    assert data["statement_public"] is True


def test_steps_save_and_resume(client, verified_user):
    h = verified_user
    r = client.patch("/api/onboarding", json={"step": 2, "name": "Adaeze  Okafor", "username": "Adaeze.Builds", "bio": "Runner."}, headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["username"] == "Adaeze.Builds" and r.json()["step"] == 3
    client.patch("/api/onboarding", json={"step": 3, "interests": ["career", "health", "career"]}, headers=h)
    client.patch("/api/onboarding", json={"step": 4, "statement": "  I want to become a builder.  ", "statement_public": False}, headers=h)
    client.patch("/api/onboarding", json={"step": 5, "aspirations": ["Run a 10K", "  ", "₦3m saved"]}, headers=h)
    data = client.get("/api/onboarding", headers=h).json()
    assert data["step"] == 6
    assert data["interests"] == ["career", "health"]
    assert data["statement"] == "I want to become a builder." and data["statement_public"] is False
    assert data["aspirations"] == ["Run a 10K", "₦3m saved"]
    # The new username works for logging in.
    assert client.post("/auth/login", json={"identifier": "adaeze.builds", "password": "password123"}).status_code == 200


def test_going_back_does_not_lose_progress(client, verified_user):
    client.patch("/api/onboarding", json={"step": 5, "aspirations": ["A"]}, headers=verified_user)
    data = client.patch("/api/onboarding", json={"step": 2, "bio": "Changed"}, headers=verified_user).json()
    assert data["step"] == 6


def test_onboarding_validation(client, verified_user, outbox):
    h = verified_user
    assert client.patch("/api/onboarding", json={"step": 3, "interests": ["astrology"]}, headers=h).status_code == 422
    assert client.patch("/api/onboarding", json={"step": 4, "statement": "x" * 281}, headers=h).status_code == 422
    assert client.patch("/api/onboarding", json={"step": 9}, headers=h).status_code == 422
    other = register(client, username="tunde", email="tunde@example.com")
    assert client.patch("/api/onboarding", json={"step": 2, "username": "TUNDE"}, headers=h).status_code == 409


def test_complete_with_first_journey(client, verified_user):
    h = verified_user
    r = client.post(
        "/api/onboarding/complete",
        json={"journey": {"title": "Become a Frontend Developer", "category": "career", "target_month": "2027-06", "aspiration": "Ship 3 products"}},
        headers=h,
    )
    assert r.status_code == 200, r.text
    journey = r.json()["journey"]
    assert journey["visibility"] == "private" and journey["scene"] == "sunrise"
    assert client.get("/auth/me", headers=h).json()["onboarded"] is True
    journeys = client.get("/api/journeys", headers=h).json()
    assert [j["title"] for j in journeys] == ["Become a Frontend Developer"]


def test_skip_for_now_completes_without_journey(client, verified_user):
    r = client.post("/api/onboarding/complete", json={}, headers=verified_user)
    assert r.json() == {"completed": True, "journey": None}
    assert client.get("/api/journeys", headers=verified_user).json() == []


def test_journey_validation_and_privacy(client, verified_user, outbox):
    h = verified_user
    assert client.post("/api/journeys", json={"title": "ab", "category": "career"}, headers=h).status_code == 422
    assert client.post("/api/journeys", json={"title": "Valid title", "category": "nope"}, headers=h).status_code == 422
    assert client.post("/api/journeys", json={"title": "Valid title", "category": "career", "target_month": "2027-13"}, headers=h).status_code == 422
    client.post("/api/journeys", json={"title": "Mine only", "category": "health"}, headers=h)
    # Another person never sees it.
    other = register(client, username="tunde", email="tunde@example.com")
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})
    assert client.get("/api/journeys", headers=bearer(other["access_token"])).json() == []
