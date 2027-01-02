"""Step 62: send the "How to use Becoming" email once to earlier members."""

from tests.conftest import register
from tests.test_admin import admin_emails, codes, open_admin  # noqa: F401


def earlier_member(client, db, username, email):
    """Someone who confirmed their email before the guide email existed."""
    register(client, username=username, email=email, name="Early Bird")
    user = next(u for u in db.users.docs if u["email"] == email)
    user["email_verified"] = True
    user.pop("guide_emailed", None)
    return user


def test_guide_goes_once_to_earlier_members(client, db, outbox, verified_user, admin_emails, codes):
    admin = open_admin(client, verified_user, codes)
    earlier_member(client, db, "tunde", "tunde@example.com")
    earlier_member(client, db, "ngozi", "ngozi@example.com")
    register(client, username="notyet", email="notyet@example.com", name="Not Confirmed")  # Unverified: left out.

    preview = client.get("/api/admin/engagement/guide-email", headers=admin).json()
    assert preview["waiting"] == 2
    assert all("***@" in sample for sample in preview["sample"])

    before = outbox.count("guide")
    assert client.post("/api/admin/engagement/guide-email", headers=admin, json={"confirm": False}).status_code == 422
    sent = client.post("/api/admin/engagement/guide-email", headers=admin, json={"confirm": True}).json()
    assert sent == {"sending": 2, "left": 0}
    assert outbox.count("guide") == before + 2
    # Pressing again sends nothing more.
    assert client.post("/api/admin/engagement/guide-email", headers=admin, json={"confirm": True}).json() == {"sending": 0, "left": 0}
    assert outbox.count("guide") == before + 2
    assert any(entry["action"] == "Sent the How to use Becoming email" for entry in db.audit_log.docs)


def test_only_admins_can_send_it(client, verified_user):
    assert client.get("/api/admin/engagement/guide-email", headers=verified_user).status_code == 403
    assert client.post("/api/admin/engagement/guide-email", headers=verified_user, json={"confirm": True}).status_code == 403
