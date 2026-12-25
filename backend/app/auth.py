
import os
from datetime import datetime, timedelta, timezone
from typing import Annotated

import jwt
from bson import ObjectId
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt.exceptions import InvalidTokenError
from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator
from pymongo.errors import DuplicateKeyError
from pwdlib import PasswordHash

from app.usernames import (
    USERNAME_MAX,
    is_taken,
    normalise,
    suggest,
    username_problem,
)

load_dotenv()

router = APIRouter(prefix="/auth", tags=["Authentication"])
bearer_scheme = HTTPBearer(auto_error=False)
password_hasher = PasswordHash.recommended()

JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")
JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
ACCESS_TOKEN_EXPIRE_MINUTES = int(
    os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
)

if not JWT_SECRET_KEY:
    raise RuntimeError("JWT_SECRET_KEY is missing from .env")


class RegisterInput(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    username: str = Field(min_length=1, max_length=USERNAME_MAX + 10)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)

    @field_validator("username")
    @classmethod
    def check_username(cls, value: str) -> str:
        problem = username_problem(value)
        if problem:
            raise ValueError(problem)
        return value.strip()


class LoginInput(BaseModel):
    # "identifier" is an email address or a username. "email" is still
    # accepted so older clients keep working.
    identifier: str = Field(
        min_length=1,
        max_length=254,
        validation_alias=AliasChoices("identifier", "email"),
    )
    password: str = Field(min_length=1, max_length=128)


class UserResponse(BaseModel):
    id: str
    name: str
    username: str | None = None
    email: EmailStr
    model_config = ConfigDict(extra="ignore")


class UsernameCheck(BaseModel):
    username: str
    available: bool
    message: str | None = None
    suggestions: list[str] = []


def public_user(user: dict) -> dict:
    return {
        "id": str(user["_id"]),
        "name": user["name"],
        "username": user.get("username"),
        "email": user["email"],
    }


def create_access_token(user_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": user_id,
        "iat": now,
        "exp": now + timedelta(
            minutes=ACCESS_TOKEN_EXPIRE_MINUTES
        ),
    }
    return jwt.encode(
        payload,
        JWT_SECRET_KEY,
        algorithm=JWT_ALGORITHM,
    )


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
async def register(data: RegisterInput, request: Request):
    db = request.app.state.db

    email = str(data.email).strip().lower()

    if await is_taken(db, data.username):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That username is taken. Try another one.",
        )

    user = {
        "name": data.name.strip(),
        "username": data.username,
        "username_lower": normalise(data.username),
        "email": email,
        "password_hash": password_hasher.hash(data.password),
        "created_at": datetime.now(timezone.utc),
    }

    try:
        result = await db.users.insert_one(user)
    except DuplicateKeyError as error:
        # Two people can pick the same username at the same moment; the
        # unique index catches whichever arrives second.
        key = (error.details or {}).get("keyPattern", {})
        if "username_lower" in key:
            detail = "That username is taken. Try another one."
        else:
            detail = "An account with this email already exists."
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=detail,
        )

    user["_id"] = result.inserted_id
    return public_user(user)


@router.post("/login")
async def login(data: LoginInput, request: Request):
    db = request.app.state.db
    identifier = data.identifier.strip().lower()

    if "@" in identifier:
        user = await db.users.find_one({"email": identifier})
    else:
        user = await db.users.find_one({"username_lower": identifier})

    if (
        not user
        or not password_hasher.verify(
            data.password,
            user["password_hash"],
        )
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="That email or username and password don't match. Check for typos, or reset your password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = create_access_token(str(user["_id"]))

    return {
        "access_token": token,
        "token_type": "bearer",
        "user": public_user(user),
    }


@router.get("/username-available", response_model=UsernameCheck)
async def username_available(
    request: Request,
    username: Annotated[str, Query(max_length=USERNAME_MAX + 10)],
    name: Annotated[str | None, Query(max_length=80)] = None,
):
    """Lets the sign-up form check a username while the person types."""
    db = request.app.state.db
    value = username.strip()

    problem = username_problem(value)
    if problem:
        return UsernameCheck(username=value, available=False, message=problem)

    if await is_taken(db, value):
        options = await suggest(db, value, name)
        message = "That username is taken."
        if options:
            message += " Try " + " or ".join(options) + "."
        return UsernameCheck(
            username=value,
            available=False,
            message=message,
            suggestions=options,
        )

    return UsernameCheck(username=value, available=True)


async def get_current_user(
    request: Request,
    credentials: Annotated[
        HTTPAuthorizationCredentials | None,
        Depends(bearer_scheme),
    ],
):
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            JWT_SECRET_KEY,
            algorithms=[JWT_ALGORITHM],
        )
        user_id = payload.get("sub")

        if not isinstance(user_id, str) or not ObjectId.is_valid(user_id):
            raise InvalidTokenError("Invalid user identifier")

    except InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = await request.app.state.db.users.find_one(
        {"_id": ObjectId(user_id)}
    )

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )

    return user


@router.get("/me", response_model=UserResponse)
async def get_me(
    current_user: Annotated[dict, Depends(get_current_user)],
):
    return public_user(current_user)
