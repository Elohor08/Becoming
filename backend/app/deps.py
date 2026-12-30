"""Shared request dependencies: who is signed in."""

from typing import Annotated

import jwt
from bson import ObjectId
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt.exceptions import InvalidTokenError

from app.config import settings

bearer_scheme = HTTPBearer(auto_error=False)


def _unauthorised(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


async def user_from_token(db, token: str) -> dict:
    """The account a sign-in token belongs to, or a 401."""
    try:
        payload = jwt.decode(
            token,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        user_id = payload.get("sub")
        if not isinstance(user_id, str) or not ObjectId.is_valid(user_id):
            raise InvalidTokenError("Invalid user identifier")
    except InvalidTokenError:
        raise _unauthorised("Invalid or expired access token.")

    user = await db.users.find_one({"_id": ObjectId(user_id)})
    if not user:
        raise _unauthorised("User account not found.")

    # Resetting the password bumps token_version, which signs out old sessions.
    if payload.get("v", 0) != user.get("token_version", 0):
        raise _unauthorised("Your session has ended. Please log in again.")

    return user


async def get_signed_in_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> dict:
    """Any signed-in person, verified or not. Only for the few endpoints an
    unverified account needs (/auth/me, resend verification, change email)."""
    if credentials is None:
        raise _unauthorised("Authentication required.")
    return await user_from_token(request.app.state.db, credentials.credentials)


async def get_current_user(request: Request, user: Annotated[dict, Depends(get_signed_in_user)]) -> dict:
    """A signed-in person whose email is verified. Use this for everything
    except the handful of endpoints that use get_signed_in_user. Also notes
    when they were last here (at most once an hour; engagement.py)."""
    if not user.get("email_verified"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Please verify your email address to continue.",
        )
    from app.services.suspension import suspended  # Avoids an import loop.

    if suspended(user):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="ACCOUNT_SUSPENDED")
    from app.services.engagement import touch  # Avoids an import loop.

    await touch(request.app.state.db, user)
    return user


SignedInUser = Annotated[dict, Depends(get_signed_in_user)]
CurrentUser = Annotated[dict, Depends(get_current_user)]
