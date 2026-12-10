#!/usr/bin/env bash
# Build the UI, copy it into the Python package, and produce an installable wheel.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/apps/desktop"
[ -d node_modules ] || npm ci
npm run build
static="$root/services/ai-engine/src/poster_engine/static"
rm -rf "$static"
cp -r dist "$static"
# Ship the licences of everything bundled into the interface (the fonts' OFL requires it).
mkdir "$static/licenses"
for package in @fontsource/{anton,inter,oswald,playfair-display,poppins,roboto-slab} \
  @cfworker/json-schema fflate konva react react-dom react-konva zustand; do
  for file in "node_modules/$package"/LICENSE*; do
    if [ -f "$file" ]; then cp "$file" "$static/licenses/${package//\//-}.txt"; fi
  done
done
cd "$root/services/ai-engine"
rm -rf dist build
"${PYTHON:-python3}" -m build
ls -lh dist
