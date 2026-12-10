/** Save and load `.posterproj` files: a zip holding project.json and its assets. */

import { Validator } from "@cfworker/json-schema";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import schema from "../../../packages/contracts/schemas/project.schema.json";
import type { Cover, Doc, Layer } from "./model";

// The validator is eval-free, so it works under our strict Content-Security-Policy.
const validator = new Validator(schema as object, "2020-12", false);
const MAX_UNZIPPED = 300 * 1024 * 1024;

const EXTENSION: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

function usedAssets(doc: Doc): Set<string> {
  return new Set([
    doc.originalAssetId,
    ...doc.covers.map((c) => c.assetId),
    ...doc.layers.flatMap((l) => (l.type === "image" ? [l.assetId] : [])),
  ]);
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function writeLayer(layer: Layer) {
  const { id, type, name, visible, locked, opacity, x, y, width, height, rotation, ai, ...rest } =
    layer;
  return {
    id,
    type,
    name,
    visible,
    locked,
    opacity,
    transform: { x, y, width, height, rotation },
    content: JSON.parse(JSON.stringify({ ...rest, type: undefined })),
    ...(ai ? { ai } : {}),
  };
}

export async function packProject(doc: Doc, blobs: Record<string, Blob>): Promise<Uint8Array> {
  const files: Record<string, Uint8Array> = {};
  const assets = [];
  for (const assetId of usedAssets(doc)) {
    const blob = blobs[assetId];
    if (!blob) throw new Error(`Missing image ${assetId}`);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const folder = assetId === doc.originalAssetId ? "original" : "layers";
    const path = `assets/${folder}/${assetId}.${EXTENSION[blob.type] ?? "png"}`;
    files[path] = bytes;
    assets.push({ assetId, path, mimeType: blob.type, sha256: await sha256(bytes) });
  }
  const manifest = {
    schemaVersion: "1.0.0",
    projectId: doc.id,
    name: doc.name,
    createdAt: doc.createdAt,
    updatedAt: new Date().toISOString(),
    canvas: {
      width: doc.width,
      height: doc.height,
      background: { type: "image", assetId: doc.originalAssetId },
    },
    assets,
    layers: doc.layers.map(writeLayer),
    metadata: { application: "Poster Editor", applicationVersion: "1.0.0", covers: doc.covers },
  };
  files["project.json"] = strToU8(JSON.stringify(manifest, null, 2));
  return zipSync(files, { level: 0 }); // the images are already compressed
}

type Manifest = {
  projectId: string;
  name: string;
  createdAt: string;
  canvas: { width: number; height: number; background: { type: string; assetId?: string } };
  assets: { assetId: string; path: string; mimeType: string; sha256?: string }[];
  layers: {
    id: string;
    type: string;
    name: string;
    visible: boolean;
    locked: boolean;
    opacity: number;
    transform: { x: number; y: number; width: number; height: number; rotation: number };
    content: Record<string, unknown>;
    ai?: Layer["ai"];
  }[];
  metadata?: { covers?: unknown };
};

const bad = (why: string) => new Error(`This project file can't be opened: ${why}.`);

/** Project files are untrusted input: check everything before it reaches the editor. */
export async function unpackProject(
  data: Uint8Array,
): Promise<{ doc: Doc; blobs: Record<string, Blob> }> {
  let files: Record<string, Uint8Array>;
  let total = 0;
  try {
    files = unzipSync(data, {
      filter: (file) => {
        total += file.originalSize;
        if (total > MAX_UNZIPPED) throw new Error("too large");
        return true;
      },
    });
  } catch {
    throw bad("it is damaged or too large");
  }
  let manifest: Manifest;
  try {
    manifest = JSON.parse(strFromU8(files["project.json"]));
  } catch {
    throw bad("it has no readable project.json");
  }
  if (!validator.validate(manifest).valid) throw bad("its contents don't match the project format");

  const blobs: Record<string, Blob> = {};
  for (const asset of manifest.assets) {
    const bytes = files[asset.path];
    if (!bytes) throw bad("an image is missing");
    if (asset.sha256 && asset.sha256.toLowerCase() !== (await sha256(bytes))) {
      throw bad("an image is corrupted");
    }
    blobs[asset.assetId] = new Blob([bytes], { type: asset.mimeType });
  }

  const { canvas } = manifest;
  if (canvas.background.type !== "image" || !canvas.background.assetId) {
    throw bad("it has no poster image");
  }
  const doc: Doc = {
    id: manifest.projectId,
    name: manifest.name,
    createdAt: manifest.createdAt,
    width: canvas.width,
    height: canvas.height,
    originalAssetId: canvas.background.assetId,
    covers: readCovers(manifest.metadata?.covers),
    layers: manifest.layers.map(readLayer),
  };
  for (const assetId of usedAssets(doc)) if (!blobs[assetId]) throw bad("an image is missing");
  return { doc, blobs };
}

const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const str = (v: unknown): v is string => typeof v === "string";

function readCovers(value: unknown): Cover[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw bad("its cover list is invalid");
  return value.map((c) => {
    const { id, assetId, active, x, y, width, height } = c ?? {};
    if (!str(id) || !str(assetId) || ![x, y, width, height].every(num)) {
      throw bad("its cover list is invalid");
    }
    return { id, assetId, active: active === true, x, y, width, height };
  });
}

function readLayer(raw: Manifest["layers"][number]): Layer {
  const { content: c } = raw;
  const { x, y, width, height, rotation } = raw.transform;
  const base = {
    id: raw.id,
    name: raw.name,
    visible: raw.visible,
    locked: raw.locked,
    opacity: raw.opacity,
    x,
    y,
    width,
    height,
    rotation,
    ...(raw.ai ? { ai: raw.ai } : {}),
    ...(str(c.coverId) ? { coverId: c.coverId } : {}),
  };
  if (raw.type === "image") {
    if (!str(c.assetId)) throw bad(`layer "${raw.name}" has no image`);
    return { ...base, type: "image", assetId: c.assetId };
  }
  if (raw.type !== "text") throw bad(`layer type "${raw.type}" is not supported yet`);
  if (!str(c.text) || !num(c.fontSize) || c.fontSize <= 0) {
    throw bad(`text layer "${raw.name}" is invalid`);
  }
  return {
    ...base,
    type: "text",
    text: c.text,
    fontFamily: str(c.fontFamily) ? c.fontFamily : "Inter",
    fontSize: c.fontSize,
    fontWeight: c.fontWeight === 700 ? 700 : 400,
    letterSpacing: num(c.letterSpacing) ? c.letterSpacing : 0,
    color: str(c.color) && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : "#000000",
    textAlign: c.textAlign === "center" || c.textAlign === "right" ? c.textAlign : "left",
    pristine: c.pristine === true,
  };
}
