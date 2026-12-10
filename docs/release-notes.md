**Change one thing on a poster. Keep the rest.** The first release of Poster Editor.

Open a finished poster image, fix the price, date or name, and export. Everything you don't touch
stays pixel-identical, and nothing leaves your computer.

## Install

Needs Python 3.12+ and Tesseract. On Ubuntu or Debian:

```bash
sudo apt install tesseract-ocr pipx
pipx install https://github.com/akilesh-b/poster-editor/releases/download/v1.0.0/poster_editor-1.0.0-py3-none-any.whl
poster-editor
```

Tested on Ubuntu 24.04. See the README for what it can and can't do yet.
