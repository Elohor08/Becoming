"""All settings, read once from the environment (.env locally, the host's
environment variables in production)."""

import os

from dotenv import load_dotenv

load_dotenv()


def _list(name: str, default: str) -> list[str]:
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


class Settings:
    MONGODB_URL = os.getenv("MONGODB_URL")
    DATABASE_NAME = os.getenv("DATABASE_NAME", "becoming")

    JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY")
    JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
    # 30 days, so "Keep me signed in" means it. Changing or resetting a
    # password still ends every session at once (token_version).
    # 14 days (Step 60); the app renews it each day someone uses it (/auth/refresh).
    ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", str(60 * 24 * 14)))

    # Where links in emails point to (the React app).
    FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")
    CORS_ORIGINS = _list("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")

    # Email. EMAIL_PROVIDER is "brevo" or "resend". With no provider key set,
    # emails are printed to the server log instead: fine for local development.
    EMAIL_API_KEY = os.getenv("EMAIL_API_KEY")  # Resend
    EMAIL_FROM = os.getenv("EMAIL_FROM", "Becoming <onboarding@resend.dev>")  # Resend
    BREVO_API_KEY = os.getenv("BREVO_API_KEY")
    EMAIL_FROM_ADDRESS = os.getenv("EMAIL_FROM_ADDRESS")  # Brevo: a sender confirmed in Brevo
    EMAIL_FROM_NAME = os.getenv("EMAIL_FROM_NAME", "Becoming")
    EMAIL_PROVIDER = (os.getenv("EMAIL_PROVIDER") or ("resend" if os.getenv("EMAIL_API_KEY") else "")).lower()

    RESET_TOKEN_MINUTES = 30
    VERIFY_TOKEN_HOURS = 24
    EMAIL_RESEND_SECONDS = 60

    # Photo uploads (Cloudinary). Without these, uploading says it isn't set up.
    CLOUDINARY_CLOUD_NAME = os.getenv("CLOUDINARY_CLOUD_NAME")
    CLOUDINARY_API_KEY = os.getenv("CLOUDINARY_API_KEY")
    CLOUDINARY_API_SECRET = os.getenv("CLOUDINARY_API_SECRET")

    # Becoming AI. Without AI_API_KEY, Becoming AI says it isn't set up yet.
    AI_PROVIDER = os.getenv("AI_PROVIDER", "gemini").lower()
    AI_API_KEY = os.getenv("AI_API_KEY")
    AI_MODEL = os.getenv("AI_MODEL", "gemini-3.5-flash-lite")
    # Slower, more careful model for long drafts (journeys, reviews).
    AI_MODEL_PLAN = os.getenv("AI_MODEL_PLAN", "gemini-3.5-flash")
    AI_TIMEOUT_SECONDS = float(os.getenv("AI_TIMEOUT_SECONDS", "45"))
    # Per person, so one member can't use up the shared free allowance.
    AI_DAILY_MESSAGES = int(os.getenv("AI_DAILY_MESSAGES", "30"))
    # True while the provider's free plan may use prompts to improve its
    # products. Turn off once billing is on, and the wording changes.
    AI_FREE_TIER = os.getenv("AI_FREE_TIER", "true").lower() != "false"

    # Shared with the scheduled GitHub Action that runs reminders
    # (.github/workflows/reminders.yml). Without it, reminders don't run.
    JOBS_SECRET = os.getenv("JOBS_SECRET")

    # The first super admins (Step 22): comma-separated email addresses. The
    # account with that verified email becomes a super admin the first time
    # it opens the admin tools. Others are appointed from inside the app.
    ADMIN_EMAILS = [e.lower() for e in _list("ADMIN_EMAILS", "")]

    # Push notifications to phones and computers (Step 33). Without the two
    # keys, push is off and Settings says so.
    VAPID_PUBLIC_KEY = os.getenv("VAPID_PUBLIC_KEY")
    VAPID_PRIVATE_KEY = os.getenv("VAPID_PRIVATE_KEY")
    VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "mailto:hello@becoming.app")

    RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT_ENABLED", "true").lower() != "false"


settings = Settings()

if not settings.JWT_SECRET_KEY:
    raise RuntimeError("JWT_SECRET_KEY is missing from .env")
