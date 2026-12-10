# Engine API

Local only. Every `/api` route requires all of:

- a loopback `Host` (and `Origin`, if the browser sends one)
- the header `X-Poster-Editor: 1`
- `Authorization: Bearer <token>`, if `POSTER_ENGINE_TOKEN` is set

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/health` | | `status`, `api_version`, `engine_version` |
| GET | `/api/v1/capabilities` | | Available operations and models |
| POST | `/api/v1/analyze` | image bytes | `width`, `height`, `texts[]`, `warnings[]` |
| POST | `/api/v1/text?x&y&width&height` | image bytes | One text region from inside the rectangle |
| POST | `/api/v1/cutout?x&y&width&height` | image bytes | `box`, `image`, `background` |

Images are raw PNG, JPEG or WebP bytes, up to 25 MB and 25 megapixels. Rectangles are whole pixels,
at least 8 × 8. Returned images are PNG `data:` URLs.

A text region:

```json
{
  "text": "Summer sale",
  "box": { "x": 80, "y": 90, "width": 900, "height": 180 },
  "confidence": 0.94,
  "color": "#152238",
  "background": "#ffffff",
  "patch": { "box": { "x": 70, "y": 80, "width": 920, "height": 200 }, "image": "data:image/png;base64,..." }
}
```

`box` fits the visible letters. Painting `patch` on the poster erases that line and nothing else.

Errors return `{"detail": "..."}`: 401 bad token, 403 not our interface, 413 too large, 422 unusable
image or rectangle.

Processing is synchronous, one request at a time. The `job-*.schema.json` files describe a planned
asynchronous version and are not implemented.
