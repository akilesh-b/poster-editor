from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from poster_engine import __version__
from poster_engine.config import settings
from poster_engine.schemas import (
    CapabilitiesResponse,
    HealthResponse,
    MockJobRequest,
    MockJobResponse,
)
from poster_engine.security import require_session_token

API_VERSION = "1.0"
app = FastAPI(
    title="Poster Editor AI Engine",
    version=__version__,
    docs_url="/docs" if settings.environment == "development" else None,
    redoc_url=None,
    openapi_url="/openapi.json" if settings.environment == "development" else None,
)

# Exact origins only. Keep this list aligned with the Tauri origins used by
# supported platforms; never replace it with wildcard CORS in a packaged build.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://127.0.0.1:1420",
        "tauri://localhost",
        "http://tauri.localhost",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="ok", api_version=API_VERSION, engine_version=__version__)


@app.get(
    "/api/v1/capabilities",
    response_model=CapabilitiesResponse,
    dependencies=[Depends(require_session_token)],
)
async def capabilities() -> CapabilitiesResponse:
    return CapabilitiesResponse(
        api_version=API_VERSION,
        devices=["cpu"],
        operations=["ocr", "segmentation", "inpainting", "compose"],
        model_status={
            "ocr": "not-installed",
            "segmentation": "not-installed",
            "inpainting": "not-installed",
        },
    )


@app.post(
    "/api/v1/jobs/mock",
    response_model=MockJobResponse,
    dependencies=[Depends(require_session_token)],
)
async def mock_job(request: MockJobRequest) -> MockJobResponse:
    return MockJobResponse(
        status="accepted",
        message="Contract smoke test only; no image processing was performed.",
        sample_name=request.sample_name,
    )
