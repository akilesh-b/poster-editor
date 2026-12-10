# System Architecture

> **This is the target design.** v1.0 implements part of it: the editor runs in the browser, served
> by the Python engine, with Tesseract and OpenCV on the CPU. The Rust host, sidecar lifecycle and
> model manager below are planned for v1.2 and later. See the [project plan](project-plan.md) for
> what exists today.

## 1. Product goals

Poster Editor imports a flattened poster image and helps a designer recover editable elements: text, visual objects, shapes, and background. The designer can correct AI results and edit the resulting layers manually.

The system must not promise perfect recovery. A flattened raster image has already lost the original source layers, font metadata, vector paths, and pixels hidden behind foreground elements. The product should communicate confidence and allow manual correction.

## 2. High-level components

```text
┌──────────────────────────────────────────────────────────┐
│ Tauri desktop application                                 │
│                                                          │
│ React + TypeScript UI                                    │
│  ├─ Canvas/editor                                         │
│  ├─ Layer panel                                           │
│  ├─ Properties inspector                                  │
│  ├─ Import/export                                         │
│  └─ Project state                                         │
│                                                          │
│ Rust host                                                 │
│  ├─ Window and OS integration                             │
│  ├─ File dialogs                                          │
│  ├─ Project filesystem boundary                           │
│  ├─ Sidecar lifecycle                                     │
│  └─ Secure local-service bootstrap                        │
└──────────────────────────┬───────────────────────────────┘
                           │ HTTP over loopback
                           │ versioned JSON + bearer token
┌──────────────────────────▼───────────────────────────────┐
│ Python AI engine (separate process)                       │
│ FastAPI + Pydantic                                         │
│  ├─ Health/capabilities                                   │
│  ├─ Import/preprocessing                                  │
│  ├─ OCR                                                   │
│  ├─ Segmentation                                          │
│  ├─ Inpainting                                            │
│  ├─ Layer/project assembly                                │
│  └─ Model/runtime manager                                 │
└──────────────────────────────────────────────────────────┘
```

## 3. Responsibility boundaries

### Desktop / React

- Renders the canvas and editing controls.
- Owns transient UI state: selection, zoom, active tool, panel state.
- Presents editable project state and records user edits.
- Does not load PyTorch, PaddleOCR, or segmentation models into the WebView.
- Requests AI operations through the local API.

### Rust host

- Owns OS-level capabilities: file selection, save locations, application lifecycle.
- Starts and stops the Python sidecar in packaged builds.
- Creates a random per-session API token and passes it to the engine through its process environment.
- Keeps the service bound to `127.0.0.1`; never exposes it on `0.0.0.0`.
- Validates file paths and limits filesystem access to user-selected files and the app's data directory.
- Does not become a second implementation of the AI pipeline.

### Python AI engine

- Owns image processing and model inference.
- Provides a stable, versioned API independent of the desktop UI.
- Uses adapters for OCR, segmentation, and inpainting so model choices can change without changing the project format.
- Reports device/runtime capabilities and processing progress.
- Must support CPU execution, even if GPU acceleration is preferred.

## 4. Process communication

Development mode may run the API manually. Packaged builds should have the Rust host spawn a bundled Python sidecar.

Recommended sequence:
1. Rust creates a cryptographically random session token.
2. Rust selects an available loopback port and starts the sidecar with `POSTER_ENGINE_HOST`, `POSTER_ENGINE_PORT`, and `POSTER_ENGINE_TOKEN`.
3. The engine binds only to `127.0.0.1`.
4. The desktop waits for `/health` to return a compatible API version.
5. All non-health endpoints require `Authorization: Bearer <session-token>`.
6. Rust terminates the child process when the application exits.

Do not hard-code a shared token. Do not accept arbitrary remote URLs or arbitrary filesystem paths from the WebView. Production implementation should add request size limits, timeouts, cancellation, and structured logs with secrets redacted.

## 5. Project persistence

A project is a directory with a `.posterproj` suffix:

```text
campaign.posterproj/
├── project.json
├── assets/
│   ├── original/
│   ├── layers/
│   └── previews/
└── history/
```

`project.json` is the authoritative, versioned manifest. Layer image files are referenced by relative paths. Never store absolute machine-specific paths in the project manifest. Use atomic writes (write temporary file, fsync where supported, then rename) and preserve a backup before migrations.

## 6. AI processing pipeline

Initial planned pipeline:

1. Validate and decode source image.
2. Normalize orientation and record original dimensions.
3. Detect text regions and run OCR.
4. Generate object/foreground region proposals and segmentation masks.
5. Allow the user to correct masks and text boxes.
6. Remove selected regions and reconstruct the exposed background.
7. Build a layer stack with source assets, masks, confidence, and provenance.
8. Save a project manifest and preview.

Important limitations:
- OCR can identify text and approximate geometry, but generally cannot recover the exact original font, kerning, effects, or text styling.
- Segmentation models produce masks, not semantically perfect poster layers. Manual correction is essential.
- Inpainting estimates pixels hidden by removed content; it cannot recover the original pixels exactly.
- Overlapping objects and shadows may need manual layer ordering and mask refinement.

## 7. Model/runtime strategy

- Keep model adapters behind interfaces.
- Download model weights only through an explicit model setup/update flow.
- Store weights in the OS application data directory, outside the Git repository and installer by default.
- Record model name, version, license, checksum, and source in a model registry.
- Load models lazily and release memory between heavy stages where practical.
- Run large models sequentially on low-VRAM systems.
- Offer CPU fallback and clearly show when GPU acceleration is unavailable.
- Do not silently download weights or call cloud inference services.

## 8. API and compatibility

- API prefix: `/api/v1`.
- Contract files live in `packages/contracts`.
- Breaking API changes require a new API major version.
- Project format version is independent from API version.
- The desktop checks engine compatibility at startup and shows a clear error if versions mismatch.

## 9. Linux-first, Windows-second

Linux is the first release target. Validate WebKitGTK behavior and native dependencies on the supported Linux distributions. Windows uses WebView2 and a separately packaged Python sidecar. Do not assume identical filesystem, process, path, GPU, or WebView behavior.

See `setup-linux.md` and `setup-windows.md`.
