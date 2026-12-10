import secrets
from fastapi import Header, HTTPException
from poster_engine.config import settings


async def require_session_token(authorization: str | None = Header(default=None)) -> None:
    # Development may run without a token. Packaged mode must always set one.
    if settings.environment == "development" and not settings.token:
        return
    if not settings.token:
        raise HTTPException(status_code=503, detail="Engine session token is not configured")
    expected = f"Bearer {settings.token}"
    if authorization is None or not secrets.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="Unauthorized")
