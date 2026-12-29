"""Who may use the admin tools, and the two-step check (AdminRoles.html).

- Platform roles live on the user: users.admin_role is "super_admin" or
  "analyst". Community admins and moderators run their own circles from the
  circle's Manage pages and never get into /admin.
- The first super admin comes from ADMIN_EMAILS (a setting on the server),
  so nobody can make themselves an admin from the app.
- Every admin request needs a signed-in, verified member with the role AND a
  fresh "admin pass": a short-lived token given after entering a 6-digit
  code sent by email. Revoking a role, or signing out everywhere, ends it at
  once because both are checked on every request.
"""

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

import jwt
from fastapi import Depends, Header, HTTPException, Request, status
from jwt.exceptions import InvalidTokenError

from app.config import settings
from app.deps import CurrentUser
from app.services import audit

ROLES = ("super_admin", "analyst")

# What each platform role may open. Analysts only read numbers.
PERMISSIONS = {
    "super_admin": {"overview", "members", "audit", "analytics", "export", "communities", "roles", "reports", "engagement"},
    "analyst": {"overview", "analytics"},
}

PASS_HOURS = 12
CODE_MINUTES = 10
CODE_TRIES = 5
CODE_RESEND_SECONDS = 60

NOT_ADMIN = "You don't have access to the admin tools."
CODE_NEEDED = "Enter the code we emailed you to open the admin tools."


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def ensure_first_admin(db, user: dict) -> dict:
    """Makes the people named in ADMIN_EMAILS super admins the first time
    they open the admin tools. Recorded in the audit log."""
    email = (user.get("email") or "").lower()
    if user.get("admin_role") or not email or email not in settings.ADMIN_EMAILS or not user.get("email_verified"):
        return user
    await db.users.update_one({"_id": user["_id"]}, {"$set": {"admin_role": "super_admin", "admin_since": _now()}})
    user = {**user, "admin_role": "super_admin"}
    await audit.record(db, None, "system", "Granted super admin", target_type="member", target_id=user["_id"], target_label=user.get("name"), reason="Named in the server's ADMIN_EMAILS setting")
    return user


def _hash(code: str, user_id) -> str:
    return hmac.new(settings.JWT_SECRET_KEY.encode(), f"{user_id}:{code}".encode(), hashlib.sha256).hexdigest()


async def new_code(db, user: dict) -> str | None:
    """A fresh 6-digit code, or None if one was sent less than a minute ago."""
    last = await db.admin_codes.find_one({"user_id": user["_id"]})
    if last and _now() - _aware(last["created_at"]) < timedelta(seconds=CODE_RESEND_SECONDS):
        return None
    code = f"{secrets.randbelow(1_000_000):06d}"
    await db.admin_codes.delete_many({"user_id": user["_id"]})
    await db.admin_codes.insert_one(
        {"user_id": user["_id"], "hash": _hash(code, user["_id"]), "tries": 0, "created_at": _now(), "expires_at": _now() + timedelta(minutes=CODE_MINUTES)}
    )
    return code


async def check_code(db, user: dict, code: str) -> bool:
    doc = await db.admin_codes.find_one({"user_id": user["_id"]})
    if not doc or _aware(doc["expires_at"]) < _now() or doc["tries"] >= CODE_TRIES:
        return False
    if not hmac.compare_digest(doc["hash"], _hash(code.strip(), user["_id"])):
        await db.admin_codes.update_one({"_id": doc["_id"]}, {"$inc": {"tries": 1}})
        return False
    await db.admin_codes.delete_many({"user_id": user["_id"]})
    return True


def make_pass(user: dict) -> tuple[str, datetime]:
    expires = _now() + timedelta(hours=PASS_HOURS)
    payload = {"sub": str(user["_id"]), "purpose": "admin", "v": user.get("token_version", 0), "exp": expires}
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM), expires


def _pass_ok(user: dict, token: str | None) -> bool:
    if not token:
        return False
    try:
        data = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except InvalidTokenError:
        return False
    return data.get("purpose") == "admin" and data.get("sub") == str(user["_id"]) and data.get("v", 0) == user.get("token_version", 0)


def require(permission: str):
    """FastAPI dependency: an admin with this permission and a valid pass."""

    async def check(request: Request, user: CurrentUser, x_admin_pass: Annotated[str | None, Header()] = None) -> dict:
        user = await ensure_first_admin(request.app.state.db, user)
        role = user.get("admin_role")
        if role not in ROLES or permission not in PERMISSIONS[role]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=NOT_ADMIN)
        if not _pass_ok(user, x_admin_pass):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=CODE_NEEDED)
        return user

    return check


def can(user: dict, permission: str) -> bool:
    return permission in PERMISSIONS.get(user.get("admin_role"), set())


Overview = Annotated[dict, Depends(require("overview"))]
Members = Annotated[dict, Depends(require("members"))]
Audit = Annotated[dict, Depends(require("audit"))]
Communities = Annotated[dict, Depends(require("communities"))]
Roles = Annotated[dict, Depends(require("roles"))]
Reports = Annotated[dict, Depends(require("reports"))]
Engagement = Annotated[dict, Depends(require("engagement"))]
Analytics = Annotated[dict, Depends(require("analytics"))]
