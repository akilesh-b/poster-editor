import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, describe, expect, it } from "vitest";
import { clampBox } from "./engine";
import type { Doc, TextLayer } from "./model";
import { duplicateLayer, moveLayer, patchLayer, removeLayer } from "./model";
import { packProject, unpackProject } from "./project";
import { useStore } from "./store";

const base = { visible: true, locked: false, opacity: 1, x: 10, y: 20, width: 100, height: 40, rotation: 0 };
const makeDoc = (): Doc => ({
  id: "6f28c8e2-4b53-4f74-9e6a-c5a43cc40a11",
  name: "Sale",
  createdAt: "2026-12-11T10:00:00.000Z",
  width: 800,
  height: 600,
  originalAssetId: "orig",
  covers: [
    { id: "c1", assetId: "clean", active: false, x: 5, y: 15, width: 110, height: 50 },
  ],
  layers: [
    {
      ...base, id: "t1", type: "text", name: "Title", text: "50% OFF", fontFamily: "Inter", fontSize: 40,
      fontWeight: 700, letterSpacing: 0, color: "#ff0000", textAlign: "left", pristine: true,
      coverId: "c1", ai: { source: "ocr", confidence: 0.9 },
    },
    { ...base, id: "i1", type: "image", name: "Logo", assetId: "logo" },
  ],
});
const blob = (s: string) => new Blob([s], { type: "image/png" });
const blobs = { orig: blob("original"), clean: blob("clean"), logo: blob("logo"), unused: blob("x") };
const text = (doc: Doc) => doc.layers.find((l) => l.id === "t1") as TextLayer;

describe("original pixels are protected", () => {
  it("renaming, locking or setting the same value leaves them showing", () => {
    for (const patch of [{ name: "New" }, { locked: true }, { x: 10 }]) {
      const doc = patchLayer(makeDoc(), "t1", patch);
      expect(text(doc).pristine).toBe(true);
      expect(doc.covers[0].active).toBe(false);
    }
  });
  it("a visible edit swaps them for live text", () => {
    const doc = patchLayer(makeDoc(), "t1", { text: "60% OFF" });
    expect(text(doc).pristine).toBe(false);
    expect(doc.covers[0].active).toBe(true);
  });
  it("delete erases from the poster, ignore does not", () => {
    expect(removeLayer(makeDoc(), "t1", true).covers[0].active).toBe(true);
    expect(removeLayer(makeDoc(), "t1", false).covers[0].active).toBe(false);
  });
  it("a duplicate never erases the original", () => {
    const doc = patchLayer(duplicateLayer(makeDoc(), "t1", "t2"), "t2", { x: 500 });
    expect(doc.covers[0].active).toBe(false);
  });
});

it("layers reorder and stop at the ends", () => {
  expect(moveLayer(makeDoc(), "t1", 1).layers.map((l) => l.id)).toEqual(["i1", "t1"]);
  const doc = makeDoc();
  expect(moveLayer(doc, "t1", -1)).toBe(doc);
});

it("dragged boxes become whole pixels inside the poster", () => {
  expect(clampBox({ x: -5.5, y: 3.2, width: 50, height: 20 }, 40, 100)).toEqual({ x: 0, y: 3, width: 40, height: 21 });
  expect(clampBox({ x: 900, y: 0, width: 50, height: 50 }, 800, 600)).toBeNull();
});

describe("undo", () => {
  beforeEach(() => useStore.getState().open(makeDoc(), {}, false));
  it("restores pixels, and typing is one step", () => {
    const s = useStore.getState();
    s.patch("t1", { text: "a" });
    s.patch("t1", { text: "ab" });
    s.patch("t1", { color: "#00ff00" });
    expect(useStore.getState().past).toHaveLength(2);
    s.undo();
    s.undo();
    expect(useStore.getState().doc).toEqual(makeDoc());
    s.redo();
    expect(text(useStore.getState().doc!).text).toBe("ab");
  });
});

describe("project files", () => {
  const edit = async (change: (manifest: any) => void) => {
    const files = unzipSync(await packProject(makeDoc(), blobs));
    const manifest = JSON.parse(strFromU8(files["project.json"]));
    change(manifest);
    files["project.json"] = strToU8(JSON.stringify(manifest));
    return unpackProject(zipSync(files));
  };
  it("round-trips exactly and drops unused images", async () => {
    const { doc, blobs: out } = await unpackProject(await packProject(makeDoc(), blobs));
    expect(doc).toEqual(makeDoc());
    expect(Object.keys(out).sort()).toEqual(["clean", "logo", "orig"]);
    expect(await out.logo.text()).toBe("logo");
  });
  it("rejects files that are not projects", async () => {
    await expect(unpackProject(strToU8("nope"))).rejects.toThrow("damaged");
    await expect(unpackProject(zipSync({ "a.txt": strToU8("hi") }))).rejects.toThrow("project.json");
  });
  it("rejects unsafe or broken contents", async () => {
    await expect(edit((m) => (m.assets[0].path = "../../etc/passwd"))).rejects.toThrow("format");
    await expect(edit((m) => (m.schemaVersion = "2.0.0"))).rejects.toThrow("format");
    await expect(edit((m) => (m.assets[0].sha256 = "0".repeat(64)))).rejects.toThrow("corrupted");
    await expect(edit((m) => (m.layers[1].content.assetId = "ghost"))).rejects.toThrow("missing");
    await expect(edit((m) => (m.layers[0].content.fontSize = -1))).rejects.toThrow("invalid");
    await expect(edit((m) => (m.metadata.covers = [{ id: 1 }]))).rejects.toThrow("cover");
  });
});
