# Poster Editor

A local-first desktop application for turning flattened poster images into editable, layered projects.

## Architecture

- **Desktop:** Tauri 2, React, TypeScript, Rust
- **AI service:** Python 3.12+, FastAPI, Pydantic
- **Communication:** authenticated loopback HTTP API using versioned JSON contracts
- **Project format:** versioned JSON manifest plus local asset files
- **Target platforms:** Linux first, Windows second
- **Runtime model:** fully offline after the application and required model weights are installed

## Repository layout

```text
poster-editor/
├── apps/
│   └── desktop/              # Tauri + React + TypeScript application
├── services/
│   └── ai-engine/            # FastAPI AI service
├── packages/
│   └── contracts/            # Shared JSON Schemas and API contract
├── docs/                     # Architecture, security, development guides
├── scripts/                  # Developer convenience scripts
├── .gitignore
└── README.md
```

## Current foundation status

This repository is a production-oriented **starting foundation**, not a finished editor. It includes:
- Tauri desktop shell and React UI starter
- Python FastAPI service with health and capability endpoints
- Versioned project and processing-job contracts
- Architecture and security documentation
- Linux-first setup instructions and a Windows follow-on guide
- A mock processing endpoint to validate desktop-to-engine communication before model integration

The mock endpoint does not perform OCR, segmentation, or inpainting yet.

## Quick start

See [Linux setup](docs/setup-linux.md). For the AI service alone:

```bash
cd services/ai-engine
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e ".[dev]"
python -m poster_engine
```

The API listens on `127.0.0.1:8765` by default. OpenAPI docs are available at `http://127.0.0.1:8765/docs` while the service is running.

## Important product guarantees

1. Original input images are never overwritten.
2. Projects are saved as a manifest plus assets, not as opaque application state.
3. Model weights are not bundled into Git or the base desktop installer.
4. The AI service binds to loopback only; it is not a network server.
5. The app must remain useful without GPU acceleration. CPU fallback is a supported mode.
6. Model downloads are an explicit setup action. Inference itself must not require internet access.

## Development status

See [architecture](docs/architecture.md), [project format](docs/project-format.md), [API contract](docs/api-contract.md), and [roadmap](docs/roadmap.md).
