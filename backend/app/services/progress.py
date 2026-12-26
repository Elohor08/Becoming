"""Journey progress: stops along the path.

A journey's goals each hold milestones. Laid end to end (goals in order, then
milestones in order) those milestones are the journey's stops. Progress is
"stops reached", never an invented percentage (PRD 10.5). The next stop is
the first milestone not yet reached.
"""

from datetime import date

from app.services.days import iso


def goal_status(goal: dict, milestones: list[dict], today: date) -> str:
    """PRD 11.2: Not started, In progress, Completed, Overdue."""
    if goal.get("completed_on"):
        return "completed"
    if goal.get("deadline") and goal["deadline"] < iso(today):
        return "overdue"
    started = any(m.get("completed_on") for m in milestones) or (goal.get("start_date") or "9999") <= iso(today)
    return "in_progress" if started else "not_started"


def ordered(docs: list[dict]) -> list[dict]:
    return sorted(docs, key=lambda d: (d.get("order", 0), d.get("created_at")))


def stops_for(goals: list[dict], milestones: list[dict]) -> list[dict]:
    """Milestones in path order, each knowing its goal."""
    by_goal: dict = {}
    for milestone in milestones:
        by_goal.setdefault(milestone["goal_id"], []).append(milestone)
    stops = []
    for goal in ordered(goals):
        for milestone in ordered(by_goal.get(goal["_id"], [])):
            stops.append({**milestone, "goal_title": goal["title"]})
    return stops


def summary(stops: list[dict]) -> dict:
    reached = sum(1 for stop in stops if stop.get("completed_on"))
    upcoming = next((stop for stop in stops if not stop.get("completed_on")), None)
    return {
        "stops_reached": reached,
        "stops_total": len(stops),
        "current_stop": stops.index(upcoming) + 1 if upcoming else None,
        "next_stop": {
            "id": str(upcoming["_id"]),
            "title": upcoming["title"],
            "due_date": upcoming.get("due_date"),
            "goal_id": str(upcoming["goal_id"]),
        }
        if upcoming
        else None,
    }


async def progress_by_journey(db, owner_id, journey_ids: list) -> dict:
    """{journey_id: summary} with two queries, however many journeys."""
    if not journey_ids:
        return {}
    goals = [g async for g in db.goals.find({"owner_id": owner_id, "journey_id": {"$in": journey_ids}})]
    milestones = [m async for m in db.milestones.find({"owner_id": owner_id, "journey_id": {"$in": journey_ids}})]
    result = {}
    for journey_id in journey_ids:
        journey_goals = [g for g in goals if g["journey_id"] == journey_id]
        journey_milestones = [m for m in milestones if m["journey_id"] == journey_id]
        result[journey_id] = summary(stops_for(journey_goals, journey_milestones))
    return result
