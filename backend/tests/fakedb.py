"""A small in-memory stand-in for the parts of MongoDB the app uses, so tests
run without a database. Supports the filters and updates the code relies on."""

import copy
import re
from datetime import datetime, timezone

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

UNIQUE = {
    "users": ["email", "username_lower"],
    "profiles": ["user_id"],
    "auth_tokens": ["token_hash"],
    "habit_logs": [("habit_id", "date")],
    "follows": [("follower_id", "followee_id")],
    "reactions": [("post_id", "user_id")],
    "saved_posts": [("user_id", "post_id")],
    "circles": ["name_lower"],
    "circle_members": [("circle_id", "user_id")],
    "comment_reactions": [("comment_id", "user_id")],
    "blocks": [("blocker_id", "blocked_id")],
    "conversations": [("key",)],
    "challenge_participants": [("challenge_id", "user_id")],
    "challenge_checkins": [("challenge_id", "user_id", "day")],
    "conversation_members": [("conversation_id", "user_id")],
    "ai_settings": ["user_id"],
    "ai_usage": [("owner_id", "day")],
    "ai_reviews": [("owner_id", "kind", "start")],
    "reminder_log": [("user_id", "key")],
    "programmes": [("owner_id", "round")],
    "badges": [("owner_id", "key")],
    "partner_nudges": [("partnership_id", "from_id", "day")],
}


def _norm(value):
    if isinstance(value, datetime) and value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value


def _get(doc: dict, key: str):
    """doc["a.b"] reads doc["a"]["b"], like MongoDB's dotted names."""
    value = doc
    for part in key.split("."):
        if not isinstance(value, dict):
            return None
        value = value.get(part)
    return value


def matches(doc: dict, flt: dict) -> bool:
    for key, cond in flt.items():
        if key == "$or":
            if not any(matches(doc, option) for option in cond):
                return False
            continue
        if key == "$and":
            if not all(matches(doc, option) for option in cond):
                return False
            continue
        value = _norm(_get(doc, key))
        if isinstance(cond, dict) and any(k.startswith("$") for k in cond):
            for op, arg in cond.items():
                arg = _norm(arg)
                if op == "$in" and not (any(v in arg for v in value) if isinstance(value, list) else value in arg):
                    return False
                if op == "$ne" and value == arg:
                    return False
                if op == "$nin" and value in arg:
                    return False
                if op == "$lt" and not (value is not None and value < arg):
                    return False
                if op == "$regex" and not (isinstance(value, str) and re.search(arg, value, re.I if "i" in cond.get("$options", "") else 0)):
                    return False
                if op == "$gt" and not (value is not None and value > arg):
                    return False
                if op == "$gte" and not (value is not None and value >= arg):
                    return False
                if op == "$lte" and not (value is not None and value <= arg):
                    return False
                if op == "$type" and not isinstance(value, str):
                    return False
        elif isinstance(value, list) and not isinstance(cond, list):
            if cond not in value:  # Like MongoDB: a list field matches any of its items.
                return False
        elif value != _norm(cond):
            return False
    return True


class Cursor:
    def __init__(self, docs):
        self.docs = docs

    def sort(self, key, direction=1):
        keys = key if isinstance(key, list) else [(key, direction)]
        for field, way in reversed(keys):
            # Missing values sort first, like MongoDB.
            self.docs.sort(key=lambda d: (d.get(field) is not None, _norm(d.get(field)) if d.get(field) is not None else 0), reverse=way == -1)
        return self

    def skip(self, count):
        self.docs = self.docs[count:]
        return self

    def limit(self, count):
        self.docs = self.docs[:count]
        return self

    def __aiter__(self):
        self._it = iter(self.docs)
        return self

    async def __anext__(self):
        try:
            return copy.deepcopy(next(self._it))
        except StopIteration:
            raise StopAsyncIteration


class Result:
    def __init__(self, inserted_id=None, modified=0):
        self.inserted_id = inserted_id
        self.modified_count = modified
        self.matched_count = modified
        self.deleted_count = modified


class Collection:
    def __init__(self, name):
        self.name = name
        self.docs: list[dict] = []

    def _check_unique(self, doc, ignore=None):
        for key in UNIQUE.get(self.name, []):
            fields = key if isinstance(key, tuple) else (key,)
            if any(doc.get(field) is None for field in fields):
                continue
            for other in self.docs:
                if other is not ignore and all(other.get(f) == doc.get(f) for f in fields):
                    raise DuplicateKeyError("duplicate", 11000, {"keyPattern": {f: 1 for f in fields}})

    async def find_one(self, flt, projection=None):
        for doc in self.docs:
            if matches(doc, flt):
                return copy.deepcopy(doc)
        return None

    def find(self, flt, projection=None):
        return Cursor([d for d in self.docs if matches(d, flt)])

    async def count_documents(self, flt):
        return sum(1 for d in self.docs if matches(d, flt))

    async def distinct(self, field, flt=None):
        # Like the real database (strict API mode), which refuses "distinct".
        raise AssertionError("distinct is not allowed in strict API mode; use find instead")

    async def insert_one(self, doc):
        doc = copy.deepcopy(doc)
        doc.setdefault("_id", ObjectId())
        self._check_unique(doc)
        self.docs.append(doc)
        return Result(inserted_id=doc["_id"])

    async def insert_many(self, docs):
        for doc in docs:
            await self.insert_one(doc)
        return Result(modified=len(docs))

    def _apply(self, doc, update, inserting=False):
        new = copy.deepcopy(doc)
        for key, value in update.get("$set", {}).items():
            new[key] = copy.deepcopy(value)
        for key, value in update.get("$inc", {}).items():
            new[key] = new.get(key, 0) + value
        if inserting:
            for key, value in update.get("$setOnInsert", {}).items():
                new[key] = copy.deepcopy(value)
        return new

    async def update_one(self, flt, update, upsert=False):
        for index, doc in enumerate(self.docs):
            if matches(doc, flt):
                new = self._apply(doc, update)
                self._check_unique(new, ignore=doc)
                self.docs[index] = new
                return Result(modified=1)
        if upsert:
            base = {k: v for k, v in flt.items() if not isinstance(v, dict)}
            await self.insert_one(self._apply(base, update, inserting=True))
        return Result()

    async def update_many(self, flt, update):
        count = 0
        for index, doc in enumerate(self.docs):
            if matches(doc, flt):
                self.docs[index] = self._apply(doc, update)
                count += 1
        return Result(modified=count)


    async def delete_one(self, flt):
        for index, doc in enumerate(self.docs):
            if matches(doc, flt):
                del self.docs[index]
                return Result(modified=1)
        return Result()

    async def delete_many(self, flt):
        before = len(self.docs)
        self.docs = [d for d in self.docs if not matches(d, flt)]
        return Result(modified=before - len(self.docs))


class FakeDB:
    def __init__(self):
        self._collections = {}

    def __getattr__(self, name):
        if name.startswith("_"):
            raise AttributeError(name)
        return self._collections.setdefault(name, Collection(name))

    def __getitem__(self, name):
        return self.__getattr__(name)
