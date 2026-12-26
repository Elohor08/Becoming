"""Activity events (BACKEND.md → activity_events).

Metadata only: what happened, to which object, when. Never private content
like journal text or milestone notes. The goal page shows these as its
activity list; later the timeline, engagement states and admin analytics
read the same events.
"""

from datetime import datetime, timezone


async def record(db, owner_id, kind: str, *, journey_id=None, goal_id=None, milestone_id=None, data: dict | None = None):
    await db.activity_events.insert_one(
        {
            "owner_id": owner_id,
            "type": kind,
            "journey_id": journey_id,
            "goal_id": goal_id,
            "milestone_id": milestone_id,
            "data": data or {},
            "created_at": datetime.now(timezone.utc),
        }
    )
