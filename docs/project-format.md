# Project File Format

## What v1.0 saves

A `.posterproj` file is a zip with the layout described below (`project.json` plus `assets/`). On
opening, it is checked against the JSON Schema, every asset's SHA-256 is verified, and unpacked size
is capped. v1.0 reads `text` and `image` layers. Two things go beyond the example:

- `metadata.covers[]` lists the patches that erase original pixels: `id`, `assetId`, `active`, `x`,
  `y`, `width`, `height`. A layer names its patch with `content.coverId`.
- `content.pristine: true` marks a text layer nobody has edited. Draw nothing for it, because the
  original pixels are still showing.

## Overview

A project uses this layout, zipped into one `.posterproj` file. `project.json` is a versioned JSON manifest. Image assets are stored beneath `assets/` and referenced with relative paths.

The canonical schema is `packages/contracts/schemas/project.schema.json`.

## Core concepts

- **Canvas:** output dimensions and background configuration.
- **Layer:** one editable item in the stack.
- **Asset:** a raster resource referenced by a relative path.
- **Transform:** position, dimensions, rotation, and opacity.
- **Text layer:** editable Unicode text with approximate typography.
- **Image layer:** raster content, optionally with a mask.
- **Shape layer:** basic vector-like geometry.
- **AI metadata:** optional confidence and provenance; never required to render a layer.

## Example

```json
{
  "schemaVersion": "1.0.0",
  "projectId": "6f28c8e2-4b53-4f74-9e6a-c5a43cc40a11",
  "name": "Summer Sale",
  "createdAt": "2026-12-11T10:00:00Z",
  "updatedAt": "2026-12-11T10:00:00Z",
  "canvas": {
    "width": 1080,
    "height": 1350,
    "background": { "type": "color", "value": "#ffffff" }
  },
  "assets": [
    {
      "assetId": "asset-original",
      "path": "assets/original/source.png",
      "mimeType": "image/png",
      "sha256": "replace-with-real-sha256"
    }
  ],
  "layers": [
    {
      "id": "layer-title",
      "type": "text",
      "name": "Headline",
      "visible": true,
      "locked": false,
      "opacity": 1,
      "transform": {
        "x": 80, "y": 90, "width": 900, "height": 180,
        "rotation": 0, "scaleX": 1, "scaleY": 1
      },
      "content": {
        "text": "SUMMER SALE",
        "fontFamily": "Arial",
        "fontSize": 112,
        "fontWeight": 700,
        "color": "#152238",
        "textAlign": "center"
      },
      "ai": {
        "source": "ocr",
        "confidence": 0.94
      }
    }
  ],
  "metadata": {
    "application": "Poster Editor",
    "applicationVersion": "0.1.0"
  }
}
```

The example is illustrative. Use the JSON Schema for validation. Do not treat inferred typography as guaranteed original styling.

## Versioning and migrations

- `schemaVersion` uses semantic versioning.
- Compatible optional fields may be added in a minor version.
- Removing or changing field meaning requires a major version.
- Migrations must be deterministic and tested with fixture projects.
- Preserve the original project before a migration; never silently discard unknown data.
