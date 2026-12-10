# Poster Editor

**Change one thing on a poster. Keep the rest.**

Open a finished poster image (PNG, JPEG or WebP). Poster Editor finds the text so you can fix a
price, a date or a name, and leaves every other pixel alone. It runs entirely on your computer.

![Poster Editor with a market poster open and its price selected](docs/images/editor.png)

## Why

AI tools and flattened exports give you one picture. Asking an AI to change the date often changes
the layout and faces too. Poster Editor takes the image apart instead of regenerating it, so an
edit changes only what you edited.

## What it does

- **Finds text** and turns each line into an editable layer, matched to the closest bundled font
- **Rebuilds the background** behind text you change
- **Mark text**: drag a box around a line it missed
- **Cut out**: drag a box around an object to lift it onto its own layer
- Move, resize, rotate, reorder, hide, lock, undo and redo
- Add your own text and images
- Saves `.posterproj` projects; exports PNG and JPG at full size

## Install

You need Python 3.12 or newer, and [Tesseract](https://tesseract-ocr.github.io/tessdoc/Installation.html)
for text detection. On Ubuntu or Debian:

```bash
sudo apt install tesseract-ocr pipx
```

Then install the wheel from the [latest release](https://github.com/akilesh-b/poster-editor/releases/latest):

```bash
pipx install https://github.com/akilesh-b/poster-editor/releases/download/v1.0.0/poster_editor-1.0.0-py3-none-any.whl
poster-editor
```

Your browser opens at `http://127.0.0.1:8765`. Try it with [the demo poster](samples/demo-poster.png).

v1 is tested on Ubuntu 24.04. Windows and macOS should work but are untested.

## Shortcuts

| Key | Action |
|---|---|
| `V` / `T` / `C` | Select / Mark text / Cut out |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / redo |
| `Ctrl+S` | Save project |
| Arrows (with `Shift`: 10 px) | Move layer |
| `[` / `]` | Send back / bring forward |
| `Delete` | Erase the layer from the poster |
| `Ctrl` + scroll | Zoom |

## Limits

- Tesseract misses some text: in our tests it found 113 of 129 lines (88%) on 30 synthetic posters.
  Stylised, tilted and very large lettering are the usual misses. Use Mark text for those.
- Edited text uses one of six bundled fonts, not the poster's original font.
- Latin script and English only. Text effects such as outlines and shadows are not recreated.
- Backgrounds rebuild very well on flat colour and gradients, and less well over detailed photos.

## Documentation

- [Project analysis and development plan](docs/project-plan.md): start here
- [Development setup](docs/setup-linux.md) ([Windows](docs/setup-windows.md))
- [Architecture](docs/architecture.md), [API](docs/api-contract.md), [project format](docs/project-format.md)
- [Security](docs/security.md), [roadmap](docs/roadmap.md), [contributing](CONTRIBUTING.md)

## License

[MIT](LICENSE). Bundled fonts are under the SIL Open Font License.
