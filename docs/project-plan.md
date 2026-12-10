# Project analysis and development plan

## 1. What this application is

Poster Editor turns a flat poster image back into something you can edit.

**The problem.** A finished poster is one picture: the words are just pixels. Changing "Saturday 14"
to "Saturday 21" means finding the source file, rebuilding the design, or asking an AI tool to
regenerate it, which tends to alter things you wanted to keep.

**The approach.** Find the parts, rebuild what is behind them, and let the person edit. AI-style
analysis happens once, when the poster opens. Everything after that is ordinary, predictable editing.

**Who it is for.** Designers making late changes, small businesses reusing a poster, and anyone who
has the image but not the source file.

**The promise.** An edit changes only what was edited. Exporting an untouched poster gives back
exactly the same pixels.

## 2. Where the project started

The original foundation had good architecture documents, a project file format, and two scaffolds.
None of the product itself existed:

| Area | Foundation (0.1.0) | v1.0.0 |
|---|---|---|
| Interface | Placeholder; Import was disabled | Working editor |
| Engine | Health check and a mock endpoint | Text detection, background rebuilding, cutout |
| Projects | Schema only | Save and reopen, validated against that schema |
| Export | None | PNG and JPG |
| Security | Described; the API was open to any website in dev mode | Enforced and tested |
| Tests | 3 | 24 engine, 10 editor |
| Install | Run two dev servers | One command |
| Tauri desktop shell | Starter, no icons or engine startup | Unchanged; planned for v1.2 |

## 3. Decisions made for v1

**Run in the browser, from one Python package.** A Tauri app must also bundle and supervise a Python
engine on each platform. Serving the same interface from the engine gives users one command today,
and the interface carries over to Tauri later.

**Tesseract and OpenCV, not neural networks.** They need no GPU or model download, and their
licences suit open source. Text reading sits behind a small interface, so a better model can
replace it.

**Keep original pixels until someone edits.** A detected line draws nothing at first; the poster
still shows through. The first edit paints a patch over just that line's letters and draws live
text. A wrong font guess therefore costs nothing unless that line is edited.

**Manual tools as the fallback.** No detector is perfect, so Mark text and Cut out cover what it misses.

## 4. How it works

```text
Browser (React, Konva)                    Engine (Python, 127.0.0.1 only)
 open poster ───── POST /analyze ───────▶ validate → read text → measure colour
                                          and ink → build a patch for each line
 match fonts  ◀──── text + patches ──────
 edit, undo, save, export (all local; the engine is not involved)
 Mark text    ───── POST /text ─────────▶ read one line → patch
 Cut out      ───── POST /cutout ───────▶ separate object → patch
```

| To change... | Look in |
|---|---|
| How text is found | `services/ai-engine/src/poster_engine/ocr.py` |
| Background rebuilding, cutout | `services/ai-engine/src/poster_engine/pipeline.py` |
| Image safety checks | `services/ai-engine/src/poster_engine/imaging.py` |
| Who may call the engine | `services/ai-engine/src/poster_engine/security.py` |
| Font matching | `apps/desktop/src/fonts.ts` |
| Editing rules | `apps/desktop/src/model.ts` |
| The canvas and side panels | `apps/desktop/src/Canvas.tsx`, `Panels.tsx` |
| Project files | `apps/desktop/src/project.ts` |

## 5. How to develop it further

Ordered by how much each step helps the people using it.

### v1.1: find more, match better
1. Try PaddleOCR as an optional reader. Target: 97% of lines on a published test set.
2. Add a shareable test set and a score that runs in CI, so accuracy can't quietly drop.
3. Handle tilted text, and outlines and shadows.
4. Use the fonts installed on the computer. Add more languages.

### v1.2: a real desktop app
1. Tauri starts and stops the engine, with a per-launch token.
2. `.deb` and AppImage built in CI and tested on a clean machine.
3. Autosave, and native open and save. Windows after that.

### v2: take the whole poster apart
1. Detect objects automatically instead of by drawing a box.
2. Stronger background rebuilding over photos (LaMa or similar).
3. Turn flat shapes and icons into vectors. Export layered PSD and SVG.

Check every model's licence before adopting it; several popular ones do not allow commercial use.

### Known risks

| Risk | Response |
|---|---|
| Text detection disappoints on stylised posters | Mark text now; better reader in v1.1 |
| Photo backgrounds rebuild poorly | Stated in the README; LaMa in v2 |
| Large models make installing painful | Keep them optional; the CPU version always works |
| Someone forges or misuses a poster | Same as any image editor; it stays on the user's machine |

## 6. Releasing a version

1. Update the version in `pyproject.toml`, `poster_engine/__init__.py` and `apps/desktop/package.json`.
2. Add an entry to `CHANGELOG.md`.
3. Make sure CI passes on `main`.
4. `git tag v1.x.y && git push origin v1.x.y`. The release workflow builds the package and publishes it.
