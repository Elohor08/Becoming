"""Public milestone share links (routers/shares.py) that must go when their
milestones do."""

from app.services import media


async def forget_shares(db, milestone_ids: list) -> None:
    """Milestones going away take their share links (and pictures) with them."""
    async for share in db.milestone_shares.find({"milestone_id": {"$in": milestone_ids}}):
        if share.get("image_public_id"):
            await media.destroy(share["image_public_id"], kind="upload")
    await db.milestone_shares.delete_many({"milestone_id": {"$in": milestone_ids}})
