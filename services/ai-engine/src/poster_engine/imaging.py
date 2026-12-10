"""Decode untrusted images and turn arrays back into PNG data URLs."""

import base64
import io
import warnings

import cv2
import numpy as np
from numpy.typing import NDArray
from PIL import Image, ImageOps

from poster_engine.config import settings

Array = NDArray[np.uint8]
ALLOWED_FORMATS = ("PNG", "JPEG", "WEBP")


class ImageError(ValueError):
    """The upload is not an image we accept. The message is safe to show to the user."""


def decode_image(data: bytes) -> Array:
    """Decode to an upright RGB array. The format comes from the content, never a filename."""
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", Image.DecompressionBombWarning)
            with Image.open(io.BytesIO(data), formats=ALLOWED_FORMATS) as image:
                width, height = image.size  # header only: check before decoding the pixels
                if width * height > settings.max_pixels:
                    limit = settings.max_pixels // 1_000_000
                    raise ImageError(f"Image is too large. The limit is {limit} megapixels.")
                upright = ImageOps.exif_transpose(image).convert("RGBA")
    except ImageError:
        raise
    except Exception as exc:  # Pillow raises many types on malformed input
        raise ImageError("This file is not a readable PNG, JPEG or WebP image.") from exc
    flat = Image.new("RGBA", upright.size, "white")
    flat.alpha_composite(upright)
    return np.array(flat.convert("RGB"), dtype=np.uint8)


def to_png(array: Array) -> bytes:
    code = cv2.COLOR_RGBA2BGRA if array.shape[2] == 4 else cv2.COLOR_RGB2BGR
    ok, encoded = cv2.imencode(".png", cv2.cvtColor(array, code))
    if not ok:
        raise RuntimeError("PNG encoding failed")
    return encoded.tobytes()


def to_data_url(array: Array) -> str:
    return "data:image/png;base64," + base64.b64encode(to_png(array)).decode()


def to_hex(color: NDArray) -> str:
    r, g, b = (int(round(float(c))) for c in color)
    return f"#{r:02x}{g:02x}{b:02x}"
