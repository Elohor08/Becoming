"""Cloudinary storage for member uploads.

Every upload is stored as an *authenticated* asset: Cloudinary refuses to
serve it to anyone who doesn't have a signed address, and only this server
can sign. The browser never gets that address; it asks our API, which checks
who is asking and then streams the file through (routers/vision.py and
routers/uploads.py). Pictures are "image" files; documents are "raw" files.
Everything lives under the "becoming/" folder.
"""

import base64
import hashlib
import secrets
import time

import httpx
from fastapi import HTTPException, status

from app.config import settings

API = "https://api.cloudinary.com/v1_1"
DELIVERY = "https://res.cloudinary.com"
MAX_BYTES = 10 * 1024 * 1024
FORMATS = {"jpg", "jpeg", "png", "heic", "heif", "webp"}
# Sizes the app asks for. Pictures come back as WebP, which also turns
# iPhone HEIC photos into something every browser can show.
SIZES = {"thumb": "c_limit,w_480/f_webp,q_auto", "full": "c_limit,w_1600/f_webp,q_auto"}
# Documents (evidence such as certificates) are kept as "raw" files: stored
# and returned byte for byte. We decide what a file is from its first bytes,
# never from the name or type the browser claims.
DOCUMENTS = {"pdf": "application/pdf", "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "doc": "application/msword"}


def document_kind(data: bytes) -> str | None:
    """'pdf', 'docx' or 'doc' when the bytes are one, otherwise None."""
    if data.startswith(b"%PDF-"):
        return "pdf"
    if data.startswith(b"PK\x03\x04") and b"word/" in data[:65536]:
        return "docx"
    if data.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        return "doc"
    return None


def configured() -> bool:
    return bool(settings.CLOUDINARY_CLOUD_NAME and settings.CLOUDINARY_API_KEY and settings.CLOUDINARY_API_SECRET)


def _require():
    if not configured():
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Photo uploads aren't set up yet.")


def _sign(params: dict) -> str:
    joined = "&".join(f"{key}={params[key]}" for key in sorted(params))
    return hashlib.sha1((joined + settings.CLOUDINARY_API_SECRET).encode()).hexdigest()


async def upload(data: bytes, folder: str) -> dict:
    """Stores the picture privately; returns Cloudinary's details."""
    _require()
    params = {"folder": f"becoming/{folder}", "timestamp": int(time.time()), "type": "authenticated"}
    form = {**{k: str(v) for k, v in params.items()}, "api_key": settings.CLOUDINARY_API_KEY, "signature": _sign(params)}
    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.post(
            f"{API}/{settings.CLOUDINARY_CLOUD_NAME}/image/upload", data=form, files={"file": ("upload", data)}
        )
    if response.status_code >= 400:
        if response.status_code < 500:
            raise HTTPException(status_code=422, detail="That file isn't a picture we can use. Try a JPG, PNG or HEIC.")
        raise HTTPException(status_code=502, detail="We couldn't save your picture just now. Try again in a moment.")
    result = response.json()
    if result.get("format", "").lower() not in FORMATS:
        await destroy(result["public_id"])
        raise HTTPException(status_code=422, detail="That file isn't a picture we can use. Try a JPG, PNG or HEIC.")
    return result


async def upload_public(data: bytes, folder: str) -> dict:
    """Stores a picture anyone can open (share pictures only: the member
    chose to make it public). Returns Cloudinary's details, with secure_url."""
    _require()
    params = {"folder": f"becoming/{folder}", "timestamp": int(time.time())}
    form = {**{k: str(v) for k, v in params.items()}, "api_key": settings.CLOUDINARY_API_KEY, "signature": _sign(params)}
    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.post(f"{API}/{settings.CLOUDINARY_CLOUD_NAME}/image/upload", data=form, files={"file": ("share.png", data)})
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="We couldn't save your share picture just now. Try again in a moment.")
    return response.json()


async def upload_document(data: bytes, folder: str, kind: str) -> dict:
    """Stores a checked document privately; returns Cloudinary's details."""
    _require()
    params = {
        "folder": f"becoming/{folder}",
        "public_id": f"{secrets.token_hex(10)}.{kind}",
        "timestamp": int(time.time()),
        "type": "authenticated",
    }
    form = {**{k: str(v) for k, v in params.items()}, "api_key": settings.CLOUDINARY_API_KEY, "signature": _sign(params)}
    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.post(
            f"{API}/{settings.CLOUDINARY_CLOUD_NAME}/raw/upload", data=form, files={"file": (f"evidence.{kind}", data)}
        )
    if response.status_code >= 400:
        raise HTTPException(status_code=502, detail="We couldn't save your file just now. Try again in a moment.")
    return response.json()


async def destroy(public_id: str, resource: str = "image", kind: str = "authenticated") -> None:
    """Removes a file from Cloudinary. Quietly ignores failures: the
    database record is what the app relies on."""
    if not configured():
        return
    params = {"public_id": public_id, "timestamp": int(time.time()), "type": kind}
    form = {**{k: str(v) for k, v in params.items()}, "api_key": settings.CLOUDINARY_API_KEY, "signature": _sign(params)}
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            await client.post(f"{API}/{settings.CLOUDINARY_CLOUD_NAME}/{resource}/destroy", data=form)
    except httpx.HTTPError:
        pass


def _signature(to_sign: str) -> str:
    digest = hashlib.sha1((to_sign + settings.CLOUDINARY_API_SECRET).encode()).digest()
    return base64.urlsafe_b64encode(digest)[:8].decode()


async def fetch_document(public_id: str) -> tuple[bytes, str]:
    """Documents come through Cloudinary's signed private download, which
    only this server can make (it needs the secret)."""
    _require()
    params = {"public_id": public_id, "timestamp": int(time.time()), "type": "authenticated"}
    query = {**params, "api_key": settings.CLOUDINARY_API_KEY, "signature": _sign(params)}
    async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
        response = await client.get(f"{API}/{settings.CLOUDINARY_CLOUD_NAME}/raw/download", params=query)
    if response.status_code != 200:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="We couldn't load that file.")
    return response.content, DOCUMENTS.get(public_id.rsplit(".", 1)[-1], "application/octet-stream")


def signed_url(public_id: str, size: str = "full") -> str:
    transformation = SIZES.get(size, SIZES["full"])
    signature = _signature(f"{transformation}/{public_id}")
    return f"{DELIVERY}/{settings.CLOUDINARY_CLOUD_NAME}/image/authenticated/s--{signature}--/{transformation}/{public_id}"


async def fetch(public_id: str, size: str = "full") -> tuple[bytes, str]:
    _require()
    async with httpx.AsyncClient(timeout=30) as client:
        response = await client.get(signed_url(public_id, size))
    if response.status_code != 200:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="We couldn't load that picture.")
    return response.content, response.headers.get("content-type", "image/webp")
