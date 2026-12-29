"""Step 26: analytics (counts over time) and AI insights (patterns across
groups of 20 or more, written up by Becoming AI from numbers only)."""

from datetime import datetime, timedelta, timezone

from bson import ObjectId

from app.services.days import iso
from tests.test_admin import admin_emails, codes, open_admin, other_member, user_by_email  # noqa: F401
from tests.test_journeys import h


def today():
    return datetime.now(timezone.utc).date()


def crowd(db, n, **fields):
    """n quiet members added straight to the database (no names reach the AI)."""
    now = datetime.now(timezone.utc)
    ids = []
    for i in range(n):
        doc = {
            "_id": ObjectId(), "email": f"crowd{i}@example.com", "name": f"Crowd Person {i}", "username": f"crowd{i}",
            "email_verified": True, "created_at": now - timedelta(days=60), "onboarded_at": now - timedelta(days=59),
            "onboarding_step": 7, "last_active_at": now - timedelta(days=10), "engagement_state": "needs_engagement",
            "engagement_state_at": now, **fields,
        }
        db.users.docs.append(doc)
        ids.append(doc["_id"])
    return ids


def test_analytics_counts_activity_and_signups(client, db, outbox, verified_user, admin_emails, codes):
    tunde = other_member(client, outbox)
    admin = open_admin(client, verified_user, codes)
    t = user_by_email(db, "tunde@example.com")
    a = user_by_email(db, "adaeze@example.com")
    db.habit_logs.docs.append({"_id": ObjectId(), "habit_id": ObjectId(), "owner_id": t["_id"], "date": iso(today())})
    db.journal_entries.docs.append({"_id": ObjectId(), "owner_id": a["_id"], "date": iso(today()), "title": "private", "body": "never read"})
    t["onboarding_step"] = 4  # Stopped at "Who do you want to become?"

    r = client.get("/api/admin/analytics?months=6", headers=admin)
    assert r.status_code == 200, r.text
    data = r.json()
    assert len(data["active"]) == 6 and data["active"][-1]["monthly"] == 2
    assert data["registrations"][-1]["count"] == 2 and data["totals"]["registrations"] == 2
    adoption = {x["key"]: x for x in data["adoption"]}
    assert adoption["habits"]["pct"] == 50 and adoption["journal"]["pct"] == 50 and adoption["ai"]["pct"] == 0
    if data["funnel_month"] == iso(today().replace(day=1)):
        assert data["funnel"][0]["count"] == 2 and data["funnel"][2]["count"] == 1 and data["funnel"][3]["count"] == 0
        assert sum(row["biggest"] for row in data["funnel"]) == 1  # One step is marked "biggest drop".
    assert data["retention"][-1]["months"] == [100]
    assert data["community"]["posts"] == 0

    # Kept for an hour; "fresh" counts again.
    again = client.get("/api/admin/analytics?months=6", headers=admin).json()
    assert again["computed_at"] == data["computed_at"]
    assert client.get("/api/admin/analytics?months=5", headers=admin).status_code == 422
    compared = client.get("/api/admin/analytics?months=3&compare=true", headers=admin).json()
    assert len(compared["active"]) == 3 and len(compared["active_before"]) == 3

    csv = client.get("/api/admin/analytics.csv?months=3", headers=admin)
    assert csv.status_code == 200 and "Monthly active" in csv.text and "@example.com" not in csv.text and "Tunde" not in csv.text
    assert any(e["action"] == "Exported analytics" for e in db.audit_log.docs)

    # Analysts see analytics; members don't.
    a["admin_role"] = "analyst"
    assert client.get("/api/admin/analytics", headers=admin).status_code == 200
    assert client.get("/api/admin/analytics", headers=h(tunde)).status_code == 403


def test_insights_need_groups_of_twenty(client, db, outbox, verified_user, admin_emails, codes, monkeypatch):
    other_member(client, outbox)
    admin = open_admin(client, verified_user, codes)
    monkeypatch.setattr("app.services.ai.is_configured", lambda: False)
    page = client.get("/api/admin/insights", headers=admin).json()
    assert page["insights"] == [] and page["ai"] is False and page["min_group"] == 20
    assert "members were active in the last 30 days" in page["summary"] or "member was active" in page["summary"]
    assert page["can_draft"] is True and page["refreshes_left"] == 3


def test_insights_written_from_numbers_only(client, db, outbox, verified_user, admin_emails, codes, monkeypatch):
    admin = open_admin(client, verified_user, codes)
    crowd(db, 24)
    seen = []

    async def fake(system, messages, **kwargs):
        text = messages[0]["text"]
        seen.append(text)
        assert "Crowd Person" not in text and "@example.com" not in text  # Numbers only.
        return {
            "summary": "Becoming is steady this month.",
            "insights": [{"id": "gone_quiet", "title": "24 members have gone quiet", "body": "A kind note helps.", "reasons": ["Holidays."], "idea": "Send a short hello."}],
            "programme_ideas": [{"title": "Second-month reset", "body": "A short programme for month two."}],
            "draft": {"audience": "gone_quiet", "for": "Members who've gone quiet", "subject": "Still here, {first_name}", "body": "Hi {first_name}, {secret} one step.", "button": "Take a step"},
        }

    monkeypatch.setattr("app.services.ai.generate", fake)
    monkeypatch.setattr("app.services.ai.is_configured", lambda: True)
    page = client.get("/api/admin/insights", headers=admin).json()
    assert page["ai"] is True and page["summary"] == "Becoming is steady this month."
    [card] = page["insights"]
    assert card["id"] == "gone_quiet" and card["audience"] == "gone_quiet" and card["reasons"] == ["Holidays."] and card["area"] == "Engagement"
    assert page["draft"]["audience"] == "gone_quiet" and "{secret}" not in page["draft"]["body"]
    assert page["programme_ideas"][0]["title"] == "Second-month reset"
    assert '"members": 24' in seen[0]

    # Written once a day: a second visit doesn't ask the AI again.
    client.get("/api/admin/insights", headers=admin)
    assert len(seen) == 1

    # Not useful hides the card.
    assert client.post("/api/admin/insights/gone_quiet/dismiss", headers=admin).status_code == 204
    page = client.get("/api/admin/insights", headers=admin).json()
    assert page["insights"] == [] and page["dismissed"] == 1

    # Three refreshes a day.
    for left in (2, 1, 0):
        r = client.post("/api/admin/insights/refresh", headers=admin)
        assert r.status_code == 200 and r.json()["refreshes_left"] == left
    assert client.post("/api/admin/insights/refresh", headers=admin).status_code == 429

    # Analysts read it but can't draft campaigns.
    user_by_email(db, "adaeze@example.com")["admin_role"] = "analyst"
    assert client.get("/api/admin/insights", headers=admin).json()["can_draft"] is False
