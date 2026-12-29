"""AI insights for admins (Step 26: AdminAI.html). What Becoming AI notices
across the platform, with possible reasons and ideas to try.

How it stays private:
- The app works out the patterns itself (facts below), from counts and
  dates only. A pattern is only used when every group in it has at least
  MIN_GROUP members.
- Becoming AI (Gemini) only ever sees those numbers and the names of
  circles (community names, not people). It never sees journals, private
  boards, private journeys, messages or anyone's name.
- It suggests; people decide. Nothing about any member changes, and nothing
  is sent until an admin reviews and sends a campaign.

Written once a day (the first visit), kept in ai_insights, with up to
REFRESHES refreshes a day. Without Becoming AI the page still shows the
patterns, in plain words, without reasons.
"""

from datetime import date, datetime, timedelta, timezone

from app.services import ai
from app.services.admin_stats import active_days
from app.services.analytics import FUNNEL, _utc
from app.services.days import iso

MIN_GROUP = 20
REFRESHES = 3


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _pct(part: int, whole: int) -> int:
    return round(part / whole * 100) if whole else 0


async def _all(cursor) -> list:
    return [doc async for doc in cursor]


async def facts(db, today: date) -> tuple[list[dict], dict]:
    """(patterns big enough to mention, platform totals)."""
    now = _utc(today) + timedelta(hours=12)
    since30 = today - timedelta(days=29)
    days = await active_days(db, today - timedelta(days=59), today)

    def active_between(start: date, end: date) -> set:
        out: set = set()
        for i in range((end - start).days + 1):
            out |= days.get(iso(start + timedelta(days=i)), set())
        return out

    active_now, active_before = active_between(since30, today), active_between(today - timedelta(days=59), since30 - timedelta(days=1))
    users = await _all(db.users.find({"deleted": {"$ne": True}}, {"created_at": 1, "onboarding_step": 1, "onboarded_at": 1, "engagement_state": 1}))
    found: list[dict] = []

    # 1. Where onboarding loses people (sign-ups in the last 30 days).
    recent = [u for u in users if _aware(u.get("created_at")) and _aware(u["created_at"]).date() >= since30]
    if len(recent) >= MIN_GROUP:
        reached = [sum(1 for u in recent if u.get("onboarded_at") or (u.get("onboarding_step") or 1) >= step) for _, step in FUNNEL]
        drops = [reached[i - 1] - reached[i] for i in range(1, len(reached))]
        worst = max(range(len(drops)), key=lambda i: drops[i])
        others = [d for i, d in enumerate(drops) if i != worst]
        if drops[worst] > 0:
            found.append({
                "id": "onboarding_drop", "area": "Onboarding", "see": "onboarding", "audience": "onboarding_incomplete",
                "numbers": {
                    "step": FUNNEL[worst + 1][0], "stopped": drops[worst], "signups": len(recent),
                    "share_lost": _pct(drops[worst], len(recent)),
                    "times_other_steps": round(drops[worst] / (sum(others) / len(others)), 1) if others and sum(others) else None,
                },
                "plain": f'{drops[worst]} people stopped at {FUNNEL[worst + 1][0]}',
                "plain_body": f"That step lost {_pct(drops[worst], len(recent))}% of the {len(recent)} people who signed up in the last 30 days.",
            })

    # 2. A habit in the first week, and still active after a month.
    settled = [u for u in users if _aware(u.get("created_at")) and 30 <= (today - _aware(u["created_at"]).date()).days <= 150]
    if len(settled) >= 2 * MIN_GROUP:
        first_habit: dict = {}
        async for h in db.habits.find({"owner_id": {"$in": [u["_id"] for u in settled]}}, {"owner_id": 1, "created_at": 1}):
            at = _aware(h.get("created_at"))
            if at and (h["owner_id"] not in first_habit or at < first_habit[h["owner_id"]]):
                first_habit[h["owner_id"]] = at
        early = [u for u in settled if u["_id"] in first_habit and first_habit[u["_id"]] - _aware(u["created_at"]) <= timedelta(days=7)]
        late = [u for u in settled if u not in early]
        if len(early) >= MIN_GROUP and len(late) >= MIN_GROUP:
            a, b = _pct(sum(1 for u in early if u["_id"] in active_now), len(early)), _pct(sum(1 for u in late if u["_id"] in active_now), len(late))
            if a != b:
                found.append({
                    "id": "habit_first_week", "area": "Habits", "see": "adoption", "audience": None,
                    "numbers": {"with_habit_week_one": len(early), "without": len(late), "active_with": a, "active_without": b},
                    "plain": "A habit in the first week and staying active",
                    "plain_body": f"Members who added a habit in their first week: {a}% active in the last 30 days, against {b}% of those who didn't.",
                })

    # 3. Large circles that have gone quiet.
    quiet = []
    async for c in db.circles.find({"archived_at": None, "member_count": {"$gte": MIN_GROUP}}, {"name": 1, "member_count": 1}):
        posts = await db.posts.count_documents({"circle_id": c["_id"], "created_at": {"$gte": now - timedelta(days=21)}, "removed": {"$ne": True}})
        if posts < 5:
            quiet.append({"name": c["name"], "posts": posts, "members": c.get("member_count", 0)})
    if quiet:
        found.append({
            "id": "quiet_circles", "area": "Circles", "see": "community", "audience": None,
            "numbers": {"circles": quiet[:5], "count": len(quiet)},
            "plain": f"{len(quiet)} Growth {'Circle has' if len(quiet) == 1 else 'Circles have'} gone quiet",
            "plain_body": ", ".join(q["name"] for q in quiet[:5]) + " had fewer than 5 posts each in the last 3 weeks.",
        })

    # 4. Partners: how many have one, and what difference it makes.
    partnered: set = set()
    async for p in db.partnerships.find({"status": "active"}, {"user_ids": 1}):
        partnered.update(p.get("user_ids") or [])
    with_p, without_p = active_now & partnered, active_now - partnered
    if len(with_p) >= MIN_GROUP and len(without_p) >= MIN_GROUP:
        steps: dict = {}
        async for e in db.activity_events.find({"type": {"$in": ["milestone_completed", "goal_completed"]}, "created_at": {"$gte": _utc(since30)}}, {"owner_id": 1}):
            steps[e["owner_id"]] = steps.get(e["owner_id"], 0) + 1
        avg_with = sum(steps.get(u, 0) for u in with_p) / len(with_p)
        avg_without = sum(steps.get(u, 0) for u in without_p) / len(without_p)
        found.append({
            "id": "partners", "area": "Features", "see": "adoption", "audience": None,
            "numbers": {"share_with_partner": _pct(len(with_p), len(active_now)), "milestones_with": round(avg_with, 1), "milestones_without": round(avg_without, 1)},
            "plain": "Accountability partners",
            "plain_body": f"{_pct(len(with_p), len(active_now))}% of active members have a partner. They reached {round(avg_with, 1)} milestones or goals each this month, against {round(avg_without, 1)}.",
        })

    # 5. Members in a circle and staying active.
    in_circle = {m["user_id"] async for m in db.circle_members.find({"status": "active"}, {"user_id": 1})}
    joined_group = [u["_id"] for u in settled]
    a_ids, b_ids = [u for u in joined_group if u in in_circle], [u for u in joined_group if u not in in_circle]
    if len(a_ids) >= MIN_GROUP and len(b_ids) >= MIN_GROUP:
        a, b = _pct(sum(1 for u in a_ids if u in active_now), len(a_ids)), _pct(sum(1 for u in b_ids if u in active_now), len(b_ids))
        found.append({
            "id": "circles_stay", "area": "Circles", "see": "retention", "audience": None,
            "numbers": {"in_circle": len(a_ids), "not_in_circle": len(b_ids), "active_in_circle": a, "active_not_in_circle": b},
            "plain": "Circle members and staying active",
            "plain_body": f"Of members who joined 1–5 months ago, {a}% of those in a Growth Circle were active in the last 30 days, against {b}% of the rest.",
        })

    # 6–7. Groups to follow up with.
    states: dict = {}
    for u in users:
        states[u.get("engagement_state")] = states.get(u.get("engagement_state"), 0) + 1
    for key, state, area, text in (("gone_quiet", "needs_engagement", "Engagement", "gone quiet"), ("inactive", "inactive", "Engagement", "been away two weeks or more")):
        if states.get(state, 0) >= MIN_GROUP:
            found.append({
                "id": key, "area": area, "see": "active", "audience": key,
                "numbers": {"members": states[state]},
                "plain": f"{states[state]} members have {text}",
                "plain_body": "A short, kind message now often brings people back.",
            })

    month_start = today.replace(day=1)
    totals = {
        "active_30": len(active_now),
        "active_30_before": len(active_before),
        "members": len(users),
        "signups_30": len(recent),
        "signups_month": sum(1 for u in users if _aware(u.get("created_at")) and _aware(u["created_at"]).date() >= month_start),
    }
    return found, totals


SYSTEM = (
    "You help the team behind Becoming, a personal growth app (journeys, goals, habits, journal, Growth Circles, challenges, "
    "accountability partners, 30 Days of Becoming). You get counts about the whole platform, worked out by the app. "
    "Write for a non-technical team: plain, short sentences, British spelling, no jargon, no exclamation marks, no emojis. "
    "Use only the numbers given; never invent numbers, names or events. Possible reasons are guesses, so keep them modest. "
    "Ideas must be small things the team can try. Draft messages to members are warm, never guilt-tripping, 2-3 sentences, "
    "start 'Hi {first_name},' and may use only these fill-ins: {first_name}, {journey_name}, {next_milestone}, {circle_name}."
)
SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "insights": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "id": {"type": "string"}, "title": {"type": "string"}, "body": {"type": "string"},
                    "reasons": {"type": "array", "items": {"type": "string"}}, "idea": {"type": "string"},
                },
                "required": ["id", "title", "body", "reasons", "idea"],
            },
        },
        "programme_ideas": {
            "type": "array",
            "items": {"type": "object", "properties": {"title": {"type": "string"}, "body": {"type": "string"}}, "required": ["title", "body"]},
        },
        "draft": {
            "type": "object",
            "properties": {"audience": {"type": "string"}, "for": {"type": "string"}, "subject": {"type": "string"}, "body": {"type": "string"}, "button": {"type": "string"}},
            "required": ["audience", "for", "subject", "body", "button"],
        },
    },
    "required": ["summary", "insights", "programme_ideas", "draft"],
}
AUDIENCES = {"gone_quiet": "Gone quiet", "inactive": "Inactive", "onboarding_incomplete": "Onboarding incomplete", "no_journey": "No active journey"}


def _plain_summary(totals: dict) -> str:
    a, b = totals["active_30"], totals["active_30_before"]
    change = "" if not b else (f", up from {b} the 30 days before" if a > b else f", down from {b} the 30 days before" if a < b else ", the same as the 30 days before")
    return (
        f"{a} {'member was' if a == 1 else 'members were'} active in the last 30 days{change}. "
        f"{totals['signups_30']} joined in that time, out of {totals['members']} members in all."
    )


async def write(found: list[dict], totals: dict) -> dict:
    """Becoming AI's words for the patterns. Falls back to plain words."""
    plain = {
        "summary": _plain_summary(totals),
        "insights": [{"id": f["id"], "title": f["plain"], "body": f["plain_body"], "reasons": [], "idea": ""} for f in found],
        "programme_ideas": [],
        "draft": None,
        "ai": False,
    }
    if not ai.is_configured():
        return plain
    import json

    prompt = (
        "Platform totals: " + json.dumps(totals) + "\n"
        "Patterns (each id must appear once in insights, same order): "
        + json.dumps([{"id": f["id"], "area": f["area"], "numbers": f["numbers"], "draftable_audience": f["audience"]} for f in found])
        + "\nWrite: summary (one paragraph, 2-3 sentences, 'this month in one paragraph'); for each pattern a short title, a body "
        "of 1-2 sentences with its numbers, 1-2 possible reasons and one idea to try; 3 programme ideas (title + one line); and one "
        f"draft message for one of these groups: {', '.join(AUDIENCES)} (pick a draftable_audience if there is one), with 'for' "
        "saying who it's for in a few words."
    )
    try:
        out = await ai.generate(SYSTEM, [{"role": "user", "text": prompt}], schema=SCHEMA, temperature=0.5)
    except ai.AIError:  # Not set up, resting or failed: the plain words still help.
        return plain
    by_id = {i.get("id"): i for i in out.get("insights") or [] if isinstance(i, dict)}
    insights = []
    for f in found:
        i = by_id.get(f["id"]) or {}
        insights.append({
            "id": f["id"],
            "title": str(i.get("title") or f["plain"])[:140],
            "body": str(i.get("body") or f["plain_body"])[:500],
            "reasons": [str(r)[:200] for r in (i.get("reasons") or [])[:2]],
            "idea": str(i.get("idea") or "")[:240],
        })
    draft = out.get("draft") if isinstance(out.get("draft"), dict) else None
    if draft and draft.get("audience") not in AUDIENCES:
        draft = None
    if draft:
        from app.services.campaigns import unknown_tokens

        subject, body = str(draft.get("subject", ""))[:140], str(draft.get("body", ""))[:1200]
        for token in unknown_tokens(subject, body):
            subject, body = subject.replace(f"{{{token}}}", ""), body.replace(f"{{{token}}}", "")
        draft = {"audience": draft["audience"], "for": str(draft.get("for") or AUDIENCES[draft["audience"]])[:120], "subject": subject.strip(), "body": body.strip(), "button": str(draft.get("button") or "Open Becoming")[:40]}
    return {
        "summary": str(out.get("summary") or plain["summary"])[:900],
        "insights": insights,
        "programme_ideas": [{"title": str(p.get("title", ""))[:80], "body": str(p.get("body", ""))[:200]} for p in (out.get("programme_ideas") or [])[:3] if isinstance(p, dict)],
        "draft": draft,
        "ai": True,
    }


async def today_page(db, today: date | None = None, refresh: bool = False) -> dict:
    """Today's insights, written on the first visit of the day."""
    today = today or datetime.now(timezone.utc).date()
    key = iso(today)
    saved = await db.ai_insights.find_one({"_id": key})
    if saved and not refresh:
        return saved
    found, totals = await facts(db, today)
    words = await write(found, totals)
    doc = {
        "facts": found,
        "totals": totals,
        "words": words,
        "generated_at": datetime.now(timezone.utc),
        "refreshes": (saved or {}).get("refreshes", -1) + 1 if saved else 0,
        "dismissed": (saved or {}).get("dismissed", []),
    }
    await db.ai_insights.update_one({"_id": key}, {"$set": doc}, upsert=True)
    return {"_id": key, **doc}


async def dismiss(db, today: date, insight_id: str) -> None:
    saved = await db.ai_insights.find_one({"_id": iso(today)}) or {}
    dismissed = sorted(set(saved.get("dismissed", [])) | {insight_id})
    await db.ai_insights.update_one({"_id": iso(today)}, {"$set": {"dismissed": dismissed}}, upsert=True)
