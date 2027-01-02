"""Security hardening (Step 60).

- Safety headers on every API response.
- Sign-in alerts: an email when an account signs in on a new kind of device,
  and when someone gets the password wrong several times.
"""

import hashlib
import re
from datetime import datetime, timedelta, timezone

from fastapi import Request

HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin",
}
HSTS = "max-age=31536000; includeSubDomains"

KNOWN_DEVICES = 10  # Remembered per account.
FAILED_LIMIT = 5  # Wrong passwords in FAILED_WINDOW before the member is told.
FAILED_WINDOW = timedelta(minutes=15)
FAILED_ALERT_EVERY = timedelta(hours=24)


async def add_headers(request: Request, call_next):
    response = await call_next(request)
    for name, value in HEADERS.items():
        response.headers.setdefault(name, value)
    secure = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    if secure:
        response.headers.setdefault("Strict-Transport-Security", HSTS)
    # Private answers shouldn't sit in shared caches or the browser's disk cache.
    if request.url.path.startswith(("/auth", "/api")) and not request.url.path.startswith("/api/m/"):
        response.headers.setdefault("Cache-Control", "no-store")
    return response


def device_name(user_agent: str | None) -> str:
    """"Chrome on Windows": enough to recognise a device, nothing more."""
    ua = user_agent or ""
    browser = "a browser"
    for pattern, name in (
        (r"Edg/", "Edge"),
        (r"OPR/|Opera", "Opera"),
        (r"SamsungBrowser", "Samsung Internet"),
        (r"Firefox/|FxiOS", "Firefox"),
        (r"Chrome/|CriOS", "Chrome"),
        (r"Safari/", "Safari"),
    ):
        if re.search(pattern, ua):
            browser = name
            break
    system = "an unknown device"
    for pattern, name in (
        (r"iPhone|iPad|iPod", "iPhone or iPad"),
        (r"Android", "Android"),
        (r"Windows", "Windows"),
        (r"Mac OS X|Macintosh", "Mac"),
        (r"CrOS", "Chromebook"),
        (r"Linux", "Linux"),
    ):
        if re.search(pattern, ua):
            system = name
            break
    return f"{browser} on {system}"


def device_key(user_agent: str | None) -> str:
    return hashlib.sha256(device_name(user_agent).encode()).hexdigest()[:16]


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def seen_device(user: dict, user_agent: str | None, now: datetime) -> tuple[list[dict], bool]:
    """The account's remembered devices after this sign-in, and whether to
    send a "new sign-in" email (never for the first device we remember)."""
    key = device_key(user_agent)
    devices = [d for d in user.get("known_devices") or [] if d.get("key") != key]
    known = any(d.get("key") == key for d in user.get("known_devices") or [])
    alert = bool(user.get("known_devices")) and not known
    devices = [{"key": key, "name": device_name(user_agent), "last_seen": now}, *devices][:KNOWN_DEVICES]
    return devices, alert


def failed_attempt(user: dict, now: datetime) -> tuple[dict, bool]:
    """Changes to save after a wrong password, and whether to warn the member."""
    since = _aware(user.get("failed_login_since"))
    count = user.get("failed_login_count", 0)
    if not since or now - since > FAILED_WINDOW:
        since, count = now, 0
    count += 1
    last_alert = _aware(user.get("failed_alert_at"))
    alert = count >= FAILED_LIMIT and (not last_alert or now - last_alert > FAILED_ALERT_EVERY)
    changes = {"failed_login_since": since, "failed_login_count": count}
    if alert:
        changes["failed_alert_at"] = now
    return changes, alert
