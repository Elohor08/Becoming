import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated

import jwt
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request, status
from pydantic import AliasChoices, BaseModel, ConfigDict, EmailStr, Field, field_validator
from pymongo.errors import DuplicateKeyError
from pwdlib import PasswordHash

from app.config import settings
from app.deps import CurrentUser, SignedInUser, get_current_user  # noqa: F401  (re-exported for older imports)
from app.services.email import (
    send_email_change_email,
    send_email_change_notice,
    send_failed_logins_email,
    send_guide_email,
    send_new_sign_in_email,
    send_reset_email,
    send_verification_email,
)
from app.services.rate_limit import rate_limit
from app.services.security import failed_attempt, seen_device
from app.services.visitors import clean_source, clean_visitor
from app.services.age import birth_problem, is_minor
from app.services.suspension import suspension_out

logger = logging.getLogger("becoming.auth")
from app.usernames import (
    USERNAME_MAX,
    is_taken,
    normalise,
    suggest,
    username_problem,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])
password_hasher = PasswordHash.recommended()

PASSWORD = Field(min_length=8, max_length=128)
LINK_PROBLEM = "This link has expired or was already used. Request a new one."


# ---------- Models ----------


class RegisterInput(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    username: str = Field(min_length=1, max_length=USERNAME_MAX + 10)
    email: EmailStr
    password: str = PASSWORD
    # YYYY-MM-DD. Private: only used to keep younger members safer (Step 43).
    birth_date: str = Field(min_length=10, max_length=10)
    # The username from an invite link, /join/<username> (Step 44).
    invited_by: str | None = Field(default=None, max_length=40)
    # The visitor tracker's code for this browser, and where they came from (Step 56).
    visitor: str | None = Field(default=None, max_length=80)
    came_from: str | None = Field(default=None, max_length=80)

    @field_validator("birth_date")
    @classmethod
    def check_birth_date(cls, value: str) -> str:
        problem = birth_problem(value)
        if problem:
            raise ValueError(problem)
        return value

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


class EmailInput(BaseModel):
    email: EmailStr


class TokenInput(BaseModel):
    token: str = Field(min_length=10, max_length=200)


class ResetInput(TokenInput):
    password: str = PASSWORD


class NewEmailInput(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class ChangePasswordInput(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = PASSWORD


class UserResponse(BaseModel):
    id: str
    name: str
    username: str | None = None
    email: EmailStr
    email_verified: bool = False
    onboarded: bool = False
    photo_id: str | None = None
    suspended: dict | None = None
    model_config = ConfigDict(extra="ignore")


class UsernameCheck(BaseModel):
    username: str
    available: bool
    message: str | None = None
    suggestions: list[str] = []


# ---------- Helpers ----------


def now() -> datetime:
    return datetime.now(timezone.utc)


def public_user(user: dict) -> dict:
    return {
        "id": str(user["_id"]),
        "name": user["name"],
        "username": user.get("username"),
        "email": user["email"],
        "email_verified": bool(user.get("email_verified")),
        "onboarded": user.get("onboarded_at") is not None,
        "photo_id": str(user["photo_id"]) if user.get("photo_id") else None,
        "suspended": suspension_out(user),
        "under_18": is_minor(user),
    }


def create_access_token(user: dict) -> str:
    issued = now()
    payload = {
        "sub": str(user["_id"]),
        "v": user.get("token_version", 0),
        "iat": issued,
        "exp": issued + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def session(user: dict) -> dict:
    return {
        "access_token": create_access_token(user),
        "token_type": "bearer",
        "user": public_user(user),
    }


def _hash(raw: str) -> str:
    return hashlib.sha256(raw.encode()).hexdigest()


def _aware(value: datetime) -> datetime:
    # MongoDB returns naive UTC datetimes.
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


async def issue_link_token(db, user_id, purpose: str, lifetime: timedelta, extra: dict | None = None) -> str:
    """Create a single-use token for an emailed link. Only a hash is stored;
    any earlier unused link for the same purpose stops working."""
    await db.auth_tokens.update_many(
        {"user_id": user_id, "purpose": purpose, "used_at": None},
        {"$set": {"used_at": now()}},
    )
    raw = secrets.token_urlsafe(32)
    await db.auth_tokens.insert_one(
        {
            "user_id": user_id,
            "purpose": purpose,
            "token_hash": _hash(raw),
            "created_at": now(),
            "expires_at": now() + lifetime,
            "used_at": None,
            **(extra or {}),
        }
    )
    return raw


async def sent_recently(db, user_id, purpose: str) -> int:
    """Seconds left before another email of this kind may be sent (0 = now)."""
    since = now() - timedelta(seconds=settings.EMAIL_RESEND_SECONDS)
    latest = await db.auth_tokens.find_one(
        {"user_id": user_id, "purpose": purpose, "created_at": {"$gt": since}}
    )
    if not latest:
        return 0
    elapsed = (now() - _aware(latest["created_at"])).total_seconds()
    return max(1, int(settings.EMAIL_RESEND_SECONDS - elapsed))


async def consume_link_token(db, raw: str, purpose: str) -> dict | None:
    record = await db.auth_tokens.find_one(
        {"token_hash": _hash(raw), "purpose": purpose, "used_at": None}
    )
    if not record or _aware(record["expires_at"]) <= now():
        return None
    await db.auth_tokens.update_one({"_id": record["_id"]}, {"$set": {"used_at": now()}})
    return record


EMAIL_FAILED = "We couldn't send the email right now. Please try again in a few minutes."


async def send_verification(db, user: dict, background: BackgroundTasks) -> bool:
    """Sends the link and waits for the answer, so the app can say when the
    email didn't go. A failed send doesn't count toward the resend cooldown."""
    token = await issue_link_token(
        db, user["_id"], "verify", timedelta(hours=settings.VERIFY_TOKEN_HOURS)
    )
    sent = await send_verification_email(user["email"], user["name"], token)
    if sent is False:
        await db.auth_tokens.delete_many({"token_hash": _hash(token)})
        return False
    return True


# ---------- Register and log in ----------


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit("register", 5, 60))],
)
async def register(data: RegisterInput, request: Request, background: BackgroundTasks):
    """Creates the account (unverified), emails a verification link and
    returns a session, so the app can show the "Verify your email" screen."""
    db = request.app.state.db
    email = str(data.email).strip().lower()

    if await is_taken(db, data.username):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That username is taken. Try another one.",
        )

    from app.routers.invites import inviter_for  # Avoids an import loop.

    inviter = await inviter_for(db, data.invited_by)
    user = {
        "name": data.name.strip(),
        "username": data.username,
        "username_lower": normalise(data.username),
        "email": email,
        "email_verified": False,
        "password_hash": password_hasher.hash(data.password),
        "birth_date": data.birth_date,
        "invited_by": inviter["_id"] if inviter else None,
        "visitor_id": clean_visitor(data.visitor),
        "came_from": clean_source(data.came_from),
        "token_version": 0,
        "onboarded_at": None,
        "created_at": now(),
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
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)

    user["_id"] = result.inserted_id
    sent = await send_verification(db, user, background)
    return {**session(user), "email_sent": sent}


@router.post("/login", dependencies=[Depends(rate_limit("login", 10, 60))])
async def login(data: LoginInput, request: Request, background: BackgroundTasks):
    db = request.app.state.db
    identifier = data.identifier.strip().lower()

    if "@" in identifier:
        user = await db.users.find_one({"email": identifier})
    else:
        user = await db.users.find_one({"username_lower": identifier})

    if user and not password_hasher.verify(data.password, user["password_hash"]):
        # Several wrong passwords: tell the member, at most once a day (Step 60).
        changes, alert = failed_attempt(user, now())
        await db.users.update_one({"_id": user["_id"]}, {"$set": changes})
        if alert:
            # Sent now: background tasks don't run when the answer is an error.
            try:
                await send_failed_logins_email(user["email"], user["name"])
            except Exception:  # noqa: BLE001  A failed email mustn't change the login answer.
                logging.getLogger(__name__).warning("Couldn't send the failed sign-in email.")
        user = None
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="That email or username and password don't match. Check for typos, or reset your password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # A sign-in on a new kind of device gets an email (Step 60).
    moment = now()
    devices, alert = seen_device(user, request.headers.get("user-agent"), moment)
    await db.users.update_one(
        {"_id": user["_id"]},
        {"$set": {"known_devices": devices, "failed_login_count": 0, "last_login_at": moment}},
    )
    if alert:
        when = moment.strftime("%d %b %Y, %H:%M UTC")
        background.add_task(send_new_sign_in_email, user["email"], user["name"], devices[0]["name"], when)

    # Unverified accounts still get a session, but every endpoint except the
    # verification ones refuses it until the email is confirmed.
    return session(user)


@router.post("/refresh", dependencies=[Depends(rate_limit("refresh", 30, 3600))])
async def refresh_session(current_user: SignedInUser):
    """A fresh sign-in token for someone still using the app (Step 60).
    Tokens now last 14 days, so an active member never has to sign in
    again, but a token left on a lost device stops working."""
    return session(current_user)


@router.post("/logout-all", dependencies=[Depends(rate_limit("logout-all", 5, 3600))])
async def logout_everywhere(current_user: SignedInUser, request: Request):
    """Settings → Account → Log out of all devices. Every existing token stops
    working (token_version); this device gets a new one and stays signed in."""
    db = request.app.state.db
    version = current_user.get("token_version", 0) + 1
    await db.users.update_one({"_id": current_user["_id"]}, {"$set": {"token_version": version, "known_devices": []}})
    current_user["token_version"] = version
    return session(current_user)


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
        return UsernameCheck(username=value, available=False, message=message, suggestions=options)

    return UsernameCheck(username=value, available=True)


@router.get("/me", response_model=UserResponse)
async def get_me(current_user: SignedInUser):
    return public_user(current_user)


# ---------- Email verification ----------


@router.post("/verification/resend", dependencies=[Depends(rate_limit("verify-resend", 5, 300))])
async def resend_verification(current_user: SignedInUser, request: Request, background: BackgroundTasks):
    if current_user.get("email_verified"):
        return {"sent": False, "already_verified": True}

    db = request.app.state.db
    wait = await sent_recently(db, current_user["_id"], "verify")
    if wait:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"We just sent one. You can ask again in {wait} seconds.",
            headers={"Retry-After": str(wait)},
        )

    if not await send_verification(db, current_user, background):
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=EMAIL_FAILED)
    return {"sent": True, "retry_after": settings.EMAIL_RESEND_SECONDS}


async def send_guide_once(db, user_id, background: BackgroundTasks) -> None:
    """The "How to use Becoming" email, once per person, sent after the
    answer so confirming stays quick (Step 54)."""
    claimed = await db.users.update_one(
        {"_id": user_id, "guide_emailed": {"$ne": True}},
        {"$set": {"guide_emailed": True}},
    )
    if not claimed.modified_count:
        return
    user = await db.users.find_one({"_id": user_id})
    if user:
        background.add_task(send_guide_email, user["email"], user.get("name") or "")


@router.post("/verification/confirm", dependencies=[Depends(rate_limit("verify-confirm", 20, 300))])
async def confirm_verification(data: TokenInput, request: Request, background: BackgroundTasks):
    """Opened from the emailed link. Works without being signed in, because
    people often open the email on a different device."""
    db = request.app.state.db
    record = await consume_link_token(db, data.token, "verify")
    if not record:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=LINK_PROBLEM)

    await db.users.update_one(
        {"_id": record["user_id"]},
        {"$set": {"email_verified": True, "email_verified_at": now()}},
    )
    from app.routers.invites import welcome  # Avoids an import loop.

    joined = await db.users.find_one({"_id": record["user_id"]})
    if joined:
        await welcome(db, joined)
    await send_guide_once(db, record["user_id"], background)
    return {"email_verified": True}


@router.post("/change-email", dependencies=[Depends(rate_limit("change-email", 5, 300))])
async def change_email(data: EmailInput, current_user: SignedInUser, request: Request, background: BackgroundTasks):
    """Fixes a mistyped address before it's verified ("Wrong email? Change it")."""
    if current_user.get("email_verified"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Your email is already verified. You can change it in Settings.",
        )

    db = request.app.state.db
    email = str(data.email).strip().lower()
    if email != current_user["email"]:
        try:
            await db.users.update_one({"_id": current_user["_id"]}, {"$set": {"email": email}})
        except DuplicateKeyError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="An account with this email already exists.",
            )
        current_user["email"] = email

    sent = await send_verification(db, current_user, background)
    return {**public_user(current_user), "email_sent": sent}


# ---------- Changing a verified email (Settings → Account) ----------
#
# The new address must be confirmed from a link sent to it; until then the
# account keeps its old one (users.pending_email shows what's waiting). The
# old address hears about the request and about the change.

EMAIL_CHANGE = "email_change"
EMAIL_CHANGE_HOURS = 24
EMAIL_TAKEN = "An account with this email already exists."


async def _send_change_link(db, user: dict, new_email: str) -> bool:
    token = await issue_link_token(db, user["_id"], EMAIL_CHANGE, timedelta(hours=EMAIL_CHANGE_HOURS), {"new_email": new_email})
    sent = await send_email_change_email(new_email, user["name"], token)
    if sent is False:
        await db.auth_tokens.delete_many({"token_hash": _hash(token)})
        return False
    return True


@router.post("/email/change", dependencies=[Depends(rate_limit("email-change", 5, 3600))])
async def request_email_change(data: NewEmailInput, current_user: CurrentUser, request: Request, background: BackgroundTasks):
    if not password_hasher.verify(data.password, current_user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="That password isn't right.")
    email = str(data.email).strip().lower()
    if email == current_user["email"]:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="That's already your email.")
    db = request.app.state.db
    if await db.users.find_one({"email": email}, {"_id": 1}):
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=EMAIL_TAKEN)
    if not await _send_change_link(db, current_user, email):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="We couldn't send the email just now. Please try again.")
    await db.users.update_one({"_id": current_user["_id"]}, {"$set": {"pending_email": email, "pending_email_at": now()}})
    background.add_task(send_email_change_notice, current_user["email"], current_user["name"], email, False)
    return {"pending_email": email}


@router.post("/email/change/resend", dependencies=[Depends(rate_limit("email-change", 5, 3600))])
async def resend_email_change(current_user: CurrentUser, request: Request):
    pending = current_user.get("pending_email")
    if not pending:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="There's no email change waiting.")
    db = request.app.state.db
    wait = await sent_recently(db, current_user["_id"], EMAIL_CHANGE)
    if wait:
        raise HTTPException(status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail=f"Please wait {wait} seconds before sending another email.")
    if not await _send_change_link(db, current_user, pending):
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail="We couldn't send the email just now. Please try again.")
    return {"pending_email": pending}


@router.post("/email/change/cancel")
async def cancel_email_change(current_user: CurrentUser, request: Request):
    db = request.app.state.db
    await db.auth_tokens.update_many(
        {"user_id": current_user["_id"], "purpose": EMAIL_CHANGE, "used_at": None}, {"$set": {"used_at": now()}}
    )
    await db.users.update_one({"_id": current_user["_id"]}, {"$set": {"pending_email": None, "pending_email_at": None}})
    return {"pending_email": None}


@router.post("/email/change/confirm", dependencies=[Depends(rate_limit("email-change-confirm", 20, 300))])
async def confirm_email_change(data: TokenInput, request: Request, background: BackgroundTasks):
    """Opened from the link in the new inbox; works signed out, on any device."""
    db = request.app.state.db
    record = await consume_link_token(db, data.token, EMAIL_CHANGE)
    user = await db.users.find_one({"_id": record["user_id"]}) if record else None
    new_email = (record or {}).get("new_email")
    if not user or user.get("deleted_at") or not new_email or user.get("pending_email") != new_email:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=LINK_PROBLEM)
    old_email = user["email"]
    try:
        await db.users.update_one(
            {"_id": user["_id"]},
            {"$set": {"email": new_email, "email_verified": True, "email_verified_at": now(), "pending_email": None, "pending_email_at": None}},
        )
    except DuplicateKeyError:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Another account started using this email. Choose a different one in Settings.")
    background.add_task(send_email_change_notice, old_email, user["name"], new_email, True)
    return {"email": new_email}


# ---------- Password reset ----------


@router.post(
    "/password/forgot",
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[Depends(rate_limit("forgot", 5, 300))],
)
async def forgot_password(data: EmailInput, request: Request, background: BackgroundTasks):
    """Always gives the same answer, so it never reveals whether an email
    has an account."""
    db = request.app.state.db
    email = str(data.email).strip().lower()
    user = await db.users.find_one({"email": email})

    # The answer below never changes; the server log says what happened, without
    # the address itself, so a missing email can be traced.
    if not user:
        logger.warning("Password reset asked for an address with no account; no email sent.")
    elif await sent_recently(db, user["_id"], "reset"):
        logger.warning("Password reset asked again within %s seconds; no new email sent.", settings.EMAIL_RESEND_SECONDS)
    else:
        token = await issue_link_token(
            db, user["_id"], "reset", timedelta(minutes=settings.RESET_TOKEN_MINUTES)
        )
        background.add_task(send_reset_email, user["email"], user["name"], token)
        logger.warning("Password reset email queued for user %s.", user["_id"])

    return {
        "message": "If that email has an account, a reset link is on its way.",
        "expires_in_minutes": settings.RESET_TOKEN_MINUTES,
        "retry_after": settings.EMAIL_RESEND_SECONDS,
    }


@router.post("/password/reset", dependencies=[Depends(rate_limit("reset", 10, 300))])
async def reset_password(data: ResetInput, request: Request, background: BackgroundTasks):
    db = request.app.state.db
    record = await consume_link_token(db, data.token, "reset")
    if not record:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=LINK_PROBLEM)

    # A new password signs out every existing session (token_version), and
    # opening the emailed link proves the address, so it counts as verified.
    before = await db.users.find_one({"_id": record["user_id"]})
    await db.users.update_one(
        {"_id": record["user_id"]},
        {
            "$set": {
                "password_hash": password_hasher.hash(data.password),
                "password_changed_at": now(),
                "email_verified": True,
            },
            "$inc": {"token_version": 1},
        },
    )
    await db.auth_tokens.update_many(
        {"user_id": record["user_id"], "purpose": "reset", "used_at": None},
        {"$set": {"used_at": now()}},
    )
    if before and not before.get("email_verified"):
        await send_guide_once(db, record["user_id"], background)
    return {"message": "Your password has been updated. Log in with your new password."}


@router.post("/password/change", dependencies=[Depends(rate_limit("password-change", 10, 300))])
async def change_password(data: ChangePasswordInput, current_user: CurrentUser, request: Request):
    """Settings → Account. Signs out every other session (token_version) and
    returns a fresh session for this one, so the member stays logged in here."""
    if not password_hasher.verify(data.current_password, current_user["password_hash"]):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Your current password isn't right.")
    if data.current_password == data.new_password:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Choose a password different from your current one.")
    db = request.app.state.db
    await db.users.update_one(
        {"_id": current_user["_id"]},
        {"$set": {"password_hash": password_hasher.hash(data.new_password), "password_changed_at": now()}, "$inc": {"token_version": 1}},
    )
    user = await db.users.find_one({"_id": current_user["_id"]})
    return session(user)
