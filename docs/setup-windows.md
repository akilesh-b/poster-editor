# Windows Development and Release Notes

Windows is the second target after Linux behavior and project compatibility are stable.

## Prerequisites

- Supported Node.js LTS release
- Rust toolchain with MSVC build tools
- Microsoft C++ Build Tools / Visual Studio Build Tools
- WebView2 Runtime (normally present on current Windows installations)
- Python 3.12+ for developing the AI service

## Development

PowerShell example:

```powershell
cd services/ai-engine
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -e ".[dev]"
python -m poster_engine
```

In a second terminal:

```powershell
cd apps/desktop
npm install
npm run tauri:dev
```

## Packaging considerations

- Bundle the AI engine as a Windows sidecar executable or a managed Python runtime.
- Use Windows-specific sidecar naming and resource configuration.
- Validate paths with Windows drive letters and Unicode filenames.
- Test process startup/shutdown and antivirus false positives.
- Test CPU fallback and NVIDIA driver variation.
- Produce an MSI or NSIS installer only after clean-machine validation.
- Keep model weights separately downloadable/importable so the base installer remains reasonably small.

Linux and Windows project files must remain mutually readable. Use relative asset paths and platform-neutral JSON.
