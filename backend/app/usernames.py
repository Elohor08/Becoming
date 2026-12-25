"""Username rules, availability checks and suggestions.

Usernames are unique regardless of case. We keep the spelling the person typed
in `username` and a lowercase copy in `username_lower`, which carries the
unique index (see database.py).
"""

import re
import secrets

USERNAME_MIN = 3
USERNAME_MAX = 30
USERNAME_PATTERN = re.compile(r"^[A-Za-z0-9._]+$")

# Names that would be confusing as profile addresses or could be used to
# impersonate the service.
RESERVED_USERNAMES = {
    "admin",
    "administrator",
    "becoming",
    "help",
    "moderator",
    "root",
    "staff",
    "support",
    "system",
}


def normalise(username: str) -> str:
    return username.strip().lower()


def username_problem(username: str) -> str | None:
    """Return a plain-language reason the username can't be used, or None."""
    value = username.strip()
    if len(value) < USERNAME_MIN:
        return f"Usernames need at least {USERNAME_MIN} characters."
    if len(value) > USERNAME_MAX:
        return f"Usernames can be up to {USERNAME_MAX} characters."
    if not USERNAME_PATTERN.fullmatch(value):
        return "Use only letters, numbers, dots and underscores."
    if value.lower() in RESERVED_USERNAMES:
        return "That username is reserved. Try another one."
    return None


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _candidates(username: str, name: str | None) -> list[str]:
    base = re.sub(r"[^a-z0-9._]", "", normalise(username))[: USERNAME_MAX - 7]
    if len(base) < USERNAME_MIN:
        base = (_slug(name or "") or "member")[: USERNAME_MAX - 7]

    name_parts = [_slug(part) for part in (name or "").split() if _slug(part)]
    last = name_parts[-1] if len(name_parts) > 1 else ""

    options = []
    if last:
        options += [f"{base}_{last[0]}", f"{base}.{last}"]
    options += [f"{base}.builds", f"{base}_grows", f"{base}.daily"]
    options += [f"{base}{secrets.randbelow(900) + 100}" for _ in range(3)]

    seen = set()
    result = []
    for option in options:
        lowered = option.lower()
        if lowered in seen or username_problem(option):
            continue
        seen.add(lowered)
        result.append(option)
    return result


async def is_taken(db, username: str) -> bool:
    return await db.users.find_one(
        {"username_lower": normalise(username)},
        projection={"_id": 1},
    ) is not None


async def suggest(db, username: str, name: str | None = None, count: int = 2) -> list[str]:
    """Return up to `count` available usernames close to the one asked for."""
    candidates = _candidates(username, name)
    if not candidates:
        return []

    cursor = db.users.find(
        {"username_lower": {"$in": [c.lower() for c in candidates]}},
        projection={"username_lower": 1},
    )
    taken = {doc["username_lower"] async for doc in cursor}
    return [c for c in candidates if c.lower() not in taken][:count]
