from typing import Literal
from pydantic import BaseModel, Field


class HealthResponse(BaseModel):
    status: Literal["ok"]
    api_version: str
    engine_version: str


class CapabilitiesResponse(BaseModel):
    api_version: str
    devices: list[str]
    operations: list[str]
    model_status: dict[str, str]


class MockJobRequest(BaseModel):
    sample_name: str = Field(default="sample-poster", min_length=1, max_length=100)


class MockJobResponse(BaseModel):
    status: Literal["accepted"]
    message: str
    sample_name: str
