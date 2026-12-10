# Development setup (Windows)

Untested so far; reports are welcome. Install Python 3.12+, Node.js 22+ and
[Tesseract](https://github.com/UB-Mannheim/tesseract/wiki), and make sure `tesseract` is on your PATH.

```powershell
cd services/ai-engine
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
poster-editor --no-browser
```

In a second terminal:

```powershell
cd apps/desktop
npm ci
npm run dev
```

Open <http://127.0.0.1:1420>. Project files are the same on every platform.
