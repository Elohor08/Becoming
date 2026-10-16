
from fastapi import FastAPI, Request
from pymongo.errors import PyMongoError
from app.auth import router as auth_router

from app.database import lifespan

app = FastAPI(
    title="Becoming API",
    description="Backend API for the Becoming habit tracker.",
    version="0.1.0",
    lifespan=lifespan,
)
app.include_router(auth_router)

@app.get("/")
async def root():
    return {
        "message": "Welcome to the Becoming API",
        "docs": "/docs",
    }


@app.get("/health")
async def health(request: Request):
    try:
        await request.app.state.db.command("ping")
        return {
            "status": "ok",
            "database": "connected",
        }
    except PyMongoError:
        return {
            "status": "error",
            "database": "unavailable",
        }
