from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: Literal["ok"]
    api_version: str
    engine_version: str


class CapabilitiesResponse(BaseModel):
    api_version: str
    devices: list[str]
    operations: list[str]
    model_status: dict[str, str]


class Box(BaseModel):
    x: int
    y: int
    width: int
    height: int


class Patch(BaseModel):
    box: Box
    image: str


class TextRegion(BaseModel):
    text: str
    box: Box
    confidence: float
    color: str
    background: str
    # Transparent PNG that erases this line, and only this line, from the poster.
    patch: Patch


class AnalyzeResponse(BaseModel):
    width: int
    height: int
    texts: list[TextRegion]
    warnings: list[str]


class CutoutResponse(BaseModel):
    box: Box
    # Transparent PNG of the object, and a patch that erases it from the poster (same box).
    image: str
    background: str
