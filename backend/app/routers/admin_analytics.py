"""Analytics and AI insights (Step 26: AdminAnalytics.html, AdminAI.html).
Super admins and analysts. Counts only: see services/analytics.py and
services/insights.py for what is (and isn't) used.
"""

import csv
import io
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import StreamingResponse

from app.services import admin_access as access
from app.services import analytics, audit, insights

router = APIRouter(prefix="/api/admin", tags=["Admin"])


def _today():
    return datetime.now(timezone.utc).date()


@router.get("/analytics")
async def get_analytics(
    request: Request,
    user: access.Analytics,
    months: int = 6,
    compare: bool = False,
    fresh: bool = False,
):
    return await analytics.report(request.app.state.db, _months(months), compare, fresh=fresh)


def _months(months: int) -> int:
    if months not in (3, 6, 12):
        raise HTTPException(status_code=422, detail="Pick 3, 6 or 12 months.")
    return months


@router.get("/analytics.csv")
async def export_analytics(request: Request, user: access.Analytics, months: int = 6):
    """Month by month counts and feature use. No names, no emails."""
    db = request.app.state.db
    months = _months(months)
    data = await analytics.report(db, months, False)
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Month", "Registrations", "Monthly active", "Weekly active (average)", "Daily active (average)"])
    regs = {r["date"]: r["count"] for r in data["registrations"]}
    for row in data["active"]:
        w.writerow([row["date"][:7], regs.get(row["date"], 0), row["monthly"], row["weekly"], row["daily"]])
    w.writerow([])
    w.writerow(["Feature (last 30 days)", "Members", "Share of active members (%)"])
    for a in data["adoption"]:
        w.writerow([a["label"], a["users"], a["pct"]])
    w.writerow([])
    w.writerow(["Joined", "Members"] + [f"Month {i}" for i in range(months)])
    for r in data["retention"]:
        w.writerow([r["date"][:7], r["joined"]] + [f"{m}%" for m in r["months"]])
    await audit.record(db, user, user["admin_role"], "Exported analytics", target_type="Report", target_label=f"Last {months} months")
    out.seek(0)
    return StreamingResponse(iter([out.getvalue()]), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="becoming-analytics.csv"'})


def _page(doc: dict, user: dict) -> dict:
    words = doc["words"]
    facts = {f["id"]: f for f in doc["facts"]}
    dismissed = set(doc.get("dismissed", []))
    cards = []
    for i in words["insights"]:
        f = facts.get(i["id"])
        if not f or i["id"] in dismissed:
            continue
        cards.append({**i, "area": f["area"], "see": f["see"], "audience": f["audience"]})
    return {
        "date": doc["_id"],
        "generated_at": doc["generated_at"],
        "summary": words["summary"],
        "ai": words.get("ai", False),
        "insights": cards,
        "dismissed": len(dismissed & set(facts)),
        "programme_ideas": words.get("programme_ideas") or [],
        "draft": words.get("draft"),
        "refreshes_left": max(0, insights.REFRESHES - doc.get("refreshes", 0)),
        "can_draft": access.can(user, "engagement"),
        "min_group": insights.MIN_GROUP,
    }


@router.get("/insights")
async def get_insights(request: Request, user: access.Analytics):
    return _page(await insights.today_page(request.app.state.db, _today()), user)


@router.post("/insights/refresh")
async def refresh_insights(request: Request, user: access.Analytics):
    db = request.app.state.db
    saved = await db.ai_insights.find_one({"_id": _today().isoformat()})
    if saved and saved.get("refreshes", 0) >= insights.REFRESHES:
        raise HTTPException(status_code=429, detail="That's today's refreshes used. New insights come tomorrow.")
    doc = await insights.today_page(db, _today(), refresh=True)
    await audit.record(db, user, user["admin_role"], "Refreshed AI insights", target_type="Report", target_label="AI insights")
    return _page(doc, user)


@router.post("/insights/{insight_id}/dismiss", status_code=204)
async def dismiss_insight(insight_id: str, request: Request, user: access.Analytics):
    """'Not useful': hides the card for today."""
    if len(insight_id) > 40:
        raise HTTPException(status_code=404, detail="We couldn't find that insight.")
    await insights.dismiss(request.app.state.db, _today(), insight_id)
