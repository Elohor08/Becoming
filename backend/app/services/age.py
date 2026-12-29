"""Ages (Step 43). Members give a date of birth when they sign up; it's
private and only used to keep younger members safer:

- under 13 can't join;
- under 18: only people they follow can message them or invite them to be
  partners, and they're left out of people discovery except for people they
  follow.

Members who joined before Step 43 have no date of birth and are treated as
adults until they add one in Settings.
"""

from datetime import date, datetime, timezone

MIN_AGE = 13
ADULT_AGE = 18
OLDEST = 120


def age_on(birth: str | None, today: date | None = None) -> int | None:
    if not birth:
        return None
    try:
        born = date.fromisoformat(birth)
    except ValueError:
        return None
    today = today or datetime.now(timezone.utc).date()
    return today.year - born.year - ((today.month, today.day) < (born.month, born.day))


def is_minor(user: dict | None, today: date | None = None) -> bool:
    age = age_on((user or {}).get("birth_date"), today)
    return age is not None and age < ADULT_AGE


def birth_problem(value: str, today: date | None = None) -> str | None:
    """Why a date of birth can't be used, in words for the member, or None."""
    try:
        born = date.fromisoformat(value)
    except ValueError:
        return "Use a date like 2001-05-31."
    today = today or datetime.now(timezone.utc).date()
    if born > today:
        return "Your date of birth can't be in the future."
    age = age_on(value, today)
    if age >= OLDEST:
        return "Check the year of your date of birth."
    if age < MIN_AGE:
        return f"You need to be {MIN_AGE} or older to join Becoming. We'd love to see you when you are."
    return None


async def young_unless_followed(db, user_ids, viewer_id) -> set:
    """Of user_ids, the under-18s who don't follow the viewer: people the
    viewer shouldn't be shown in discovery or be able to approach."""
    ids = list(dict.fromkeys(user_ids))
    if not ids:
        return set()
    young = {u["_id"] async for u in db.users.find({"_id": {"$in": ids}, "birth_date": {"$ne": None}}) if is_minor(u)}
    if not young or viewer_id is None:
        return young
    follow_viewer = {f["follower_id"] async for f in db.follows.find({"follower_id": {"$in": list(young)}, "followee_id": viewer_id})}
    return young - follow_viewer
