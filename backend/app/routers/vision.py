"""Vision boards (PRD 9): boards, the things on them, photo uploads and the
monthly review.

A board keeps its items inside the board document; the editor saves the
whole board at once. Positions are in board units: every board is 720 wide
and 440 tall, and the app scales it to fit the screen.

Privacy: boards start private (PRD 9.6). A private board, and every photo on
it, is only ever returned to its owner. Photos are stored locked in
Cloudinary and come back through this API after the same check.
"""

from datetime import date, datetime, timedelta, timezone
from typing import Literal

from bson import ObjectId
from fastapi import APIRouter, HTTPException, Query, Request, Response, status
from pydantic import BaseModel, Field, field_validator, model_validator

from app.categories import CATEGORIES
from app.vision_library import LIBRARY
from app.deps import CurrentUser
from app.services import media
from app.services.days import Today, iso
from app.services.owned import get_owned, object_id
from app.services.progress import progress_by_journey

router = APIRouter(prefix="/api/vision", tags=["Vision boards"])

BOARD_W, BOARD_H = 720, 440
MAX_ITEMS = 60
REVIEW_EVERY_DAYS = 30
KINDS = Literal["aspiration", "text", "affirmation", "quote", "image"]
COLOURS = Literal["navy", "sand", "rust", "sky", "forest", "blush", "white"]
SCENES = Literal["sunrise", "day", "dusk", "night"]


def _tidy(value: str | None) -> str | None:
    value = " ".join((value or "").split())
    return value or None


class Item(BaseModel):
    id: str = Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9_-]+$")
    kind: KINDS
    text: str | None = Field(default=None, max_length=200)
    detail: str | None = Field(default=None, max_length=200)
    colour: COLOURS | None = None
    size: Literal["sm", "md", "lg", "xl"] | None = None
    image_id: str | None = None
    scene: SCENES | None = None
    # A picture from the Becoming library (Step 66), e.g. "sunrise-run".
    library: str | None = Field(default=None, max_length=40)
    category: str | None = None
    journey_id: str | None = None
    achieved_on: str | None = None
    x: float = Field(ge=-BOARD_W, le=BOARD_W)
    y: float = Field(ge=-BOARD_H, le=BOARD_H)
    w: float = Field(ge=24, le=BOARD_W)
    h: float = Field(ge=16, le=BOARD_H)
    z: int = Field(default=0, ge=0, le=1000)

    @field_validator("text", "detail")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return _tidy(value)

    @field_validator("category")
    @classmethod
    def known_category(cls, value: str | None) -> str | None:
        if value and value not in CATEGORIES:
            raise ValueError("Choose one of the categories.")
        return value or None

    @field_validator("library")
    @classmethod
    def known_picture(cls, value: str | None) -> str | None:
        if value and value not in LIBRARY:
            raise ValueError("Choose a picture from the library.")
        return value or None

    @field_validator("achieved_on")
    @classmethod
    def valid_date(cls, value: str | None) -> str | None:
        if value:
            date.fromisoformat(value)
        return value or None

    @model_validator(mode="after")
    def has_content(self):
        if self.kind == "image":
            if not (self.image_id or self.scene or self.library):
                raise ValueError("A picture needs an image.")
        elif not self.text:
            raise ValueError("Write something for this item.")
        if self.kind != "aspiration":
            self.journey_id = None
            self.achieved_on = None
        return self


class BoardInput(BaseModel):
    title: str = Field(min_length=2, max_length=80)
    description: str | None = Field(default=None, max_length=280)
    category: str | None = None
    layout: Literal["freeform", "grid", "collage"] = "freeform"
    background: Literal["paper", "white", "mist", "ink"] = "paper"
    visibility: Literal["private", "public"] = "private"

    @field_validator("title", "description")
    @classmethod
    def tidy(cls, value: str | None) -> str | None:
        return _tidy(value)

    @field_validator("category")
    @classmethod
    def known_category(cls, value: str | None) -> str | None:
        if value and value not in CATEGORIES:
            raise ValueError("Choose one of the categories.")
        return value or None


class BoardSave(BoardInput):
    items: list[Item] = Field(default_factory=list, max_length=MAX_ITEMS)

    @model_validator(mode="after")
    def unique_ids(self):
        ids = [item.id for item in self.items]
        if len(ids) != len(set(ids)):
            raise ValueError("Two items have the same id.")
        return self


class LinkInput(BaseModel):
    journey_id: str | None = None


class AchievedInput(BaseModel):
    achieved: bool


def _item_out(item: dict) -> dict:
    return {
        **{key: item.get(key) for key in ("id", "kind", "text", "detail", "colour", "size", "scene", "library", "category", "achieved_on", "x", "y", "w", "h", "z")},
        "image_id": str(item["image_id"]) if item.get("image_id") else None,
        "journey_id": str(item["journey_id"]) if item.get("journey_id") else None,
    }


def board_out(board: dict, journeys: dict | None = None) -> dict:
    items = [_item_out(i) for i in board.get("items", [])]
    known = journeys if journeys is not None else {}
    aspirations = [i for i in items if i["kind"] == "aspiration"]
    return {
        "id": str(board["_id"]),
        "title": board["title"],
        "description": board.get("description"),
        "category": board.get("category"),
        "layout": board.get("layout", "freeform"),
        "background": board.get("background", "paper"),
        "visibility": board.get("visibility", "private"),
        "items": items,
        "aspirations": len(aspirations),
        "linked": sum(1 for i in aspirations if i["journey_id"] and (journeys is None or i["journey_id"] in known)),
        "achieved": sum(1 for i in aspirations if i["achieved_on"]),
        "last_reviewed_on": board.get("last_reviewed_on"),
        "created_at": board["created_at"],
        "updated_at": board.get("updated_at", board["created_at"]),
    }


async def _journeys_for(db, boards: list[dict], owner_id, *, public_only: bool) -> dict:
    """{journey_id: summary} for the journeys these boards link to."""
    ids = {i["journey_id"] for b in boards for i in b.get("items", []) if i.get("journey_id")}
    if not ids:
        return {}
    query = {"_id": {"$in": list(ids)}, "owner_id": owner_id}
    if public_only:
        query["visibility"] = "public"
    journeys = [j async for j in db.journeys.find(query)]
    progress = await progress_by_journey(db, owner_id, [j["_id"] for j in journeys])
    return {
        str(j["_id"]): {
            "id": str(j["_id"]),
            "title": j["title"],
            "status": j.get("status", "active"),
            "category": j.get("category"),
            "stops_reached": progress.get(j["_id"], {}).get("stops_reached", 0),
            "stops_total": progress.get(j["_id"], {}).get("stops_total", 0),
        }
        for j in journeys
    }


async def _clean_items(db, user: dict, items: list[Item]) -> list[dict]:
    """Checks every picture and journey on the board belongs to this member."""
    image_ids = {item.image_id for item in items if item.image_id}
    journey_ids = {item.journey_id for item in items if item.journey_id}
    images = {
        str(d["_id"])
        async for d in db.vision_images.find({"_id": {"$in": [object_id(i, "picture") for i in image_ids]}, "owner_id": user["_id"]})
    } if image_ids else set()
    journeys = {
        str(d["_id"])
        async for d in db.journeys.find({"_id": {"$in": [object_id(i, "journey") for i in journey_ids]}, "owner_id": user["_id"]})
    } if journey_ids else set()
    if image_ids - images:
        raise HTTPException(status_code=404, detail="We couldn't find that picture.")
    if journey_ids - journeys:
        raise HTTPException(status_code=404, detail="We couldn't find that journey.")
    cleaned = []
    for item in items:
        doc = item.model_dump()
        doc["image_id"] = ObjectId(item.image_id) if item.image_id else None
        doc["journey_id"] = ObjectId(item.journey_id) if item.journey_id else None
        cleaned.append(doc)
    return cleaned


async def _viewable(db, board_id: str, user: dict) -> dict:
    """The owner can see any of their boards; anyone else only public ones."""
    board = await db.vision_boards.find_one({"_id": object_id(board_id, "vision board")})
    if not board or (board["owner_id"] != user["_id"] and board.get("visibility") != "public"):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="We couldn't find that vision board.")
    return board


def _review_due(boards: list[dict], today: date) -> dict | None:
    cutoff = iso(today - timedelta(days=REVIEW_EVERY_DAYS))
    due = []
    for board in boards:
        if not any(i["kind"] == "aspiration" and not i.get("achieved_on") for i in board.get("items", [])):
            continue
        last = board.get("last_reviewed_on") or board["created_at"].date().isoformat()
        if last <= cutoff:
            due.append((last, board))
    if not due:
        return None
    board = min(due, key=lambda pair: pair[0])[1]
    return {"id": str(board["_id"]), "title": board["title"]}


# ---- Boards ----------------------------------------------------------------


@router.get("/boards")
async def list_boards(user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    boards = [b async for b in db.vision_boards.find({"owner_id": user["_id"]}).sort("updated_at", -1)]
    journeys = await _journeys_for(db, boards, user["_id"], public_only=False)
    return {"boards": [board_out(b, journeys) for b in boards], "review_due": _review_due(boards, today)}


@router.post("/boards", status_code=status.HTTP_201_CREATED)
async def create_board(data: BoardInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    now = datetime.now(timezone.utc)
    board = {"owner_id": user["_id"], **data.model_dump(), "items": [], "last_reviewed_on": None, "created_at": now, "updated_at": now}
    board["_id"] = (await db.vision_boards.insert_one(board)).inserted_id
    return board_out(board, {})


@router.get("/boards/{board_id}")
async def board_details(board_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    board = await _viewable(db, board_id, user)
    is_owner = board["owner_id"] == user["_id"]
    journeys = await _journeys_for(db, [board], board["owner_id"], public_only=not is_owner)
    result = board_out(board, journeys)
    if not is_owner:
        # Visitors don't see links to journeys the owner keeps private.
        for item in result["items"]:
            if item["journey_id"] not in journeys:
                item["journey_id"] = None
    owner = user if is_owner else await db.users.find_one({"_id": board["owner_id"]}) or {}
    return {**result, "journeys": journeys, "is_owner": is_owner, "owner": {"name": owner.get("name"), "username": owner.get("username")}}


@router.put("/boards/{board_id}")
async def save_board(board_id: str, data: BoardSave, user: CurrentUser, request: Request):
    db = request.app.state.db
    board = await get_owned(db.vision_boards, board_id, user, "vision board")
    items = await _clean_items(db, user, data.items)
    changes = {**data.model_dump(exclude={"items"}), "items": items, "updated_at": datetime.now(timezone.utc)}
    await db.vision_boards.update_one({"_id": board["_id"]}, {"$set": changes})
    board.update(changes)
    journeys = await _journeys_for(db, [board], user["_id"], public_only=False)
    return {**board_out(board, journeys), "journeys": journeys}


@router.post("/boards/{board_id}/duplicate", status_code=status.HTTP_201_CREATED)
async def duplicate_board(board_id: str, user: CurrentUser, request: Request):
    db = request.app.state.db
    board = await get_owned(db.vision_boards, board_id, user, "vision board")
    now = datetime.now(timezone.utc)
    copy = {key: value for key, value in board.items() if key != "_id"}
    title = f"Copy of {board['title']}"
    copy.update({"title": title[:80], "visibility": "private", "last_reviewed_on": None, "created_at": now, "updated_at": now})
    copy["_id"] = (await db.vision_boards.insert_one(copy)).inserted_id
    return board_out(copy, None)


@router.delete("/boards/{board_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_board(board_id: str, user: CurrentUser, request: Request):
    """Deletes the board. Uploaded photos stay in "Your uploads"."""
    db = request.app.state.db
    board = await get_owned(db.vision_boards, board_id, user, "vision board")
    await db.vision_boards.delete_many({"_id": board["_id"]})
    return Response(status_code=status.HTTP_204_NO_CONTENT)


async def _update_item(db, user: dict, board_id: str, item_id: str, changes: dict) -> dict:
    board = await get_owned(db.vision_boards, board_id, user, "vision board")
    items = board.get("items", [])
    target = next((i for i in items if i["id"] == item_id), None)
    if not target or target["kind"] != "aspiration":
        raise HTTPException(status_code=404, detail="We couldn't find that aspiration.")
    target.update(changes)
    now = datetime.now(timezone.utc)
    await db.vision_boards.update_one({"_id": board["_id"]}, {"$set": {"items": items, "updated_at": now}})
    board["updated_at"] = now
    journeys = await _journeys_for(db, [board], user["_id"], public_only=False)
    return {**board_out(board, journeys), "journeys": journeys}


@router.post("/boards/{board_id}/items/{item_id}/link")
async def link_journey(board_id: str, item_id: str, data: LinkInput, user: CurrentUser, request: Request):
    db = request.app.state.db
    journey_id = None
    if data.journey_id:
        journey_id = (await get_owned(db.journeys, data.journey_id, user, "journey"))["_id"]
    return await _update_item(db, user, board_id, item_id, {"journey_id": journey_id})


@router.post("/boards/{board_id}/items/{item_id}/achieved")
async def mark_achieved(board_id: str, item_id: str, data: AchievedInput, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    return await _update_item(db, user, board_id, item_id, {"achieved_on": iso(today) if data.achieved else None})


@router.post("/boards/{board_id}/review")
async def finish_review(board_id: str, user: CurrentUser, today: Today, request: Request):
    db = request.app.state.db
    board = await get_owned(db.vision_boards, board_id, user, "vision board")
    await db.vision_boards.update_one({"_id": board["_id"]}, {"$set": {"last_reviewed_on": iso(today)}})
    board["last_reviewed_on"] = iso(today)
    return board_out(board, None)


# ---- Photos ----------------------------------------------------------------


def image_out(doc: dict, used: set) -> dict:
    return {
        "id": str(doc["_id"]),
        "width": doc.get("width"),
        "height": doc.get("height"),
        "used": doc["_id"] in used,
        "created_at": doc["created_at"],
    }


async def _used_images(db, owner_id) -> set:
    used = set()
    async for board in db.vision_boards.find({"owner_id": owner_id}):
        used.update(i["image_id"] for i in board.get("items", []) if i.get("image_id"))
    return used


@router.get("/images")
async def list_images(user: CurrentUser, request: Request):
    db = request.app.state.db
    used = await _used_images(db, user["_id"])
    return [image_out(d, used) async for d in db.vision_images.find({"owner_id": user["_id"]}).sort("created_at", -1)]


@router.post("/images", status_code=status.HTTP_201_CREATED)
async def upload_image(user: CurrentUser, request: Request):
    """The picture itself is the request body (not a form)."""
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > media.MAX_BYTES:
        raise HTTPException(status_code=413, detail="That picture is over 10 MB. Try a smaller one.")
    data = await request.body()
    if not data:
        raise HTTPException(status_code=422, detail="Choose a picture to upload.")
    if len(data) > media.MAX_BYTES:
        raise HTTPException(status_code=413, detail="That picture is over 10 MB. Try a smaller one.")
    db = request.app.state.db
    result = await media.upload(data, f"vision/{user['_id']}")
    doc = {
        "owner_id": user["_id"],
        "public_id": result["public_id"],
        "format": result.get("format"),
        "width": result.get("width"),
        "height": result.get("height"),
        "bytes": result.get("bytes"),
        "created_at": datetime.now(timezone.utc),
    }
    doc["_id"] = (await db.vision_images.insert_one(doc)).inserted_id
    return image_out(doc, set())


@router.get("/images/{image_id}/file")
async def image_file(
    image_id: str,
    user: CurrentUser,
    request: Request,
    size: Literal["thumb", "full"] = "full",
    board: str | None = Query(default=None, description="For a picture on someone else's public board"),
):
    db = request.app.state.db
    image = await db.vision_images.find_one({"_id": object_id(image_id, "picture")})
    if not image:
        raise HTTPException(status_code=404, detail="We couldn't find that picture.")
    if image["owner_id"] != user["_id"]:
        # Someone else's photo: only when it's on one of their public boards.
        allowed = False
        if board and ObjectId.is_valid(board):
            found = await db.vision_boards.find_one({"_id": ObjectId(board), "owner_id": image["owner_id"], "visibility": "public"})
            allowed = bool(found) and any(i.get("image_id") == image["_id"] for i in found.get("items", []))
        if not allowed:
            raise HTTPException(status_code=404, detail="We couldn't find that picture.")
    content, content_type = await media.fetch(image["public_id"], size)
    return Response(content=content, media_type=content_type, headers={"Cache-Control": "private, max-age=3600"})


@router.delete("/images/{image_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_image(image_id: str, user: CurrentUser, request: Request):
    """Deletes the photo everywhere, including from any board it's on."""
    db = request.app.state.db
    image = await get_owned(db.vision_images, image_id, user, "picture")
    async for board in db.vision_boards.find({"owner_id": user["_id"]}):
        items = board.get("items", [])
        kept = [i for i in items if i.get("image_id") != image["_id"]]
        if len(kept) != len(items):
            await db.vision_boards.update_one({"_id": board["_id"]}, {"$set": {"items": kept}})
    await db.vision_images.delete_many({"_id": image["_id"]})
    await media.destroy(image["public_id"])
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/aspirations")
async def all_aspirations(user: CurrentUser, request: Request):
    """Aspiration texts from every board, for the journey form's picker."""
    db = request.app.state.db
    texts = []
    async for board in db.vision_boards.find({"owner_id": user["_id"]}).sort("updated_at", -1):
        texts.extend(i["text"] for i in board.get("items", []) if i["kind"] == "aspiration" and i.get("text"))
    return list(dict.fromkeys(texts))
