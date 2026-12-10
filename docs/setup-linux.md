# Linux Development Setup

Target baseline: Ubuntu 24.04 LTS for the first development and packaging pass. Other distributions may need different package names and WebKitGTK versions.

## 1. System prerequisites

```bash
sudo apt update
sudo apt install -y build-essential curl wget file   libssl-dev pkg-config   libwebkit2gtk-4.1-dev   libayatana-appindicator3-dev   librsvg2-dev patchelf   python3.12 python3.12-venv python3-pip
```

Install Node.js LTS using a trusted package source or a version manager. Confirm the versions:

```bash
node --version
npm --version
rustc --version
cargo --version
python3.12 --version
```

Install Rust using the official rustup installer and restart the terminal if required. Install Tauri CLI in the desktop workspace with npm rather than relying on a globally installed CLI.

## 2. Start the AI engine

```bash
cd services/ai-engine
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -e ".[dev]"
python -m poster_engine
```

Verify in another terminal:

```bash
curl http://127.0.0.1:8765/health
curl http://127.0.0.1:8765/api/v1/capabilities
```

Expected health response includes `status: ok` and an API version.

## 3. Start the desktop UI

In a second terminal:

```bash
cd apps/desktop
npm install
npm run dev
```

To run the Tauri desktop shell:

```bash
npm run tauri:dev
```

The initial UI is a scaffold. The mock service connection is a development smoke test, not the final sidecar lifecycle.

## 4. GPU verification (optional)

Install the PyTorch build appropriate for the installed NVIDIA driver and CUDA runtime using the official PyTorch installation selector. Do not assume the system CUDA toolkit version automatically matches the PyTorch wheel.

```bash
nvidia-smi
```

Then verify from the AI environment:

```bash
python -c "import torch; print('torch', torch.__version__); print('cuda', torch.cuda.is_available()); print(torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU fallback')"
```

The application must still work in CPU mode. Start with CPU OCR and small images; add GPU model adapters after the API and project format are stable.

## 5. Linux packaging

Use Tauri bundling after the sidecar lifecycle and resource paths have been implemented. Validate AppImage and Debian package behavior on clean test machines. Test missing system libraries, read/write permissions, app-data paths, and GPU-unavailable operation.

Do not claim a distributable production package until the Python sidecar, model discovery, licensing notices, and clean-machine tests are complete.
