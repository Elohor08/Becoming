
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from pymongo import AsyncMongoClient
from pymongo.server_api import ServerApi

load_dotenv()

MONGODB_URL = os.getenv("MONGODB_URL")
DATABASE_NAME = os.getenv("DATABASE_NAME", "becoming")

if not MONGODB_URL:
    raise RuntimeError("MONGODB_URL is missing from your .env file")


@asynccontextmanager
async def lifespan(app: FastAPI):
    client = AsyncMongoClient(
        MONGODB_URL,
        server_api=ServerApi(
            version="1",
            strict=True,
            deprecation_errors=True,
        ),
    )

    try:
        await client.admin.command("ping")
        app.state.mongodb_client = client
        app.state.db = client[DATABASE_NAME]

        await app.state.db.users.create_index(
            "email",
            unique=True,
        )
        # Case-insensitive unique usernames. Accounts created before
        # usernames existed have no username_lower, so they are skipped.
        await app.state.db.users.create_index(
            "username_lower",
            unique=True,
            partialFilterExpression={"username_lower": {"$type": "string"}},
        )

        print("Connected to MongoDB successfully!")
        yield

    finally:
        await client.close()
