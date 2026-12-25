"""Sends email through Resend, or prints it to the log when no key is set."""

import html
import logging

import httpx

from app.config import settings

logger = logging.getLogger("becoming.email")

RESEND_URL = "https://api.resend.com/emails"


async def send_email(to: str, subject: str, text: str, html_body: str) -> bool:
    if not settings.EMAIL_API_KEY:
        # Development mode: show the email in the server output.
        print(f"\n--- EMAIL (not sent: no EMAIL_API_KEY) ---\nTo: {to}\nSubject: {subject}\n\n{text}\n---\n", flush=True)
        return True

    try:
        async with httpx.AsyncClient(timeout=10) as client:
            response = await client.post(
                RESEND_URL,
                headers={"Authorization": f"Bearer {settings.EMAIL_API_KEY}"},
                json={
                    "from": settings.EMAIL_FROM,
                    "to": [to],
                    "subject": subject,
                    "text": text,
                    "html": html_body,
                },
            )
        if response.status_code >= 400:
            logger.error("Resend refused an email (%s): %s", response.status_code, response.text[:300])
            return False
        return True
    except httpx.HTTPError as error:
        logger.error("Could not reach Resend: %s", error)
        return False


def _layout(heading: str, paragraphs: list[str], button_label: str, link: str, footer: str) -> str:
    body = "".join(
        f'<p style="margin:0 0 14px;font-size:15px;line-height:1.5;color:#4A4656">{p}</p>' for p in paragraphs
    )
    return f"""<!doctype html><html><body style="margin:0;background:#FFF7EE;font-family:Figtree,Arial,sans-serif">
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
    return await send_email(to, "Confirm your email for Becoming", text, page)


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
    return await send_email(to, "Reset your Becoming password", text, page)
