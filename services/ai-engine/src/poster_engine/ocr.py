"""OCR behind a small interface, so another model can replace Tesseract later."""

import csv
import io
import shutil
import subprocess
from dataclasses import dataclass
from typing import Protocol

import cv2

from poster_engine.config import settings
from poster_engine.imaging import Array, to_png


@dataclass
class TextLine:
    text: str
    x: int
    y: int
    width: int
    height: int
    confidence: float  # 0..1


class OcrUnavailable(RuntimeError):
    pass


class OcrEngine(Protocol):
    def available(self) -> bool: ...
    def read(self, rgb: Array) -> list[TextLine]: ...
    def read_single(self, rgb: Array) -> str: ...


@dataclass
class _Word:
    text: str
    x: int
    y: int
    w: int
    h: int
    conf: float


class TesseractOcr:
    MIN_CONFIDENCE = 55.0
    WORKING_EDGE = 2000

    def available(self) -> bool:
        return shutil.which("tesseract") is not None

    def read(self, rgb: Array) -> list[TextLine]:
        if not self.available():
            raise OcrUnavailable("Tesseract is not installed, so text cannot be detected.")
        # Small text reads far better after upscaling; huge images gain nothing but time.
        scale = min(3.0, self.WORKING_EDGE / max(rgb.shape[:2]))
        interp = cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA
        work = cv2.resize(rgb, None, fx=scale, fy=scale, interpolation=interp)
        gray = cv2.cvtColor(work, cv2.COLOR_RGB2GRAY)

        # Light-on-dark text is often missed, so read the negative too, and use both the
        # sparse (11) and automatic (3) layout modes. The most confident reading wins.
        # A reduced copy catches oversized headlines, which Tesseract mistakes for pictures.
        found: list[TextLine] = []
        reduced = cv2.resize(gray, None, fx=0.35, fy=0.35, interpolation=cv2.INTER_AREA)
        for image, mode, factor in (
            (gray, 11, 1.0),
            (255 - gray, 11, 1.0),
            (gray, 3, 1.0),
            (reduced, 11, 0.35),
            (255 - reduced, 11, 0.35),
        ):
            for line in self._lines(cv2.cvtColor(image, cv2.COLOR_GRAY2RGB), mode):
                line.x, line.y = round(line.x / factor), round(line.y / factor)
                line.width, line.height = round(line.width / factor), round(line.height / factor)
                found.append(line)
        found.sort(key=lambda line: line.confidence * len(line.text), reverse=True)
        kept: list[TextLine] = []
        for line in found:
            if not any(_overlaps(line, other) for other in kept):
                kept.append(line)

        height, width = rgb.shape[:2]
        result = []
        for line in kept:
            x0, y0 = max(0, round(line.x / scale)), max(0, round(line.y / scale))
            x1 = min(width, round((line.x + line.width) / scale))
            y1 = min(height, round((line.y + line.height) / scale))
            if x1 - x0 >= 4 and y1 - y0 >= 6:
                result.append(TextLine(line.text, x0, y0, x1 - x0, y1 - y0, line.confidence))
        return sorted(result, key=lambda line: (line.y, line.x))

    def read_single(self, rgb: Array) -> str:
        """Read a crop the user says holds one line of text. Empty string if unreadable."""
        if not self.available():
            return ""
        scale = 60 / rgb.shape[0]  # Tesseract is most reliable on letters of about this size
        interp = cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA
        work = cv2.resize(rgb, None, fx=scale, fy=scale, interpolation=interp)
        gray = cv2.cvtColor(work, cv2.COLOR_RGB2GRAY)
        best = TextLine("", 0, 0, 0, 0, 0.0)
        for image in (gray, 255 - gray):
            padded = cv2.copyMakeBorder(image, 20, 20, 20, 20, cv2.BORDER_REPLICATE)
            try:
                lines = self._lines(cv2.cvtColor(padded, cv2.COLOR_GRAY2RGB), 7)
            except OcrUnavailable:
                return ""
            for line in lines:
                if line.confidence * len(line.text) > best.confidence * len(best.text):
                    best = line
        return best.text

    def _lines(self, image: Array, mode: int) -> list[TextLine]:
        try:
            # Fixed argument list and stdin input: nothing user-controlled reaches a shell.
            run = subprocess.run(
                ["tesseract", "stdin", "stdout", "--dpi", "150", "--psm", str(mode), "tsv"],
                input=to_png(image),
                capture_output=True,
                timeout=settings.ocr_timeout_seconds,
                check=True,
            )
        except subprocess.TimeoutExpired as exc:
            raise OcrUnavailable("Text detection took too long and was stopped.") from exc
        except (subprocess.CalledProcessError, OSError) as exc:
            raise OcrUnavailable("Text detection failed to run.") from exc
        return parse_tsv(run.stdout.decode("utf-8", "replace"), self.MIN_CONFIDENCE)


def parse_tsv(tsv: str, min_confidence: float) -> list[TextLine]:
    lines: dict[tuple[str, ...], list[_Word]] = {}
    for row in csv.DictReader(io.StringIO(tsv), delimiter="\t", quoting=csv.QUOTE_NONE):
        text = (row.get("text") or "").strip()
        if row.get("level") != "5" or not text or float(row["conf"]) < min_confidence:
            continue
        key = (row["block_num"], row["par_num"], row["line_num"])
        size = (int(row["left"]), int(row["top"]), int(row["width"]), int(row["height"]))
        lines.setdefault(key, []).append(_Word(text, *size, float(row["conf"])))

    result = []
    for words in lines.values():
        words.sort(key=lambda w: w.x)
        group = [words[0]]
        for word in words[1:]:
            gap = word.x - (group[-1].x + group[-1].w)
            if gap > 1.8 * max(word.h, group[-1].h):  # separate columns
                result.append(_merge(group))
                group = []
            group.append(word)
        result.append(_merge(group))
    return [line for line in result if _plausible(line)]


def _merge(words: list[_Word]) -> TextLine:
    x0, y0 = min(w.x for w in words), min(w.y for w in words)
    x1, y1 = max(w.x + w.w for w in words), max(w.y + w.h for w in words)
    confidence = sum(w.conf for w in words) / len(words) / 100
    text = " ".join(w.text for w in words)
    return TextLine(text, x0, y0, x1 - x0, y1 - y0, round(min(1.0, confidence), 3))


def _plausible(line: TextLine) -> bool:
    """Drop the noise OCR invents inside photos and decorations."""
    letters = sum(c.isalnum() for c in line.text)
    if letters == 0 or letters / len(line.text) < 0.5:
        return False
    if letters <= 2 and line.confidence < 0.85:
        return False
    if len(line.text) > 2 and line.height > line.width * 1.5:
        return False
    return True


def _overlaps(a: TextLine, b: TextLine) -> bool:
    w = min(a.x + a.width, b.x + b.width) - max(a.x, b.x)
    h = min(a.y + a.height, b.y + b.height) - max(a.y, b.y)
    if w <= 0 or h <= 0:
        return False
    return w * h > 0.25 * min(a.width * a.height, b.width * b.height)
