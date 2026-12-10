# Development setup (Linux)

Tested on Ubuntu 24.04. You need Python 3.12+, Node.js 22+ and Tesseract:

```bash
sudo apt install tesseract-ocr python3-venv
```

## Run it

Terminal 1, the engine:

```bash
cd services/ai-engine
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"
poster-editor --no-browser
```

Terminal 2, the interface with live reload:

```bash
cd apps/desktop
npm ci
npm run dev
```

Open <http://127.0.0.1:1420>.

## Test it

```bash
cd services/ai-engine && ruff check . && ruff format --check . && pytest
cd apps/desktop && npm test && npm run build
```

## Build the package

```bash
./scripts/build.sh     # writes services/ai-engine/dist/
```

## The Tauri shell

`apps/desktop/src-tauri` is a starter and **does not work yet**: it has no icons and nothing starts
the engine. It is planned for v1.2. Working on it also needs Rust and `libwebkit2gtk-4.1-dev`.
