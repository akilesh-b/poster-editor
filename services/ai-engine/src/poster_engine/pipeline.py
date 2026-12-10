"""Image processing: find text, remove it cleanly, and cut objects out."""

from dataclasses import dataclass

import cv2
import numpy as np
from numpy.typing import NDArray

from poster_engine.imaging import Array, to_hex
from poster_engine.ocr import OcrEngine, TextLine

MAX_GRABCUT_EDGE = 700


@dataclass
class Region:
    line: TextLine
    color: str
    background: str
    # RGBA patch that hides this line, and only this line, when painted on the poster.
    patch_box: tuple[int, int, int, int]
    patch: Array


def analyze(rgb: Array, ocr: OcrEngine) -> list[Region]:
    return extract_lines(rgb, ocr.read(rgb))


def extract_lines(rgb: Array, lines: list[TextLine]) -> list[Region]:
    found = []
    all_ink = np.zeros(rgb.shape[:2], bool)
    removal = np.zeros(rgb.shape[:2], np.uint8)
    for line in lines:
        ink, color, background = text_ink(rgb, line)
        if ink is None:
            continue
        ys, xs = np.nonzero(ink)
        # The OCR box is loose; the visible ink gives the exact position and size.
        x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
        tight = TextLine(line.text, x0, y0, x1 - x0, y1 - y0, line.confidence)
        # Grow the mask to swallow anti-aliased edges and thin outlines.
        grow = max(2, round(tight.height * 0.06))
        px0, py0, px1, py1 = _padded(tight, rgb.shape, grow + 1)
        box = (slice(py0, py1), slice(px0, px1))
        mask = cv2.dilate(ink[box], np.ones((2 * grow + 1, 2 * grow + 1), np.uint8))
        removal[box] |= mask
        all_ink |= ink > 0
        found.append((tight, color, background, box, mask, ink[box] > 0))

    clean = fill(rgb, removal)
    regions = []
    for tight, color, background, box, mask, own_ink in found:
        # Where lines sit close together, never cover a neighbour's letters.
        mask[all_ink[box] & ~own_ink] = 0
        patch_box = (box[1].start, box[0].start, mask.shape[1], mask.shape[0])
        patch = np.dstack([clean[box], mask])
        regions.append(Region(tight, to_hex(color), to_hex(background), patch_box, patch))
    return regions


def mark_text(rgb: Array, ocr: OcrEngine, x: int, y: int, width: int, height: int) -> Region | None:
    """Make one user-marked line editable."""
    x0, y0 = min(x, rgb.shape[1]), min(y, rgb.shape[0])
    x1, y1 = min(rgb.shape[1], x + width), min(rgb.shape[0], y + height)
    if x1 - x0 < 8 or y1 - y0 < 8:
        return None
    text = ocr.read_single(rgb[y0:y1, x0:x1])
    regions = extract_lines(rgb, [TextLine(text, x0, y0, x1 - x0, y1 - y0, 1.0)])
    return regions[0] if regions else None


def text_ink(rgb: Array, line: TextLine) -> tuple[Array | None, NDArray, NDArray]:
    """Full-size 0/255 mask of the glyph pixels, plus text and background colours."""
    x0, y0, x1, y1 = _padded(line, rgb.shape, max(2, line.height // 8))
    crop = rgb[y0:y1, x0:x1].astype(np.float32)
    border = np.concatenate([crop[0], crop[-1], crop[:, 0], crop[:, -1]])
    background = np.median(border, axis=0)
    distance = np.clip(np.linalg.norm(crop - background, axis=2), 0, 255).astype(np.uint8)
    threshold, _ = cv2.threshold(distance, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    local = np.where(distance > max(threshold * 0.8, 24), 255, 0).astype(np.uint8)
    coverage = float((local > 0).mean())
    if not 0.01 < coverage < 0.8:
        return None, background, background
    # Drop ink that mostly lies outside the line's own box, such as a neighbour's descenders.
    count, labels = cv2.connectedComponents(local)
    inside = np.zeros(local.shape, bool)
    inside[line.y - y0 : line.y - y0 + line.height, line.x - x0 : line.x - x0 + line.width] = True
    total = np.bincount(labels.ravel(), minlength=count)
    within = np.bincount(labels[inside], minlength=count)
    local[within[labels] * 2 < total[labels]] = 0
    if not local.any():
        return None, background, background
    core = crop[(local > 0) & (distance >= np.percentile(distance[local > 0], 50))]
    color = np.median(core if len(core) else crop[local > 0], axis=0)
    mask = np.zeros(rgb.shape[:2], np.uint8)
    mask[y0:y1, x0:x1] = local
    return mask, color, background


def fill(rgb: Array, mask: Array) -> Array:
    """Replace masked pixels from their surroundings. Other pixels are never changed."""
    result = rgb.copy()
    _, labels, stats, _ = cv2.connectedComponentsWithStats(
        cv2.dilate(mask, np.ones((15, 15), np.uint8))
    )
    for index, (x, y, w, h, _area) in enumerate(stats):
        if index == 0:
            continue
        x0, y0 = max(0, x - 8), max(0, y - 8)
        x1, y1 = min(rgb.shape[1], x + w + 8), min(rgb.shape[0], y + h + 8)
        box = (slice(y0, y1), slice(x0, x1))
        hole = (mask[box] > 0) & (labels[box] == index)
        ring = (labels[box] == index) & ~(mask[box] > 0)
        smooth = _smooth_background(rgb[box], ring)
        if smooth is not None:
            patch = smooth
        else:
            patch = cv2.inpaint(result[box], hole.astype(np.uint8) * 255, 4, cv2.INPAINT_TELEA)
        result[box][hole] = patch[hole]
    return result


def _smooth_background(rgb: Array, ring: NDArray[np.bool_]) -> Array | None:
    """Rebuild a flat or gently graded background, or None if it isn't one.

    Fits a quadratic surface to the surrounding pixels; poster gradients match it closely,
    with none of the smudging that inpainting leaves.
    """
    ys, xs = np.nonzero(ring)
    if len(ys) < 50:
        return None
    step = max(1, len(ys) // 4000)
    ys, xs = ys[::step], xs[::step]
    h, w = rgb.shape[:2]

    def terms(y: NDArray, x: NDArray) -> NDArray:
        u, v = x / w - 0.5, y / h - 0.5
        return np.stack([np.ones_like(u), u, v, u * u, u * v, v * v], axis=-1)

    samples = rgb[ys, xs].astype(np.float64)
    basis = terms(ys, xs)
    coefficients = np.linalg.lstsq(basis, samples, rcond=None)[0]
    # Ignore stray edge pixels and refit, so a glow or a neighbouring letter can't skew it.
    error = np.abs(basis @ coefficients - samples).max(axis=1)
    good = error <= max(3.0, float(np.percentile(error, 90)))
    coefficients = np.linalg.lstsq(basis[good], samples[good], rcond=None)[0]
    error = np.abs(basis @ coefficients - samples).max(axis=1)
    if float(np.percentile(error, 90)) > 4:
        return None
    yy, xx = np.mgrid[0:h, 0:w]
    surface = np.rint(terms(yy, xx) @ coefficients)
    return np.clip(surface, samples.min(axis=0), samples.max(axis=0)).astype(np.uint8)


def cutout(
    rgb: Array, x: int, y: int, width: int, height: int
) -> tuple[tuple[int, int, int, int], Array, Array] | None:
    """Separate the object inside a rectangle.

    Returns (box, RGBA object, RGBA patch that hides it), or None if no object stands out.
    """
    img_h, img_w = rgb.shape[:2]
    x0, y0 = max(0, x), max(0, y)
    x1, y1 = min(img_w, x + width), min(img_h, y + height)
    if x1 - x0 < 8 or y1 - y0 < 8:
        return None
    # Context around the rectangle is what tells the algorithm the background's colours.
    pad = max(12, int(0.25 * max(x1 - x0, y1 - y0)))
    cx0, cy0 = max(0, x0 - pad), max(0, y0 - pad)
    cx1, cy1 = min(img_w, x1 + pad), min(img_h, y1 + pad)
    context = rgb[cy0:cy1, cx0:cx1].copy()
    scale = min(1.0, MAX_GRABCUT_EDGE / max(context.shape[:2]))
    small = cv2.resize(context, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    rx0, ry0 = round((x0 - cx0) * scale), round((y0 - cy0) * scale)
    rx1 = min(small.shape[1], round((x1 - cx0) * scale))
    ry1 = min(small.shape[0], round((y1 - cy0) * scale))
    if rx1 - rx0 < 4 or ry1 - ry0 < 4:
        return None
    labels = np.full(small.shape[:2], cv2.GC_BGD, np.uint8)
    labels[ry0:ry1, rx0:rx1] = cv2.GC_PR_FGD
    model_bg, model_fg = np.zeros((1, 65)), np.zeros((1, 65))
    cv2.setRNGSeed(1)
    try:
        cv2.grabCut(small, labels, (0, 0, 0, 0), model_bg, model_fg, 5, cv2.GC_INIT_WITH_MASK)
    except cv2.error:
        return None
    found = np.where((labels == cv2.GC_FGD) | (labels == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    found = cv2.morphologyEx(found, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    if (found > 0).mean() < 0.002:
        return None
    size = (context.shape[1], context.shape[0])
    alpha = cv2.GaussianBlur(cv2.resize(found, size, interpolation=cv2.INTER_LINEAR), (3, 3), 0)
    ys, xs = np.nonzero(alpha)
    left, right = cx0 + int(xs.min()), cx0 + int(xs.max()) + 1
    top, bottom = cy0 + int(ys.min()), cy0 + int(ys.max()) + 1

    full_alpha = np.zeros((img_h, img_w), np.uint8)
    full_alpha[cy0:cy1, cx0:cx1] = alpha
    grow = max(3, round(max(right - left, bottom - top) * 0.015))
    kernel = np.ones((2 * grow + 1, 2 * grow + 1), np.uint8)
    hole = cv2.dilate((full_alpha > 0).astype(np.uint8) * 255, kernel)
    bx0, by0 = max(0, left - grow), max(0, top - grow)
    bx1, by1 = min(img_w, right + grow), min(img_h, bottom + grow)
    box = (slice(by0, by1), slice(bx0, bx1))
    cleaned = fill(rgb, hole)
    image = np.dstack([rgb[box], full_alpha[box]])
    return (bx0, by0, bx1 - bx0, by1 - by0), image, np.dstack([cleaned[box], hole[box]])


def _padded(line: TextLine, shape: tuple[int, ...], pad: int) -> tuple[int, int, int, int]:
    return (
        max(0, line.x - pad),
        max(0, line.y - pad),
        min(shape[1], line.x + line.width + pad),
        min(shape[0], line.y + line.height + pad),
    )
