import secrets
from urllib.parse import urlsplit

from fastapi import Header, HTTPException, Request

from poster_engine.config import LOOPBACK_HOSTS, settings


def _hostname(netloc: str) -> str | None:
    try:
        return urlsplit(f"//{netloc}").hostname
    except ValueError:
        return None


async def require_local_client(
    request: Request,
    authorization: str | None = Header(default=None),
    x_poster_editor: str | None = Header(default=None),
) -> None:
    """Reject anything that is not our own UI.

    Listening on loopback is not enough: any website open in the user's browser can send
    requests to 127.0.0.1. Three checks stop that:
      * Host must be loopback (defeats DNS rebinding)
      * Origin, when the browser sends one, must be loopback
      * a custom header is required, which forces a CORS preflight that we never approve
    """
    if _hostname(request.headers.get("host", "")) not in LOOPBACK_HOSTS:
        raise HTTPException(status_code=403, detail="Host not allowed")
    origin = request.headers.get("origin")
    if origin and _hostname(urlsplit(origin).netloc) not in LOOPBACK_HOSTS:
        raise HTTPException(status_code=403, detail="Origin not allowed")
    if x_poster_editor != "1":
        raise HTTPException(status_code=403, detail="Missing X-Poster-Editor header")
    if settings.token:
        expected = f"Bearer {settings.token}".encode()
        if not secrets.compare_digest((authorization or "").encode(), expected):
            raise HTTPException(status_code=401, detail="Unauthorized")
