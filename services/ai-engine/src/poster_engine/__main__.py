import argparse
import threading
import webbrowser

import uvicorn

from poster_engine import __version__
from poster_engine.config import settings


def main() -> None:
    parser = argparse.ArgumentParser(prog="poster-editor", description="Local poster editor")
    parser.add_argument("--port", type=int, default=settings.port)
    parser.add_argument("--no-browser", action="store_true", help="do not open a browser")
    parser.add_argument("--version", action="version", version=__version__)
    args = parser.parse_args()

    url = f"http://127.0.0.1:{args.port}"
    print(f"Poster Editor {__version__} is running at {url}  (Ctrl+C to stop)")
    if not args.no_browser:
        timer = threading.Timer(1.2, webbrowser.open, [url])
        timer.daemon = True
        timer.start()
    # Deliberately loopback only; config.py refuses any other host.
    uvicorn.run(
        "poster_engine.api:app",
        host=settings.host,
        port=args.port,
        log_level="warning",
        access_log=False,
    )


if __name__ == "__main__":
    main()
