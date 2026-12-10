import base64
import io
import shutil
import struct
import zlib

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydantic import ValidationError

from poster_engine import api
from poster_engine.config import Settings, settings
from poster_engine.imaging import ImageError, decode_image
from poster_engine.ocr import OcrUnavailable, TextLine, parse_tsv
from poster_engine.pipeline import extract_lines, fill

client = TestClient(api.app, base_url="http://127.0.0.1:8765", headers={"X-Poster-Editor": "1"})
needs_tesseract = pytest.mark.skipif(
    shutil.which("tesseract") is None, reason="tesseract not installed"
)


def png(array: np.ndarray) -> bytes:
    buffer = io.BytesIO()
    Image.fromarray(array).save(buffer, "PNG")
    return buffer.getvalue()


def from_url(url: str) -> np.ndarray:
    return np.array(Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))))


def poster() -> np.ndarray:
    image = np.full((600, 800, 3), (20, 30, 90), np.uint8)
    cv2.putText(image, "SUMMER SALE", (80, 150), cv2.FONT_HERSHEY_DUPLEX, 3, (255, 230, 0), 7)
    cv2.circle(image, (400, 420), 90, (220, 40, 40), -1)
    return image


def apply_patch(image: np.ndarray, patch: dict) -> np.ndarray:
    rgba, box = from_url(patch["image"]), patch["box"]
    result = image.copy()
    area = result[box["y"] : box["y"] + box["height"], box["x"] : box["x"] + box["width"]]
    area[rgba[..., 3] > 0] = rgba[..., :3][rgba[..., 3] > 0]
    return result


class FakeOcr:
    def available(self) -> bool:
        return True

    def read(self, rgb: np.ndarray) -> list[TextLine]:
        return [TextLine("SUMMER SALE", 75, 75, 650, 85, 0.9)]

    def read_single(self, rgb: np.ndarray) -> str:
        return "SUMMER SALE"


class BrokenOcr:
    def available(self) -> bool:
        return False

    def read(self, rgb: np.ndarray) -> list[TextLine]:
        raise OcrUnavailable("Tesseract is not installed, so text cannot be detected.")

    def read_single(self, rgb: np.ndarray) -> str:
        return ""


def test_health_needs_no_header() -> None:
    assert TestClient(api.app).get("/health").json()["status"] == "ok"


@pytest.mark.parametrize(
    "headers",
    [
        {"X-Poster-Editor": ""},
        {"Origin": "https://evil.example"},
        {"Origin": "null"},
        {"Origin": "http://127.0.0.1.evil.example"},
        {"Host": "evil.example"},
    ],
)
def test_foreign_requests_are_rejected(headers: dict[str, str]) -> None:
    response = client.post("/api/v1/analyze", content=png(poster()), headers=headers)
    assert response.status_code == 403


def test_token_is_enforced_when_set(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "token", "secret")
    path = "/api/v1/capabilities"
    assert client.get(path).status_code == 401
    ok = client.get(path, headers={"Authorization": "Bearer secret"})
    assert ok.status_code == 200


def test_non_loopback_host_is_refused() -> None:
    with pytest.raises(ValidationError):
        Settings(host="0.0.0.0")


def test_non_image_is_rejected() -> None:
    response = client.post("/api/v1/analyze", content=b"<svg onload=alert(1)>")
    assert response.status_code == 422


def test_oversized_upload_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "max_upload_bytes", 100)
    assert client.post("/api/v1/analyze", content=png(poster())).status_code == 413


def test_decompression_bomb_is_rejected_from_its_header() -> None:
    def chunk(kind: bytes, body: bytes) -> bytes:
        crc = struct.pack(">I", zlib.crc32(kind + body))
        return struct.pack(">I", len(body)) + kind + body + crc

    header = struct.pack(">IIBBBBB", 60000, 60000, 8, 2, 0, 0, 0)
    bomb = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", b"") + chunk(b"IEND", b"")
    with pytest.raises(ImageError):
        decode_image(bomb)


def test_transparency_is_flattened_onto_white() -> None:
    assert decode_image(png(np.zeros((4, 4, 4), np.uint8))).min() == 255


def test_analyze_finds_colours_and_removes_only_the_text(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(api, "ocr", FakeOcr())
    body = client.post("/api/v1/analyze", content=png(poster())).json()
    assert (body["width"], body["height"]) == (800, 600)
    (text,) = body["texts"]
    rgb = [int(text["color"][i : i + 2], 16) for i in (1, 3, 5)]
    assert np.abs(np.array(rgb) - [255, 230, 0]).max() < 12
    result = apply_patch(poster(), text["patch"])
    assert np.abs(result[60:200].astype(int) - [20, 30, 90]).max() < 6  # text gone
    assert np.array_equal(result[220:], poster()[220:])  # everything else identical


def test_missing_ocr_is_a_warning_not_a_failure(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(api, "ocr", BrokenOcr())
    response = client.post("/api/v1/analyze", content=png(poster()))
    assert response.status_code == 200
    assert "Tesseract" in response.json()["warnings"][0]


@needs_tesseract
def test_real_ocr_reads_a_headline() -> None:
    body = client.post("/api/v1/analyze", content=png(poster())).json()
    assert "SUMMER" in " ".join(t["text"] for t in body["texts"])


def test_cutout_separates_the_object() -> None:
    params = {"x": 290, "y": 310, "width": 220, "height": 220}
    body = client.post("/api/v1/cutout", params=params, content=png(poster())).json()
    image, box = from_url(body["image"]), body["box"]
    alpha = image[..., 3]
    assert image.shape[:2] == (box["height"], box["width"])
    assert alpha[420 - box["y"], 400 - box["x"]] == 255
    assert alpha[0, 0] == 0
    result = apply_patch(poster(), {"box": box, "image": body["background"]})
    assert np.abs(result[250:].astype(int) - [20, 30, 90]).max() < 6


def test_marked_text_becomes_editable(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(api, "ocr", FakeOcr())
    params = {"x": 70, "y": 70, "width": 660, "height": 100}
    body = client.post("/api/v1/text", params=params, content=png(poster())).json()
    assert body["text"] == "SUMMER SALE"
    result = apply_patch(poster(), body["patch"])
    assert np.abs(result[60:200].astype(int) - [20, 30, 90]).max() < 6


def test_marking_an_empty_area_is_explained() -> None:
    params = {"x": 10, "y": 250, "width": 100, "height": 40}
    response = client.post("/api/v1/text", params=params, content=png(poster()))
    assert response.status_code == 422


@pytest.mark.parametrize("x,y,width,height", [(5000, 5000, 50, 50), (0, 0, 800, 600)])
def test_cutout_edge_rectangles_do_not_crash(x: int, y: int, width: int, height: int) -> None:
    params = {"x": x, "y": y, "width": width, "height": height}
    response = client.post("/api/v1/cutout", params=params, content=png(poster()))
    assert response.status_code in (200, 422)


def test_fill_only_touches_the_mask() -> None:
    rng = np.random.default_rng(0)
    image = rng.integers(0, 255, (100, 100, 3), np.uint8)
    mask = np.zeros((100, 100), np.uint8)
    mask[40:60, 40:60] = 255
    assert np.array_equal(fill(image, mask)[mask == 0], image[mask == 0])


def test_tsv_columns_split_and_noise_drops() -> None:
    header = "level page_num block_num par_num line_num word_num left top width height conf text"
    rows = ["5 1 1 1 1 1 0 0 50 20 95 Left", "5 1 1 1 1 2 400 0 50 20 95 Right"]
    rows += ["5 1 2 1 1 1 0 90 9 9 90 ~~", "5 1 3 1 1 1 0 150 50 20 10 Unsure"]
    tsv = "\n".join("\t".join(row.split(" ")) for row in [header, *rows])
    assert [line.text for line in parse_tsv(tsv, 55)] == ["Left", "Right"]


def test_editing_one_line_leaves_a_tightly_stacked_neighbour_alone() -> None:
    image = np.full((200, 400, 3), 255, np.uint8)
    for x in range(50, 350, 40):
        image[20:80, x : x + 12] = 0  # line one...
    image[20:93, 50:62] = 0  # ...with a descender that just reaches line two
    for x in range(100, 350, 40):
        image[90:150, x : x + 12] = 0
    lines = [TextLine("one", 50, 20, 300, 60, 0.9), TextLine("two", 50, 90, 300, 60, 0.9)]
    one, two = extract_lines(image, lines)
    assert two.line.x == 100 and two.line.y == 90  # sized without the descender
    x, y, w, h = two.patch_box
    covered = np.zeros((200, 400), np.uint8)
    covered[y : y + h, x : x + w] = two.patch[..., 3]
    assert not covered[20:93, 50:62].any()


def test_gradient_is_rebuilt_without_a_ghost() -> None:
    ramp = np.linspace(40, 200, 300)
    gradient = np.rint(np.stack([np.tile(ramp, (200, 1))] * 3, axis=-1)).astype(np.uint8)
    mask = np.zeros((200, 300), np.uint8)
    mask[80:120, 60:240] = 255
    damaged = gradient.copy()
    damaged[mask > 0] = 255
    assert np.abs(fill(damaged, mask).astype(int) - gradient).max() <= 3
