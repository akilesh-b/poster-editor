import uvicorn
from poster_engine.config import settings


def main() -> None:
    # Deliberately bind to loopback only. Do not change to 0.0.0.0.
    uvicorn.run(
        "poster_engine.api:app",
        host=settings.host,
        port=settings.port,
        log_level="info",
        access_log=False,
    )


if __name__ == "__main__":
    main()
