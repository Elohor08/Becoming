"""What Becoming AI may see about a member, built fresh for each request.

Only the areas the member allowed in AI settings are read, and only what's
needed: titles, counts and dates. Never email, username, private messages,
journal entries or private vision boards (those are shared one at a time,
later, and only when the member asks).

Each item gets a short reference ("J1", "H2") the model may cite, and a label
shown to the member under the answer ("Based on ...").
"""

import asyncio
from datetime import date, timedelta

from app.categories import CATEGORIES
from app.routers.habits import done_dates, flexible, scheduled_on
from app.services.days import iso
from app.services.progress import goal_status, progress_by_journey

PERMISSIONS = ("journeys", "habits", "timeline", "community", "journal", "vision", "memory")
DEFAULT_PERMISSIONS = {key: False for key in PERMISSIONS}

MAX_JOURNEYS = 6
MAX_GOALS = 4
MAX_HABITS = 10
MAX_TASKS = 8


def _category(key: str | None) -> str:
    return CATEGORIES.get(key or "", key or "")


async def _all(cursor) -> list:
    return [doc async for doc in cursor]


class Context:
    def __init__(self):
        self.lines: list[str] = []
        self.items: dict[str, dict] = {}  # ref → {"label", "kind", "id"}
        self.journeys: list[dict] = []  # [{"id", "title"}] for the action preview
        self.counts = {"memories": 0, "journeys": 0, "habits": 0, "tasks": 0, "timeline": 0, "circles": 0}

    def add(self, ref: str, kind: str, label: str, line: str, object_id=None):
        self.items[ref] = {"label": label, "kind": kind, "id": str(object_id) if object_id else None}
        self.lines.append(f"[{ref}] {line}")

    def text(self) -> str:
        return "\n".join(self.lines) if self.lines else "(Nothing shared yet.)"

    def using(self) -> str:
        """"3 journeys, habits and timeline" for the chat header."""
        bits = []
        if self.counts["journeys"]:
            n = self.counts["journeys"]
            bits.append(f"{n} journey" + ("" if n == 1 else "s"))
        if self.counts["habits"] or self.counts["tasks"]:
            bits.append("habits")
        if self.counts["timeline"]:
            bits.append("timeline")
        if self.counts["circles"]:
            bits.append("circles")
        if self.counts["memories"]:
            bits.append("your memory")
        if not bits:
            return ""
        return bits[0] if len(bits) == 1 else ", ".join(bits[:-1]) + " and " + bits[-1]


async def build(db, user: dict, permissions: dict, today: date) -> Context:
    """Each allowed area is read at the same time, then joined in a fixed order."""
    owner = user["_id"]
    allowed = {**DEFAULT_PERMISSIONS, **(permissions or {})}

    async def _journeys(ctx: Context):
        journeys = [
            j async for j in db.journeys.find({"owner_id": owner, "status": {"$ne": "archived"}}).sort("created_at", -1).limit(MAX_JOURNEYS)
        ]
        ids = [j["_id"] for j in journeys]
        progress, goals, milestones = await asyncio.gather(
            progress_by_journey(db, owner, ids),
            _all(db.goals.find({"owner_id": owner, "journey_id": {"$in": ids}})),
            _all(db.milestones.find({"owner_id": owner, "journey_id": {"$in": ids}})),
        )
        for index, journey in enumerate(journeys, start=1):
            summary = progress.get(journey["_id"]) or {}
            reached, total = summary.get("stops_reached", 0), summary.get("stops_total", 0)
            status = journey.get("status", "active").replace("_", " ")
            line = f'Journey "{journey["title"]}" ({_category(journey.get("category"))}), {status}'
            if total:
                line += f"; {reached} of {total} stops reached"
            if summary.get("next_stop"):
                nxt = summary["next_stop"]
                line += f'; next stop "{nxt["title"]}"' + (f' due {nxt["due_date"]}' if nxt.get("due_date") else "")
            target = journey.get("target_month") or (journey.get("target_date") or "")[:7]
            if target:
                line += f"; aiming for {target}"
            label = journey["title"] + (f" · {reached}/{total}" if total else "")
            ref = f"J{index}"
            ctx.add(ref, "journey", label, line, journey["_id"])
            ctx.journeys.append({"id": str(journey["_id"]), "title": journey["title"]})
            mine = [g for g in goals if g["journey_id"] == journey["_id"]]
            for g_index, goal in enumerate(mine[:MAX_GOALS], start=1):
                stops = [m for m in milestones if m.get("goal_id") == goal["_id"]]
                state = goal_status(goal, stops, today).replace("_", " ")
                g_line = f'  Goal in {ref}: "{goal["title"]}", {state}'
                if goal.get("deadline"):
                    g_line += f", deadline {goal['deadline']}"
                done = sum(1 for m in stops if m.get("completed_on"))
                if stops:
                    g_line += f", {done} of {len(stops)} milestones done"
                ctx.add(f"{ref}G{g_index}", "goal", goal["title"], g_line, goal["_id"])
        ctx.counts["journeys"] = len(journeys)

    async def _habits(ctx: Context):
        habits = [h async for h in db.habits.find({"owner_id": owner, "archived": False}).sort("created_at", 1).limit(MAX_HABITS)]
        start = today - timedelta(days=13)
        ticks, tasks = await asyncio.gather(
            done_dates(db, [h["_id"] for h in habits], start, today),
            _all(db.tasks.find({"owner_id": owner, "done_on": None}).sort([("due_date", 1), ("created_at", 1)]).limit(MAX_TASKS)),
        )
        for index, habit in enumerate(habits, start=1):
            due = [start + timedelta(days=n) for n in range(14) if scheduled_on(habit, start + timedelta(days=n))]
            done = len(ticks.get(habit["_id"], set()))
            frequency = habit.get("frequency", "daily")
            how = {
                "daily": "daily",
                "days": "on chosen days",
                "weekly": f"{habit.get('times_per_week') or 1} times a week",
                "interval": f"every {habit.get('every_days') or 2} days",
                "monthly": f"monthly on day {habit.get('month_day')}" if habit.get("monthly_mode") == "date" else f"{habit.get('times_per_month') or 1} times a month",
            }.get(frequency, frequency)
            line = f'Habit "{habit["title"]}", {how}'
            if habit.get("paused"):
                line += ", paused"
            elif flexible(habit):
                line += f"; done {done} times in the last 14 days"
            else:
                line += f"; done {min(done, len(due))} of {len(due)} scheduled days in the last 14 days"
            ctx.add(f"H{index}", "habit", f"Habit · {habit['title']}", line, habit["_id"])
        for index, task in enumerate(tasks, start=1):
            line = f'Open task "{task["title"]}"' + (f", due {task['due_date']}" if task.get("due_date") else "")
            ctx.add(f"T{index}", "task", f"Task · {task['title']}", line, task["_id"])
        ctx.counts["habits"] = len(habits)
        ctx.counts["tasks"] = len(tasks)

    async def _timeline(ctx: Context):
        since = iso(today - timedelta(days=30))
        recent = []
        async for m in db.milestones.find({"owner_id": owner, "completed_on": {"$gte": since}}):
            recent.append((m["completed_on"], f'Reached milestone "{m["title"]}" on {m["completed_on"]}'))
        async for g in db.goals.find({"owner_id": owner, "completed_on": {"$gte": since}}):
            recent.append((g["completed_on"], f'Completed goal "{g["title"]}" on {g["completed_on"]}'))
        recent.sort(reverse=True)
        for index, (_, line) in enumerate(recent[:8], start=1):
            ctx.add(f"L{index}", "timeline", "Timeline · last 30 days", line)
        if not recent:
            ctx.lines.append("Timeline: nothing completed in the last 30 days yet.")
        ctx.counts["timeline"] = 1

    async def _memories(ctx: Context):
        from app.routers.ai_memory import usable_memories

        source = {"you": "they told you", "activity": "from their activity", "ai": "an observation they confirmed"}
        memories = (await usable_memories(db, owner))[:40]
        for index, memory in enumerate(memories, start=1):
            short = memory["text"] if len(memory["text"]) <= 40 else memory["text"][:38] + "…"
            ctx.add(f"M{index}", "memory", f"Memory · {short}", f'Memory ({memory["section"]}, {source[memory["source"]]}): {memory["text"]}', memory["_id"])
        ctx.counts["memories"] = len(memories)

    async def _community(ctx: Context):
        circle_ids = [m["circle_id"] async for m in db.circle_members.find({"user_id": owner, "status": {"$in": ["active", "muted"]}})]
        circles = [c async for c in db.circles.find({"_id": {"$in": circle_ids}}).limit(8)]
        for index, circle in enumerate(circles, start=1):
            ctx.add(f"C{index}", "circle", f"Circle · {circle['name']}", f'Member of Growth Circle "{circle["name"]}"', circle["_id"])
        ctx.counts["circles"] = len(circles)

    areas = ["memories"] + [name for name in ("journeys", "habits", "timeline", "community") if allowed[name]]
    parts = [Context() for _ in areas]
    readers = {"memories": _memories, "journeys": _journeys, "habits": _habits, "timeline": _timeline, "community": _community}
    await asyncio.gather(*(readers[name](part) for name, part in zip(areas, parts)))
    ctx = Context()
    for part in parts:
        ctx.lines += part.lines
        ctx.items.update(part.items)
        ctx.journeys += part.journeys
        for key, value in part.counts.items():
            ctx.counts[key] += value
    return ctx
