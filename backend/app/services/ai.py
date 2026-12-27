"""One small door to the AI provider (BACKEND.md → "AI providers: start free,
switch later").

The rest of the app calls `generate()` and never knows which provider answers.
Changing provider is a settings change (AI_PROVIDER, AI_MODEL, AI_API_KEY).
Only "gemini" exists today; tests replace `generate` with a fake.
"""

import json
import logging

import httpx

from app.config import settings

log = logging.getLogger("becoming.ai")

GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"


class AIError(Exception):
    """Base class. `reason` is safe to show: never the provider's raw text."""

    reason = "failed"


class AINotConfigured(AIError):
    reason = "not_configured"


class AIResting(AIError):
    """The provider's (free) allowance is used up for now."""

    reason = "resting"


class AIFailed(AIError):
    reason = "failed"


def is_configured() -> bool:
    return bool(settings.AI_API_KEY) and settings.AI_PROVIDER == "gemini"


def _schema(value):
    """JSON-schema-ish dict → Gemini's uppercase type names."""
    if isinstance(value, dict):
        out = {}
        for key, item in value.items():
            if key == "type" and isinstance(item, str):
                out[key] = item.upper()
            else:
                out[key] = _schema(item)
        return out
    if isinstance(value, list):
        return [_schema(item) for item in value]
    return value


async def generate(
    system: str,
    messages: list[dict],
    *,
    schema: dict | None = None,
    model: str | None = None,
    temperature: float = 0.7,
    timeout: float | None = None,
):
    """messages: [{"role": "user"|"assistant", "text": str}].

    Returns a dict when `schema` is given (the model's JSON), else plain text.
    Raises AINotConfigured, AIResting or AIFailed.
    """
    if not is_configured():
        raise AINotConfigured()

    body = {
        "systemInstruction": {"parts": [{"text": system}]},
        "contents": [
            {"role": "model" if m["role"] == "assistant" else "user", "parts": [{"text": m["text"]}]}
            for m in messages
        ],
        "generationConfig": {"temperature": temperature},
    }
    if schema:
        body["generationConfig"]["responseMimeType"] = "application/json"
        body["generationConfig"]["responseSchema"] = _schema(schema)

    url = GEMINI_URL.format(model=model or settings.AI_MODEL)
    try:
        async with httpx.AsyncClient(timeout=timeout or settings.AI_TIMEOUT_SECONDS) as client:
            response = await client.post(url, json=body, headers={"x-goog-api-key": settings.AI_API_KEY})
    except httpx.HTTPError as exc:
        log.warning("AI request failed: %s", type(exc).__name__)
        raise AIFailed() from exc

    if response.status_code == 429:
        raise AIResting()
    if response.status_code == 503:
        # Gemini says "overloaded" with 503; treat it like resting, briefly.
        raise AIResting()
    if response.status_code != 200:
        log.warning("AI provider returned %s", response.status_code)
        raise AIFailed()

    try:
        data = response.json()
        candidate = data["candidates"][0]
        parts = candidate.get("content", {}).get("parts", [])
        text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
    except (ValueError, KeyError, IndexError) as exc:
        log.warning("AI provider sent an unexpected answer")
        raise AIFailed() from exc
    if not text:
        log.warning("AI provider sent no text (finish reason %s)", candidate.get("finishReason"))
        raise AIFailed()

    if schema is None:
        return text
    try:
        parsed = json.loads(text)
    except ValueError as exc:
        log.warning("AI provider sent invalid JSON")
        raise AIFailed() from exc
    if not isinstance(parsed, dict):
        raise AIFailed()
    return parsed
