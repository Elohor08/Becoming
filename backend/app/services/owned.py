"""Loading things that belong to the signed-in member.

Every lookup filters by owner, so someone else's habit, task or journey is
simply "not found": we never reveal that it exists.
"""

from bson import ObjectId
from fastapi import HTTPException, status


def object_id(value: str | None, what: str = "item") -> ObjectId:
    if not value or not ObjectId.is_valid(value):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"We couldn't find that {what}.")
    return ObjectId(value)


async def get_owned(collection, item_id: str, user: dict, what: str) -> dict:
    doc = await collection.find_one({"_id": object_id(item_id, what), "owner_id": user["_id"]})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"We couldn't find that {what}.")
    return doc


async def owned_journey_id(db, journey_id: str | None, user: dict) -> ObjectId | None:
    """Checks an optional journey link on a habit or task belongs to this member."""
    if not journey_id:
        return None
    journey = await get_owned(db.journeys, journey_id, user, "journey")
    return journey["_id"]
