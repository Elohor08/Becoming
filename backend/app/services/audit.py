"""The admin audit log (AdminAudit.html, ADMIN-ROLES-BRIEF §7).

Append-only: nothing in the app edits or deletes an entry. Names are copied
in at the time, so the log still reads correctly after someone renames or
deletes their account. Never holds private content: only what was done, by
whom, to whom or what, when and why.
"""

from datetime import datetime, timezone

ROLE_LABELS = {
    "super_admin": "Super admin",
    "analyst": "Analyst",
    "community_admin": "Community admin",
    "moderator": "Moderator",
    "system": "Becoming",
}

# Circle roles map onto the community roles in the brief.
CIRCLE_ROLES = {"owner": "community_admin", "admin": "community_admin", "moderator": "moderator"}


async def record(
    db,
    actor: dict | None,
    actor_role: str,
    action: str,
    *,
    target_type: str | None = None,
    target_id=None,
    target_label: str | None = None,
    community_id=None,
    community_name: str | None = None,
    reason: str | None = None,
) -> None:
    await db.audit_log.insert_one(
        {
            "at": datetime.now(timezone.utc),
            "actor_id": actor["_id"] if actor else None,
            "actor_name": (actor or {}).get("name") or "Becoming",
            "actor_role": actor_role,
            "action": action,
            "target_type": target_type,
            "target_id": target_id,
            "target_label": target_label,
            "community_id": community_id,
            "community_name": community_name,
            "reason": (reason or "").strip()[:300] or None,
        }
    )


# What circle moderation actions read as in the audit log. Others (dismissing
# a report, for example) stay in the circle's own activity log only.
CIRCLE_ACTIONS = {
    "role": "Changed a member's role",
    "warn": "Warned member",
    "mute": "Muted member (community)",
    "remove": "Removed member (community)",
    "ban": "Suspended member (community)",
    "unban": "Restored member (community)",
    "remove_content": "Removed content",
    "settings": "Changed community settings",
    "escalate": "Escalated report",
}


async def from_circle(db, circle: dict, actor_id, action: str, target_user_id=None, reason: str | None = None, role: str | None = None) -> None:
    """Copies a circle moderation action into the platform audit log."""
    label = CIRCLE_ACTIONS.get(action)
    if not label:
        return
    from app.routers.reports import REASONS  # Avoids an import loop.

    reason = REASONS.get(reason, reason) if reason else None
    actor = await db.users.find_one({"_id": actor_id}, {"name": 1, "admin_role": 1}) if actor_id else None
    member = await db.circle_members.find_one({"circle_id": circle["_id"], "user_id": actor_id}, {"role": 1}) if actor_id else None
    actor_role = (actor or {}).get("admin_role") or CIRCLE_ROLES.get((member or {}).get("role"), "moderator")
    target = await db.users.find_one({"_id": target_user_id}, {"name": 1, "username": 1}) if target_user_id else None
    target_label = None
    if action == "role" and target:
        target_label = f"{target.get('name')} → {role}"
    elif target:
        target_label = f"{target.get('name')} in {circle.get('name')}"
    else:
        target_label = circle.get("name")
    await record(
        db,
        actor,
        actor_role,
        label,
        target_type="member" if target else "community",
        target_id=target_user_id or circle["_id"],
        target_label=target_label,
        community_id=circle["_id"],
        community_name=circle.get("name"),
        reason=reason,
    )
