from fastapi.testclient import TestClient
from poster_engine.api import app

client = TestClient(app)


def test_health_is_available_without_auth() -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_capabilities_available_in_development() -> None:
    response = client.get("/api/v1/capabilities")
    assert response.status_code == 200
    assert "ocr" in response.json()["operations"]


def test_mock_job_contract() -> None:
    response = client.post("/api/v1/jobs/mock", json={"sample_name": "poster-01"})
    assert response.status_code == 200
    assert response.json()["status"] == "accepted"
