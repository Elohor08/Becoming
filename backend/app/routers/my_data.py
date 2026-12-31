"""Your progress in a form people can read (Step 50).

GET /api/settings/report      what the printable "My Becoming" report shows
GET /api/settings/export.xlsx a spreadsheet: journeys, goals, milestones,
                              habits, check-ins and tasks, one sheet each

Only the member's own things. The raw copy of everything stays at
/api/settings/export (settings.py).
"""

from datetime import date

from fastapi import APIRouter, Request, Response

from app.categories import CATEGORIES
from app.deps import CurrentUser
from app.routers.habits import _streaks
from app.routers.journeys import schedule_label
from app.services import xlsx
from app.services.days import Today, iso
from app.services.progress import goal_status, ordered, stops_for

router = APIRouter(prefix="/api/settings", tags=["Settings"])

STATUS = {
    "active": "Active",
    "not_started": "Not started",
    "paused": "Paused",
    "completed": "Completed",
    "in_progress": "In progress",
    "overdue": "Overdue",
}


async def _gather(db, user: dict, today: date) -> dict:
    """Everything both the report and the spreadsheet use, read once."""
    owner = {"owner_id": user["_id"]}
    journeys = [j async for j in db.journeys.find(owner).sort("created_at", 1)]
    goals = [g async for g in db.goals.find(owner)]
    milestones = [m async for m in db.milestones.find(owner)]
    habits = [h async for h in db.habits.find(owner).sort("created_at", 1)]
    tasks = [t async for t in db.tasks.find(owner).sort("created_at", 1)]
    logs = [log async for log in db.habit_logs.find(owner).sort("date", 1)]
    ticks: dict = {}
    for log in logs:
        ticks.setdefault(log["habit_id"], set()).add(log["date"])
    return {"journeys": journeys, "goals": goals, "milestones": milestones, "habits": habits, "tasks": tasks, "logs": logs, "ticks": ticks}


def _habit_row(habit: dict, ticks: set, today: date) -> dict:
    month = iso(today)[:7]
    streak = _streaks(habit, ticks, today) if not habit.get("archived") else {"current": 0, "longest": 0, "unit": "days"}
    return {
        "title": habit["title"],
        "category": CATEGORIES.get(habit.get("category") or "", ""),
        "schedule": schedule_label(habit),
        "reminder": habit.get("reminder"),
        "status": "Archived" if habit.get("archived") else "Paused" if habit.get("paused") else "Active",
        "streak": streak["current"],
        "longest": streak["longest"],
        "unit": streak["unit"],
        "this_month": sum(1 for d in ticks if d.startswith(month)),
        "all_time": len(ticks),
        "start_date": habit.get("start_date"),
    }


def _journeys(data: dict, today: date) -> list[dict]:
    by_journey: dict = {}
    for goal in data["goals"]:
        by_journey.setdefault(goal["journey_id"], []).append(goal)
    by_goal: dict = {}
    for milestone in data["milestones"]:
        by_goal.setdefault(milestone["goal_id"], []).append(milestone)
    out = []
    for journey in data["journeys"]:
        goals = ordered(by_journey.get(journey["_id"], []))
        stops = stops_for(goals, [m for g in goals for m in by_goal.get(g["_id"], [])])
        upcoming = next((s for s in stops if not s.get("completed_on")), None)
        out.append(
            {
                "title": journey["title"],
                "category": CATEGORIES.get(journey.get("category"), ""),
                "status": STATUS.get(journey.get("status", "active"), "Active"),
                "started": journey.get("start_date") or iso(journey["created_at"].date()),
                "completed_on": journey.get("completed_on"),
                "stops_reached": sum(1 for s in stops if s.get("completed_on")),
                "stops_total": len(stops),
                "next_stop": upcoming["title"] if upcoming else None,
                "goals": [
                    {
                        "title": goal["title"],
                        "status": STATUS[goal_status(goal, by_goal.get(goal["_id"], []), today)],
                        "deadline": goal.get("deadline"),
                        "completed_on": goal.get("completed_on"),
                        "milestones": [
                            {"title": m["title"], "due_date": m.get("due_date"), "completed_on": m.get("completed_on")}
                            for m in ordered(by_goal.get(goal["_id"], []))
                        ],
                    }
                    for goal in goals
                ],
            }
        )
    return out


@router.get("/report")
async def report(user: CurrentUser, today: Today, request: Request):
    """The printable "My Becoming" report: progress, not private writing."""
    data = await _gather(request.app.state.db, user, today)
    journeys = _journeys(data, today)
    habits = [_habit_row(h, data["ticks"].get(h["_id"], set()), today) for h in data["habits"] if not h.get("archived")]
    milestones_done = sum(1 for m in data["milestones"] if m.get("completed_on"))
    return {
        "name": user.get("name") or "Member",
        "username": user.get("username"),
        "joined": iso(user["created_at"].date()) if user.get("created_at") else None,
        "today": iso(today),
        "totals": {
            "journeys": len(journeys),
            "journeys_completed": sum(1 for j in data["journeys"] if j.get("status") == "completed"),
            "goals": len(data["goals"]),
            "goals_completed": sum(1 for g in data["goals"] if g.get("completed_on")),
            "milestones": len(data["milestones"]),
            "milestones_reached": milestones_done,
            "habits": len(habits),
            "check_ins": len(data["logs"]),
            "tasks_done": sum(1 for t in data["tasks"] if t.get("done_on")),
            "tasks_open": sum(1 for t in data["tasks"] if not t.get("done_on")),
        },
        "journeys": journeys,
        "habits": habits,
    }


@router.get("/export.xlsx")
async def export_spreadsheet(user: CurrentUser, today: Today, request: Request):
    """The same progress as a spreadsheet, one sheet per kind of thing."""
    data = await _gather(request.app.state.db, user, today)
    journeys = _journeys(data, today)
    titles = {j["_id"]: j["title"] for j in data["journeys"]}
    goal_titles = {g["_id"]: g["title"] for g in data["goals"]}
    habit_titles = {h["_id"]: h["title"] for h in data["habits"]}

    journey_rows = [["Journey", "Category", "Status", "Started", "Completed", "Stops reached", "Stops in total", "Next stop"]]
    goal_rows = [["Journey", "Goal", "Status", "Deadline", "Completed"]]
    milestone_rows = [["Journey", "Goal", "Milestone (stop)", "Due", "Reached on"]]
    for j in journeys:
        journey_rows.append([j["title"], j["category"], j["status"], j["started"], j["completed_on"], j["stops_reached"], j["stops_total"], j["next_stop"]])
        for g in j["goals"]:
            goal_rows.append([j["title"], g["title"], g["status"], g["deadline"], g["completed_on"]])
            for m in g["milestones"]:
                milestone_rows.append([j["title"], g["title"], m["title"], m["due_date"], m["completed_on"]])

    habit_rows = [["Habit", "Category", "How often", "Reminder", "Status", "Current streak", "Longest streak", "Streak counted in", "Check-ins this month", "Check-ins in total", "Started"]]
    for h in data["habits"]:
        r = _habit_row(h, data["ticks"].get(h["_id"], set()), today)
        habit_rows.append([r["title"], r["category"], r["schedule"], r["reminder"], r["status"], r["streak"], r["longest"], r["unit"], r["this_month"], r["all_time"], r["start_date"]])

    check_rows = [["Date", "Habit"]] + [[log["date"], habit_titles.get(log["habit_id"], "Deleted habit")] for log in data["logs"]]

    task_rows = [["Task", "Journey", "Goal", "Due", "Done on"]]
    for t in data["tasks"]:
        task_rows.append([t["title"], titles.get(t.get("journey_id"), ""), goal_titles.get(t.get("goal_id"), ""), t.get("due_date"), t.get("done_on")])

    body = xlsx.workbook(
        [
            ("Journeys", journey_rows),
            ("Goals", goal_rows),
            ("Milestones", milestone_rows),
            ("Habits", habit_rows),
            ("Check-ins", check_rows),
            ("Tasks", task_rows),
        ]
    )
    return Response(
        content=body,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="becoming-progress-{iso(today)}.xlsx"'},
    )
