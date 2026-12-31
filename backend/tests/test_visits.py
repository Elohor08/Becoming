"""Step 56: the visitor tracker."""

from tests.conftest import register
from tests.test_admin import admin_emails, codes, open_admin  # noqa: F401  (fixtures)

V1, V2, V3 = "visitor-aaaa1111", "visitor-bbbb2222", "visitor-cccc3333"


def visit(client, visitor, event, source=None, agent="Mozilla/5.0 (iPhone)"):
    return client.post("/api/visits", json={"visitor": visitor, "event": event, "source": source}, headers={"User-Agent": agent})


def test_visits_are_counted_once_and_quietly(client, db):
    assert visit(client, V1, "landing", "WhatsApp").status_code == 204
    visit(client, V1, "landing", "linkedin")  # Again, from somewhere else: the first place counts.
    first = next(d for d in db.visits.docs if d["_id"] == f"{V1}:first")
    assert first["source"] == "whatsapp"
    assert len([d for d in db.visits.docs if d["visitor"] == V1]) == 3  # first, landing, today
    # Odd codes and bots are ignored without an error.
    assert visit(client, "x", "landing").status_code == 204
    assert visit(client, V2, "landing", agent="Googlebot/2.1").status_code == 204
    assert not [d for d in db.visits.docs if d["visitor"] in ("x", V2)]
    assert client.post("/api/visits", json={"visitor": V1, "event": "hack"}).status_code == 422


def test_admin_sees_the_path_and_where_people_came_from(client, db, outbox, verified_user, admin_emails, codes):  # noqa: F811
    visit(client, V1, "landing", "whatsapp")
    visit(client, V1, "signup_open", "whatsapp")
    visit(client, V1, "signup_start", "whatsapp")
    visit(client, V2, "landing", "whatsapp")
    visit(client, V3, "signup_open")  # Straight to sign-up, no share link.
    register(client, username="tunde", email="tunde@example.com", name="Tunde Kareem")
    # A sign-up from the tracked browser remembers it.
    client.post("/auth/register", json={"name": "Ngozi Eze", "username": "ngozi", "email": "ngozi@example.com", "password": "password123", "birth_date": "1995-05-01", "visitor": V1, "came_from": "WhatsApp"})
    ngozi = next(u for u in db.users.docs if u["email"] == "ngozi@example.com")
    assert ngozi["visitor_id"] == V1 and ngozi["came_from"] == "whatsapp"
    client.post("/auth/verification/confirm", json={"token": outbox.last_token("verify")})

    # Members can't read it; admins can.
    assert client.get("/api/admin/visitors", headers={"Authorization": verified_user["Authorization"]}).status_code in (401, 403)
    headers = open_admin(client, verified_user, codes)
    data = client.get("/api/admin/visitors?days=7", headers=headers).json()
    steps = {s["key"]: s["count"] for s in data["funnel"]}
    assert steps == {"visited": 3, "signup_open": 2, "signup_start": 1, "account": 1, "verified": 1, "setup": 0, "journey": 0}
    assert data["total"] == 3 and len(data["series"]) == 7 and data["series"][-1]["visitors"] == 3
    places = {p["source"]: p for p in data["sources"]}
    assert places["whatsapp"]["visitors"] == 2 and places["whatsapp"]["accounts"] == 1 and places["whatsapp"]["label"] == "WhatsApp"
    assert places["direct"]["visitors"] == 1 and places["direct"]["label"] == "Direct / unknown"
    assert "whatsapp" in data["channels"]
