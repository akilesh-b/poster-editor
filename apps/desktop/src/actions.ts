/** User-level operations that tie the engine, files and store together. */

import type { Box, Patch, TextRegion } from "./engine";
import { analyze, clampBox, cutout, dataUrlToBlob, markText } from "./engine";
import { fitText, loadFonts } from "./fonts";
import type { Cover, Doc, TextLayer } from "./model";
import { packProject, unpackProject } from "./project";
import { useStore, type Asset } from "./store";

const uid = () => crypto.randomUUID();
const state = () => useStore.getState();

export async function makeAsset(blob: Blob): Promise<Asset> {
  const url = URL.createObjectURL(blob);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(url);
    throw new Error("That image could not be opened.");
  }
  return { blob, url, image };
}

async function withBusy(label: string, work: () => Promise<void>): Promise<void> {
  if (state().busy) return;
  state().set({ busy: label, message: null });
  try {
    await work();
  } catch (error) {
    const text = error instanceof Error ? error.message : "Something went wrong.";
    state().set({ message: { kind: "error", text } });
  } finally {
    state().set({ busy: null });
  }
}

const canDiscard = () =>
  !state().dirty || window.confirm("You have unsaved changes. Discard them and continue?");

async function makePatch(patch: Patch, active: boolean): Promise<{ cover: Cover; asset: Asset }> {
  const asset = await makeAsset(await dataUrlToBlob(patch.image));
  return { asset, cover: { id: uid(), assetId: uid(), active, ...patch.box } };
}

function textLayer(
  poster: CanvasImageSource,
  region: TextRegion,
  coverId: string,
  source: "ocr" | "manual",
): TextLayer {
  return {
    id: uid(),
    type: "text",
    name: region.text.slice(0, 40) || "Text",
    visible: true,
    locked: false,
    opacity: 1,
    rotation: 0,
    ...fitText(poster, region),
    text: region.text,
    color: region.color,
    textAlign: "left",
    pristine: true,
    coverId,
    ai: { source, confidence: region.confidence },
  };
}

export async function openFile(file: File): Promise<void> {
  if (!canDiscard()) return;
  if (file.name.toLowerCase().endsWith(".posterproj")) {
    return withBusy("Opening project…", async () => {
      const { doc, blobs } = await unpackProject(new Uint8Array(await file.arrayBuffer()));
      const entries = await Promise.all(
        Object.entries(blobs).map(async ([id, blob]) => [id, await makeAsset(blob)] as const),
      );
      await loadFonts();
      state().open(doc, Object.fromEntries(entries), false);
    });
  }
  return withBusy("Finding the text in your poster…", async () => {
    const [result] = await Promise.all([analyze(file), loadFonts()]);
    // Redraw through a canvas so the original matches what the engine saw: upright, and
    // flattened onto white.
    const source = await makeAsset(file);
    const canvas = document.createElement("canvas");
    canvas.width = result.width;
    canvas.height = result.height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source.image, 0, 0);
    URL.revokeObjectURL(source.url);
    const flat = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
    if (!flat) throw new Error("That image could not be opened.");

    const originalAssetId = uid();
    const assets: Record<string, Asset> = { [originalAssetId]: await makeAsset(flat) };
    const covers: Cover[] = [];
    const layers: TextLayer[] = [];
    for (const region of result.texts) {
      const patch = await makePatch(region.patch, false);
      assets[patch.cover.assetId] = patch.asset;
      covers.push(patch.cover);
      layers.push(textLayer(canvas, region, patch.cover.id, "ocr"));
    }
    const doc: Doc = {
      id: uid(),
      name: file.name.replace(/\.[^.]+$/, "").slice(0, 200) || "Untitled",
      createdAt: new Date().toISOString(),
      width: result.width,
      height: result.height,
      originalAssetId,
      covers,
      layers: layers.reverse(), // the topmost line on the poster is listed first
    };
    state().open(doc, assets, true);
    const found = `Found ${layers.length} ${layers.length === 1 ? "line" : "lines"} of text. Click one to edit it.`;
    state().set({ message: { kind: "info", text: result.warnings[0] ?? found } });
  });
}

export async function runToolOnBox(rawBox: Box): Promise<void> {
  const { doc, assets, tool } = state();
  if (!doc || tool === "select") return;
  const box = clampBox(rawBox, doc.width, doc.height);
  if (!box) return;
  await withBusy(tool === "text" ? "Reading text…" : "Cutting out object…", async () => {
    // Work from the poster with edited text already erased, so old words are not cut out again.
    const base = document.createElement("canvas");
    base.width = doc.width;
    base.height = doc.height;
    const ctx = base.getContext("2d")!;
    ctx.drawImage(assets[doc.originalAssetId].image, 0, 0);
    for (const c of doc.covers.filter((c) => c.active)) {
      const { image } = assets[c.assetId];
      ctx.drawImage(image, c.x, c.y, c.width, c.height);
    }
    const source = await new Promise<Blob | null>((done) => base.toBlob(done, "image/png"));
    if (!source) throw new Error("The poster could not be read.");
    const result =
      tool === "text" ? await markText(source, box) : await cutout(source, box);
    const patch = await makePatch(
      "patch" in result ? result.patch : { box: result.box, image: result.background },
      tool === "cutout",
    );
    const { cover } = patch;
    const added = { [cover.assetId]: patch.asset };
    let layer: Doc["layers"][number];
    if ("image" in result) {
      const assetId = uid();
      added[assetId] = await makeAsset(await dataUrlToBlob(result.image));
      layer = {
        id: uid(),
        type: "image",
        name: "Cutout",
        visible: true,
        locked: false,
        opacity: 1,
        rotation: 0,
        ...result.box,
        assetId,
        coverId: cover.id,
        ai: { source: "segmentation" },
      };
    } else {
      layer = textLayer(base, result, cover.id, "manual");
    }
    state().addAssets(added);
    state().commit((d) => ({
      ...d,
      covers: [...d.covers, cover], 
      // A cutout comes from the poster itself, so it belongs beneath the editable text.
      layers: layer.type === "image" ? [layer, ...d.layers] : [...d.layers, layer],
    }));
    state().select(layer.id);
    state().set({ tool: "select" });
  });
}

export function addText(): void {
  const { doc } = state();
  if (!doc) return;
  const fontSize = Math.max(16, Math.round(doc.height / 16));
  const width = Math.round(doc.width * 0.6);
  const layer: TextLayer = {
    id: uid(),
    type: "text",
    name: "New text",
    visible: true,
    locked: false,
    opacity: 1,
    rotation: 0,
    x: Math.round((doc.width - width) / 2),
    y: Math.round((doc.height - fontSize) / 2),
    width,
    height: fontSize,
    text: "New text",
    fontFamily: "Inter",
    fontSize,
    fontWeight: 700,
    letterSpacing: 0,
    color: "#111111",
    textAlign: "center",
    pristine: false,
    ai: { source: "manual" },
  };
  state().commit((d) => ({ ...d, layers: [...d.layers, layer] }));
  state().select(layer.id);
}

export async function addImage(file: File): Promise<void> {
  await withBusy("Adding image…", async () => {
    const { doc } = state();
    if (!doc) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      throw new Error("Choose a PNG, JPEG or WebP image.");
    }
    const asset = await makeAsset(file);
    const assetId = uid();
    const { naturalWidth: w, naturalHeight: h } = asset.image;
    const scale = Math.min(1, (doc.width * 0.5) / w, (doc.height * 0.5) / h);
    const id = uid();
    state().addAssets({ [assetId]: asset });
    state().commit((d) => ({
      ...d,
      layers: [
        ...d.layers,
        {
          id,
          type: "image",
          name: file.name.slice(0, 40),
          visible: true,
          locked: false,
          opacity: 1,
          rotation: 0,
          x: Math.round((d.width - w * scale) / 2),
          y: Math.round((d.height - h * scale) / 2),
          width: Math.round(w * scale),
          height: Math.round(h * scale),
          assetId,
          ai: { source: "import" },
        },
      ],
    }));
    state().select(id);
  });
}

export function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fileName = (doc: Doc) => doc.name.replace(/[\\/:*?"<>|]/g, "-") || "poster";

export async function saveProject(): Promise<void> {
  await withBusy("Saving…", async () => {
    const { doc, assets } = state();
    if (!doc) return;
    const blobs = Object.fromEntries(Object.entries(assets).map(([id, a]) => [id, a.blob]));
    const bytes = await packProject(doc, blobs);
    download(
      new Blob([bytes], { type: "application/zip" }),
      `${fileName(doc)}.posterproj`,
    );
    if (state().doc === doc) state().set({ dirty: false });
  });
}

export async function exportImage(
  render: () => HTMLCanvasElement,
  type: "image/png" | "image/jpeg",
): Promise<void> {
  await withBusy("Exporting…", async () => {
    const { doc } = state();
    if (!doc) return;
    const canvas = render();
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.95));
    if (!blob) throw new Error("The image could not be exported.");
    download(blob, `${fileName(doc)}-edited.${type === "image/png" ? "png" : "jpg"}`);
  });
}
