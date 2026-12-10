# Product Roadmap

## Foundation — current

- [x] Repository boundaries
- [x] Desktop shell starter
- [x] FastAPI service starter
- [x] Versioned project schema
- [x] Security and setup documentation
- [ ] Production sidecar lifecycle and token handoff
- [ ] Automated contract validation in CI

## AI engine v0.1

1. Image loading, validation, and preprocessing.
2. OCR adapter returning text, boxes, and confidence.
3. Segmentation adapter returning masks and preview assets.
4. Background reconstruction adapter.
5. Layer assembly and project export.
6. Test corpus covering promotions, events, product posters, and overlapping objects.

## Editor v0.1

- Canvas rendering and zoom/pan
- Layer list and selection
- Move, resize, rotate, show/hide, lock
- Editable text layer
- Image layer replacement
- Undo/redo
- Save/open project
- PNG export

## Quality gates

- No original file overwrite.
- Project save/open round-trip tests.
- Schema validation on every generated project.
- API authentication and path traversal tests.
- OCR and segmentation evaluated on a documented poster test set.
- CPU fallback tested.
- Peak RAM/VRAM and processing time recorded.
- Linux clean-machine install tested before Windows port.
- All bundled dependencies, fonts, and model licenses reviewed for commercial distribution.
