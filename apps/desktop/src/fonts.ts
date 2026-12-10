import "@fontsource/anton/latin-400.css";
import "@fontsource/inter/latin-400.css";
import "@fontsource/inter/latin-700.css";
import "@fontsource/oswald/latin-400.css";
import "@fontsource/oswald/latin-700.css";
import "@fontsource/playfair-display/latin-400.css";
import "@fontsource/playfair-display/latin-700.css";
import "@fontsource/poppins/latin-400.css";
import "@fontsource/poppins/latin-700.css";
import "@fontsource/roboto-slab/latin-400.css";
import "@fontsource/roboto-slab/latin-700.css";
import type { TextRegion } from "./engine";
import type { TextLayer } from "./model";

export const FAMILIES = ["Inter", "Poppins", "Oswald", "Anton", "Playfair Display", "Roboto Slab"];
type Weight = 400 | 700;
const FACES: [string, Weight][] = FAMILIES.flatMap((f): [string, Weight][] =>
  f === "Anton" ? [[f, 400]] : [[f, 400], [f, 700]],
);

export const cssFont = (family: string, weight: number, size: number) =>
  `${weight} ${size}px "${family}"`;

export async function loadFonts(): Promise<void> {
  await Promise.all(FACES.map(([f, w]) => document.fonts.load(cssFont(f, w, 40))));
}

export type TextFit = {
  fontFamily: string;
  fontWeight: Weight;
  fontSize: number;
  letterSpacing: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

const H = 32; // comparison height in pixels

/**
 * Choose the bundled font that best reproduces a line of text: draw the text in every face,
 * compare with the poster's own pixels, then size and place it so the letters land in the box.
 */
export function fitText(poster: CanvasImageSource, region: TextRegion): TextFit {
  const { box } = region;
  const text = region.text || "Text";
  const w = Math.max(8, Math.min(1200, Math.round((box.width / box.height) * H)));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

  ctx.drawImage(poster, box.x, box.y, box.width, box.height, 0, 0, w, H);
  const target = inkFromColours(ctx.getImageData(0, 0, w, H).data, region);

  let best: { face: [string, Weight]; score: number } = { face: ["Inter", 700], score: -Infinity };
  for (const face of FACES) {
    const m = measure(ctx, face, text);
    // Stretching a font to fit hides the mismatch, so charge for it.
    const stretch = Math.abs(Math.log(box.width / box.height / (m.width / m.height)));
    ctx.clearRect(0, 0, w, H);
    ctx.save();
    ctx.scale(w / m.width, H / m.height);
    ctx.font = cssFont(face[0], face[1], 100);
    ctx.fillStyle = "#000";
    ctx.fillText(text, m.left, m.ascent);
    ctx.restore();
    const drawn = ctx.getImageData(0, 0, w, H).data;
    const score = correlation(target, (i) => drawn[i * 4 + 3] / 255) - stretch * 0.5;
    if (score > best.score) best = { face, score };
  }

  const [fontFamily, fontWeight] = best.face;
  const m = measure(ctx, best.face, text);
  const fontSize = Math.max(4, Math.round((box.height / m.height) * 1000) / 10);
  const k = fontSize / 100;
  const gaps = Math.max(1, [...text].length - 1);
  const limit = fontSize * 0.12;
  const spacing = (box.width - m.width * k) / gaps;
  const letterSpacing = Math.round(Math.max(-limit, Math.min(limit, spacing)) * 100) / 100;
  // Konva puts the baseline here for a line of height 1.
  const baseline = ((m.fontAscent - m.fontDescent) / 2) * k + fontSize / 2;
  return {
    fontFamily,
    fontWeight,
    fontSize,
    letterSpacing,
    x: box.x + m.left * k,
    y: box.y + m.ascent * k - baseline,
    width: Math.ceil(m.advance * k + letterSpacing * (gaps + 1) + 2),
    height: Math.ceil(fontSize),
  };
}

/** Width needed to show the text without wrapping. */
export function textWidth(layer: TextLayer): number {
  const ctx = document.createElement("canvas").getContext("2d")!;
  ctx.font = cssFont(layer.fontFamily, layer.fontWeight, layer.fontSize);
  const lines = layer.text.split("\n");
  const widths = lines.map((l) => ctx.measureText(l).width + [...l].length * layer.letterSpacing);
  return Math.ceil(Math.max(...widths) + 2);
}

function measure(ctx: CanvasRenderingContext2D, face: [string, Weight], text: string) {
  ctx.font = cssFont(face[0], face[1], 100);
  const m = ctx.measureText(text);
  return {
    left: m.actualBoundingBoxLeft,
    width: Math.max(1, m.actualBoundingBoxLeft + m.actualBoundingBoxRight),
    ascent: m.actualBoundingBoxAscent,
    height: Math.max(1, m.actualBoundingBoxAscent + m.actualBoundingBoxDescent),
    advance: m.width,
    fontAscent: m.fontBoundingBoxAscent,
    fontDescent: m.fontBoundingBoxDescent,
  };
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** How much each pixel looks like text rather than background, 0..1. */
function inkFromColours(data: Uint8ClampedArray, region: TextRegion): Float32Array {
  const bg = rgb(region.background);
  const axis = rgb(region.color).map((c, i) => c - bg[i]);
  const length = axis[0] ** 2 + axis[1] ** 2 + axis[2] ** 2 || 1;
  return Float32Array.from({ length: data.length / 4 }, (_, i) => {
    let dot = 0;
    for (let c = 0; c < 3; c++) dot += (data[i * 4 + c] - bg[c]) * axis[c];
    return Math.max(0, Math.min(1, dot / length));
  });
}

function correlation(a: Float32Array, b: (i: number) => number): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    const v = b(i);
    ab += a[i] * v;
    aa += a[i] * a[i];
    bb += v * v;
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}
