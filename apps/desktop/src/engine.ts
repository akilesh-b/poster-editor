/** Client for the local AI engine. */

export type Box = { x: number; y: number; width: number; height: number };
export type TextRegion = {
  text: string;
  box: Box;
  confidence: number;
  color: string;
  background: string;
  patch: Patch;
};
export type Patch = { box: Box; image: string };
export type Analysis = {
  width: number;
  height: number;
  texts: TextRegion[];
  warnings: string[];
};
export type Cutout = { box: Box; image: string; background: string };

async function post<T>(path: string, body: Blob): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", body, headers: { "X-Poster-Editor": "1" } });
  } catch {
    throw new Error("The local engine is not running. Start Poster Editor again.");
  }
  if (!response.ok) {
    const detail = await response.json().then((b) => b.detail, () => null);
    throw new Error(typeof detail === "string" ? detail : `Engine error ${response.status}`);
  }
  return (await response.json()) as T;
}

/** Keep a dragged rectangle inside the poster and on whole pixels, as the engine requires. */
export function clampBox(box: Box, width: number, height: number): Box | null {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const x1 = Math.min(width, Math.ceil(box.x + box.width));
  const y1 = Math.min(height, Math.ceil(box.y + box.height));
  if (x1 - x0 < 8 || y1 - y0 < 8) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

const query = (box: Box) =>
  new URLSearchParams(Object.entries(box).map(([k, v]) => [k, String(v)])).toString();

export const analyze = (image: Blob) => post<Analysis>("/api/v1/analyze", image);
export const cutout = (image: Blob, box: Box) =>
  post<Cutout>(`/api/v1/cutout?${query(box)}`, image);
export const markText = (image: Blob, box: Box) =>
  post<TextRegion>(`/api/v1/text?${query(box)}`, image);

export const dataUrlToBlob = async (url: string) => (await fetch(url)).blob();
