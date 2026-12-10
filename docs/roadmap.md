# Roadmap

## v1.0: edit the text on a poster (released)

- [x] Image loading with size and safety limits
- [x] Text detection, font matching and background rebuilding
- [x] Mark text and Cut out tools
- [x] Layers: select, move, resize, rotate, reorder, hide, lock, undo and redo
- [x] Save and open projects, export PNG and JPG
- [x] Installable package, CI and automated release

## Next

- **v1.1** Better detection (PaddleOCR), public accuracy test set, tilted text, installed fonts
- **v1.2** Tauri desktop app with a bundled engine, autosave, Windows
- **v2** Automatic object detection, stronger inpainting, vector shapes, PSD and SVG export

The reasoning is in the [project plan](project-plan.md).

## Quality gates for every release

- The original file is never overwritten
- An unedited poster exports pixel-identical
- Projects survive a save and reopen unchanged
- API protection and file validation tests pass
- Dependency, font and model licences are reviewed
