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
    ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", str(60 * 24 * 30)))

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

    RATE_LIMIT_ENABLED = os.getenv("RATE_LIMIT_ENABLED", "true").lower() != "false"


settings = Settings()

if not settings.JWT_SECRET_KEY:
    raise RuntimeError("JWT_SECRET_KEY is missing from .env")
