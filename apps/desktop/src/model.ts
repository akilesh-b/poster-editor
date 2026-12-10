/** The document model. Plain data only, so it can be undone, saved and tested. */

import type { Box } from "./engine";

type LayerBase = {
  id: string;
  name: string;
  visible: boolean;
  locked: boolean;
  opacity: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  /** The cover that erases this layer's original pixels from the poster. */
  coverId?: string;
  ai?: { source: "ocr" | "segmentation" | "manual" | "import"; confidence?: number };
};

export type TextLayer = LayerBase & {
  type: "text";
  text: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: 400 | 700;
  letterSpacing: number;
  color: string;
  textAlign: "left" | "center" | "right";
  /**
   * True until the first edit. A pristine text layer draws nothing: the original poster pixels
   * still show, so anything you do not touch stays exactly as it was.
   */
  pristine: boolean;
};

export type ImageLayer = LayerBase & { type: "image"; assetId: string };
export type Layer = TextLayer | ImageLayer;

/** A patch of rebuilt background, painted over the original poster once active. */
export type Cover = Box & {
  id: string;
  assetId: string;
  active: boolean;
};

export type Doc = {
  id: string;
  name: string;
  createdAt: string;
  width: number;
  height: number;
  /** The imported poster. Never modified. */
  originalAssetId: string;
  /** Bottom to top. */
  layers: Layer[];
  covers: Cover[];
};

export type LayerPatch = Partial<Omit<TextLayer, "id" | "type">> & { assetId?: string };

/** Changes that do not alter how a layer looks, so they must not disturb the original pixels. */
const HARMLESS: ReadonlySet<string> = new Set(["name", "locked"]);

export function activateCover(doc: Doc, coverId: string | undefined): Doc {
  if (!coverId) return doc;
  return { ...doc, covers: doc.covers.map((c) => (c.id === coverId ? { ...c, active: true } : c)) };
}

export function patchLayer(doc: Doc, id: string, patch: LayerPatch): Doc {
  const layer = doc.layers.find((l) => l.id === id);
  if (!layer) return doc;
  const changed = Object.entries(patch).filter(
    ([key, value]) => (layer as Record<string, unknown>)[key] !== value,
  );
  if (changed.length === 0) return doc;
  const visual = changed.some(([key]) => !HARMLESS.has(key));
  const next = { ...layer, ...Object.fromEntries(changed) } as Layer;
  if (visual && next.type === "text") next.pristine = false;
  const result = { ...doc, layers: doc.layers.map((l) => (l.id === id ? next : l)) };
  return visual ? activateCover(result, layer.coverId) : result;
}

/** Delete a layer. `erase` also removes its pixels from the poster. */
export function removeLayer(doc: Doc, id: string, erase: boolean): Doc {
  const layer = doc.layers.find((l) => l.id === id);
  if (!layer) return doc;
  const result = { ...doc, layers: doc.layers.filter((l) => l.id !== id) };
  return erase ? activateCover(result, layer.coverId) : result;
}

export function moveLayer(doc: Doc, id: string, step: 1 | -1): Doc {
  const from = doc.layers.findIndex((l) => l.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= doc.layers.length) return doc;
  const layers = [...doc.layers];
  [layers[from], layers[to]] = [layers[to], layers[from]];
  return { ...doc, layers };
}

export function duplicateLayer(doc: Doc, id: string, newId: string): Doc {
  const layer = doc.layers.find((l) => l.id === id);
  if (!layer) return doc;
  const copy = { ...layer, id: newId, name: `${layer.name} copy`, x: layer.x + 24, y: layer.y + 24 };
  delete copy.coverId; // a copy has no original pixels to erase
  if (copy.type === "text") copy.pristine = false;
  return { ...doc, layers: [...doc.layers, copy] };
}
