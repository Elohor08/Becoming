"""Sends email through Brevo or Resend (EMAIL_PROVIDER), or prints it to the
log when no provider is set up."""

import html
import logging
import re

import httpx

from app.config import settings

logger = logging.getLogger("becoming.email")

RESEND_URL = "https://api.resend.com/emails"
BREVO_URL = "https://api.brevo.com/v3/smtp/email"


# Made-up addresses used in testing. Sending to them only bounces, and
# bounces hurt how much email providers trust our sender address.
RESERVED_DOMAINS = ("example.com", "example.org", "example.net")
RESERVED_ENDINGS = (".test", ".example", ".invalid", ".localhost")


def is_reserved(address: str) -> bool:
    domain = address.rsplit("@", 1)[-1].lower()
    return domain in RESERVED_DOMAINS or domain.endswith(RESERVED_ENDINGS)


def _is_local() -> bool:
    return "localhost" in settings.FRONTEND_URL or "127.0.0.1" in settings.FRONTEND_URL


def _request(to: str, subject: str, text: str, html_body: str) -> tuple[str, str, dict, dict] | None:
    """(service name, url, headers, body) for the configured provider."""
    if settings.EMAIL_PROVIDER == "brevo" and settings.BREVO_API_KEY and settings.EMAIL_FROM_ADDRESS:
        return (
            "Brevo",
            BREVO_URL,
            {"api-key": settings.BREVO_API_KEY, "accept": "application/json"},
            {
                "sender": {"name": settings.EMAIL_FROM_NAME, "email": settings.EMAIL_FROM_ADDRESS},
                "to": [{"email": to}],
                "subject": subject,
                "textContent": text,
                "htmlContent": html_body,
            },
        )
    if settings.EMAIL_PROVIDER == "resend" and settings.EMAIL_API_KEY:
        return (
            "Resend",
            RESEND_URL,
            {"Authorization": f"Bearer {settings.EMAIL_API_KEY}"},
            {"from": settings.EMAIL_FROM, "to": [to], "subject": subject, "text": text, "html": html_body},
        )
    return None


async def send_email(to: str, subject: str, text: str, html_body: str, link: str | None = None) -> bool:
    """True when the email was handed to the provider."""
    request = _request(to, subject, text, html_body)
    if request is None or is_reserved(to):
        # Development mode: show the email in the server output.
        reason = "test address" if request else "no email service set up"
        print(f"\n--- EMAIL (not sent: {reason}) ---\nTo: {to}\nSubject: {subject}\n\n{text}\n---\n", flush=True)
        return True

    name, url, headers, body = request
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.post(url, headers=headers, json=body)
        if response.status_code < 400:
            return True
        logger.error("%s refused an email (%s): %s", name, response.status_code, response.text[:300])
    except httpx.HTTPError as error:
        logger.error("Could not reach %s: %s", name, error)

    if link and _is_local():
        # Only on a developer's own computer, so testing never gets stuck.
        print(f"\n--- EMAIL NOT SENT. Link for {to}: ---\n{link}\n---\n", flush=True)
    return False


def _layout(heading: str, paragraphs: list[str], button_label: str, link: str, footer: str) -> str:
    body = "".join(
        f'<p style="margin:0 0 14px;font-size:15px;line-height:1.5;color:#4A4656">{p}</p>' for p in paragraphs
    )
    return f"""<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;background:#FFF7EE;font-family:Figtree,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FFF7EE;padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border:1px solid #F1E6DA;border-radius:20px;padding:32px">
<tr><td>
<p style="margin:0 0 24px;font-size:20px;font-weight:800;color:#14213D;letter-spacing:-0.02em">becoming</p>
<h1 style="margin:0 0 14px;font-size:22px;color:#14213D">{heading}</h1>
{body}
<p style="margin:24px 0"><a href="{html.escape(link)}" style="display:inline-block;background:#14213D;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:22px">{button_label}</a></p>
<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#5B5866">If the button doesn't work, copy this link into your browser:<br><a href="{html.escape(link)}" style="color:#E8553A;word-break:break-all">{html.escape(link)}</a></p>
<p style="margin:16px 0 0;font-size:13px;line-height:1.5;color:#5B5866">{footer}</p>
</td></tr></table></td></tr></table></body></html>"""


async def send_verification_email(to: str, name: str, token: str) -> bool:
    link = f"{settings.FRONTEND_URL}/verify-email?token={token}"
    first = html.escape(name.split()[0]) if name else "there"
    text = (
        f"Hi {first},\n\nWelcome to Becoming. Confirm your email address to activate your account:\n\n{link}\n\n"
        f"This link works for {settings.VERIFY_TOKEN_HOURS} hours. If you didn't create an account, you can ignore this email."
    )
    page = _layout(
        "Confirm your email",
        [f"Hi {first},", "Welcome to Becoming. Confirm your email address to activate your account."],
        "Confirm my email",
        link,
        f"This link works for {settings.VERIFY_TOKEN_HOURS} hours. If you didn't create an account, you can ignore this email.",
    )
    return await send_email(to, "Confirm your email for Becoming", text, page, link=link)


async def send_reset_email(to: str, name: str, token: str) -> bool:
    link = f"{settings.FRONTEND_URL}/reset-password?token={token}"
    first = html.escape(name.split()[0]) if name else "there"
    text = (
        f"Hi {first},\n\nSomeone asked to reset the password for your Becoming account. Choose a new one here:\n\n{link}\n\n"
        f"This link expires in {settings.RESET_TOKEN_MINUTES} minutes. If you didn't ask for this, you can ignore this email; "
        "your password won't change."
    )
    page = _layout(
        "Reset your password",
        [f"Hi {first},", "Someone asked to reset the password for your Becoming account. Choose a new one below."],
        "Choose a new password",
        link,
        f"This link expires in {settings.RESET_TOKEN_MINUTES} minutes. If you didn't ask for this, you can ignore this email; your password won't change.",
    )
    return await send_email(to, "Reset your Becoming password", text, page, link=link)


GUIDE_STEPS = [
    ("Make your first journey", "Who you want to become, with goals and milestones as stops along the way."),
    ("Add small daily habits", "Pick the days, and set a reminder for any time that suits you."),
    ("Open Today every day", "It shows only what to do now. Tick things off as you go."),
    ("Let Becoming AI help", "On any goal, tap \u201cBuild my system\u201d for suggested habits, next steps and dates."),
    ("Put Becoming on your phone", "Open it in your browser and choose \u201cAdd to Home screen\u201d so it opens like an app."),
]


async def send_guide_email(to: str, name: str) -> bool:
    """"How to use Becoming", once, right after someone verifies (Step 54)."""
    guide = f"{settings.FRONTEND_URL}/guide"
    start = f"{settings.FRONTEND_URL}/journeys/new"
    first = html.escape(name.split()[0]) if name else "there"
    steps_text = "\n".join(f"{i}. {title}. {about}" for i, (title, about) in enumerate(GUIDE_STEPS, 1))
    text = (
        f"Hi {first},\n\nYour email is confirmed. Welcome to Becoming! Here's how to start:\n\n{steps_text}\n\n"
        f"Read the full guide: {guide}\nStart your first journey: {start}\n\n"
        "One small step a day is enough. We're glad you're here."
    )
    steps = [
        f'<strong style="color:#14213D">{i}. {html.escape(title)}.</strong> {html.escape(about)}'
        for i, (title, about) in enumerate(GUIDE_STEPS, 1)
    ]
    page = _layout(
        "Welcome to Becoming",
        [f"Hi {first},", "Your email is confirmed. Here's how to start, in five small steps:", *steps],
        "Read the full guide",
        guide,
        f'Ready now? <a href="{html.escape(start)}" style="color:#E8553A;font-weight:600">Start your first journey</a>. '
        "One small step a day is enough. We're glad you're here.",
    )
    return await send_email(to, "Welcome to Becoming: here's how to start", text, page)


# Step 67: the guide for members who joined before Step 54. Admins can
# reword it in Admin -> Engagement; this is the wording until they do.
EARLIER_GUIDE = {
    "subject": "A quick guide to getting the most out of Becoming",
    "heading": "Getting the most out of Becoming",
    "message": "Hi {name},\n\nThanks for being one of the first people on Becoming. Here's a quick guide to getting the most out of it, in five small steps:\n\n"
    + "\n\n".join(f"{i}. {title}. {about}" for i, (title, about) in enumerate(GUIDE_STEPS, 1))
    + "\n\nOne small step a day is enough. We're glad you're here.",
}
NUMBERED = re.compile(r"^(\d{1,2}\.\s[^.\n]{1,80}\.)(.*)$", re.S)


def guide_letter(name: str, letter: dict) -> tuple[str, str, str]:
    """Subject, plain text and email page for an edited guide. The message is
    plain words: a blank line starts a new paragraph and {name} becomes the
    member's first name. "1. Title." at the start of a paragraph is bolded."""
    first = name.split()[0] if name and name.strip() else "there"
    guide = f"{settings.FRONTEND_URL}/guide"
    start = f"{settings.FRONTEND_URL}/journeys/new"
    words = letter["message"].replace("\r\n", "\n").replace("{name}", first)
    blocks = [b.strip() for b in re.split(r"\n\s*\n", words) if b.strip()]
    paragraphs = []
    for block in blocks:
        found = NUMBERED.match(block)
        if found:
            lead, rest = found.groups()
            safe = f'<strong style="color:#14213D">{html.escape(lead)}</strong>{html.escape(rest)}'
        else:
            safe = html.escape(block)
        paragraphs.append(safe.replace("\n", "<br>"))
    text = "\n\n".join(blocks) + f"\n\nRead the full guide: {guide}\nStart a journey: {start}"
    page = _layout(
        html.escape(letter["heading"]),
        paragraphs,
        "Read the full guide",
        guide,
        f'Ready now? <a href="{html.escape(start)}" style="color:#E8553A;font-weight:600">Start a journey</a>.',
    )
    return letter["subject"].replace("{name}", first), text, page


async def send_earlier_guide_email(to: str, name: str, letter: dict) -> bool:
    subject, text, page = guide_letter(name, letter)
    return await send_email(to, subject, text, page)


async def send_new_sign_in_email(to: str, name: str, device: str, when: str) -> bool:
    """Step 60: the account signed in on a device we haven't seen before."""
    reset = f"{settings.FRONTEND_URL}/forgot-password"
    first = html.escape(name.split()[0]) if name else "there"
    text = (
        f"Hi {first},\n\nYour Becoming account was just signed in on {device} ({when}).\n\n"
        "If this was you, there's nothing to do.\n\n"
        f"If it wasn't you, reset your password now: {reset}\n"
        "Then go to Settings → Account and choose \"Log out of all devices\"."
    )
    page = _layout(
        "New sign-in to your account",
        [
            f"Hi {first},",
            f"Your Becoming account was just signed in on <strong style=\"color:#14213D\">{html.escape(device)}</strong> ({html.escape(when)}).",
            "If this was you, there's nothing to do.",
            "If it wasn't you, reset your password now. Then go to Settings → Account and choose \"Log out of all devices\".",
        ],
        "Reset my password",
        reset,
        "We send this to keep your account safe. It isn't a marketing email.",
    )
    return await send_email(to, "New sign-in to your Becoming account", text, page)


async def send_failed_logins_email(to: str, name: str) -> bool:
    """Step 60: several wrong passwords in a short time."""
    reset = f"{settings.FRONTEND_URL}/forgot-password"
    first = html.escape(name.split()[0]) if name else "there"
    text = (
        f"Hi {first},\n\nSomeone tried to sign in to your Becoming account several times with the wrong password.\n\n"
        "If it was you, you can ignore this. If not, your account is still safe, but choosing a new, stronger password is a good idea: "
        f"{reset}"
    )
    page = _layout(
        "Someone tried to sign in",
        [
            f"Hi {first},",
            "Someone tried to sign in to your Becoming account several times with the wrong password.",
            "If it was you, you can ignore this. If not, your account is still safe, but choosing a new, stronger password is a good idea.",
        ],
        "Choose a new password",
        reset,
        "We send this to keep your account safe. It isn't a marketing email.",
    )
    return await send_email(to, "Someone tried to sign in to your Becoming account", text, page)


def mask(address: str) -> str:
    """a***@gmail.com: enough to recognise, not enough to copy."""
    local, _, domain = address.partition("@")
    return f"{local[:1]}***@{domain}" if domain else address


async def send_email_change_email(to: str, name: str, token: str) -> bool:
    """To the NEW address: proves it belongs to the member before it's used."""
    link = f"{settings.FRONTEND_URL}/confirm-email-change?token={token}"
    first = html.escape(name.split()[0]) if name else "there"
    text = (
        f"Hi {first},\n\nYou asked to use this address for your Becoming account. Confirm it here:\n\n{link}\n\n"
        "This link works for 24 hours. Until you confirm, your account keeps its current email. "
        "If you didn't ask for this, you can ignore this email."
    )
    page = _layout(
        "Confirm your new email",
        [f"Hi {first},", "You asked to use this address for your Becoming account. Confirm it below."],
        "Confirm my new email",
        link,
        "This link works for 24 hours. Until you confirm, your account keeps its current email. If you didn't ask for this, you can ignore this email.",
    )
    return await send_email(to, "Confirm your new email for Becoming", text, page, link=link)


async def send_email_change_notice(to: str, name: str, new_email: str, done: bool) -> bool:
    """To the OLD address: a heads-up when a change is asked for, and when it's done."""
    link = f"{settings.FRONTEND_URL}/forgot-password"
    first = html.escape(name.split()[0]) if name else "there"
    masked = html.escape(mask(new_email))
    if done:
        heading, subject = "Your email was changed", "Your Becoming email was changed"
        line = f"Your Becoming account now uses {masked}. You'll sign in with that address from now on, and this address won't get Becoming emails any more."
    else:
        heading, subject = "Someone asked to change your email", "A request to change your Becoming email"
        line = f"Someone asked to move your Becoming account to {masked}. Nothing changes until that address is confirmed."
    warning = "If this wasn't you, reset your password straight away so nobody else can sign in."
    text = f"Hi {first},\n\n{line}\n\n{warning}\n\n{link}"
    page = _layout(heading, [f"Hi {first},", line, warning], "Reset my password", link, "If you made this change, you don't need to do anything.")
    return await send_email(to, subject, text, page)
