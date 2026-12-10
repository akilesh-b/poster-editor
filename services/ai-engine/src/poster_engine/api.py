from collections.abc import Awaitable, Callable
from pathlib import Path

import anyio
from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool

from poster_engine import __version__
from poster_engine.config import settings
from poster_engine.imaging import Array, ImageError, decode_image, to_data_url
from poster_engine.ocr import OcrEngine, OcrUnavailable, TesseractOcr
from poster_engine.pipeline import Region, analyze, cutout, mark_text
from poster_engine.schemas import (
    AnalyzeResponse,
    Box,
    CapabilitiesResponse,
    CutoutResponse,
    HealthResponse,
    Patch,
    TextRegion,
)
from poster_engine.security import require_local_client

API_VERSION = "1.0"
STATIC_DIR = Path(__file__).parent / "static"
CSP = (
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
    "font-src 'self' data:; connect-src 'self' data: blob:; object-src 'none'; "
    "base-uri 'none'; frame-ancestors 'none'"
)

app = FastAPI(title="Poster Editor", version=__version__, docs_url=None, redoc_url=None)
ocr: OcrEngine = TesseractOcr()
# Image work is heavy; running one job at a time keeps memory use predictable.
_one_job = anyio.Semaphore(1)


@app.middleware("http")
async def security_headers(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = CSP
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


async def read_image(request: Request) -> Array:
    """Read the request body as an image, stopping as soon as it exceeds the size limit."""
    data = bytearray()
    async for chunk in request.stream():
        data += chunk
        if len(data) > settings.max_upload_bytes:
            limit = settings.max_upload_bytes // (1024 * 1024)
            raise HTTPException(status_code=413, detail=f"File is larger than {limit} MB.")
    try:
        return await run_in_threadpool(decode_image, bytes(data))
    except ImageError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="ok", api_version=API_VERSION, engine_version=__version__)


@app.get(
    "/api/v1/capabilities",
    response_model=CapabilitiesResponse,
    dependencies=[Depends(require_local_client)],
)
async def capabilities() -> CapabilitiesResponse:
    ready = ocr.available()
    return CapabilitiesResponse(
        api_version=API_VERSION,
        devices=["cpu"],
        operations=(["ocr"] if ready else []) + ["segmentation", "inpainting"],
        model_status={
            "ocr": "tesseract" if ready else "not-installed",
            "segmentation": "opencv-grabcut",
            "inpainting": "opencv-telea",
        },
    )


@app.post(
    "/api/v1/analyze",
    response_model=AnalyzeResponse,
    dependencies=[Depends(require_local_client)],
)
async def analyze_poster(request: Request) -> AnalyzeResponse:
    """Body: raw PNG, JPEG or WebP bytes."""
    async with _one_job:
        rgb = await read_image(request)
        return await run_in_threadpool(_analyze, rgb)


def _analyze(rgb: Array) -> AnalyzeResponse:
    height, width = rgb.shape[:2]
    try:
        regions = analyze(rgb, ocr)
        warnings = [] if regions else ["No text was found. Use Mark text to pick it out yourself."]
    except OcrUnavailable as exc:
        regions, warnings = [], [str(exc)]
    return AnalyzeResponse(
        width=width, height=height, texts=[_text_region(r) for r in regions], warnings=warnings
    )


def _text_region(region: Region) -> TextRegion:
    line = region.line
    x, y, width, height = region.patch_box
    return TextRegion(
        text=line.text,
        box=Box(x=line.x, y=line.y, width=line.width, height=line.height),
        confidence=line.confidence,
        color=region.color,
        background=region.background,
        patch=Patch(box=Box(x=x, y=y, width=width, height=height), image=to_data_url(region.patch)),
    )


@app.post(
    "/api/v1/text",
    response_model=TextRegion,
    dependencies=[Depends(require_local_client)],
)
async def mark_text_line(
    request: Request,
    x: int = Query(ge=0),
    y: int = Query(ge=0),
    width: int = Query(ge=8),
    height: int = Query(ge=8),
) -> TextRegion:
    """Body: raw image bytes. The query gives a rectangle around one line of text."""
    async with _one_job:
        rgb = await read_image(request)
        result = await run_in_threadpool(mark_text, rgb, ocr, x, y, width, height)
    if result is None:
        raise HTTPException(
            status_code=422, detail="No text stood out there. Draw a box just around one line."
        )
    return _text_region(result)


@app.post(
    "/api/v1/cutout",
    response_model=CutoutResponse,
    dependencies=[Depends(require_local_client)],
)
async def cutout_object(
    request: Request,
    x: int = Query(ge=0),
    y: int = Query(ge=0),
    width: int = Query(ge=8),
    height: int = Query(ge=8),
) -> CutoutResponse:
    """Body: raw image bytes. The query gives the rectangle around the object."""
    async with _one_job:
        rgb = await read_image(request)
        result = await run_in_threadpool(cutout, rgb, x, y, width, height)
    if result is None:
        raise HTTPException(
            status_code=422, detail="No object stood out there. Draw a box just around it."
        )
    (bx, by, bw, bh), image, background = result
    return CutoutResponse(
        box=Box(x=bx, y=by, width=bw, height=bh),
        image=to_data_url(image),
        background=to_data_url(background),
    )


if STATIC_DIR.is_dir():
    app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="ui")
