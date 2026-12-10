import { create } from "zustand";
import type { Doc, LayerPatch } from "./model";
import { patchLayer } from "./model";

export type Asset = { blob: Blob; url: string; image: HTMLImageElement };
export type Tool = "select" | "text" | "cutout";
const HISTORY_LIMIT = 100;

type State = {
  doc: Doc | null;
  assets: Record<string, Asset>;
  selectedId: string | null;
  tool: Tool;
  busy: string | null;
  message: { kind: "info" | "error"; text: string } | null;
  dirty: boolean;
  past: Doc[];
  future: Doc[];
  lastEdit: { key: string; at: number } | null;

  open: (doc: Doc, assets: Record<string, Asset>, dirty: boolean) => void;
  addAssets: (assets: Record<string, Asset>) => void;
  /** Record an undoable change. Rapid changes sharing a `mergeKey` become one undo step. */
  commit: (change: (doc: Doc) => Doc, mergeKey?: string) => void;
  patch: (id: string, patch: LayerPatch) => void;
  undo: () => void;
  redo: () => void;
  select: (id: string | null) => void;
  set: (partial: Partial<Pick<State, "tool" | "busy" | "message" | "dirty">>) => void;
};

export const useStore = create<State>()((set, get) => ({
  doc: null,
  assets: {},
  selectedId: null,
  tool: "select",
  busy: null,
  message: null,
  dirty: false,
  past: [],
  future: [],
  lastEdit: null,

  open: (doc, assets, dirty) => {
    for (const asset of Object.values(get().assets)) URL.revokeObjectURL(asset.url);
    set({ doc, assets, dirty, selectedId: null, tool: "select", past: [], future: [], lastEdit: null });
  },

  addAssets: (assets) => set((s) => ({ assets: { ...s.assets, ...assets } })),

  commit: (change, mergeKey) =>
    set((s) => {
      if (!s.doc) return s;
      const doc = change(s.doc);
      if (doc === s.doc) return s;
      const now = Date.now();
      const merge = !!mergeKey && s.lastEdit?.key === mergeKey && now - s.lastEdit.at < 800;
      return {
        doc,
        dirty: true,
        past: merge ? s.past : [...s.past, s.doc].slice(-HISTORY_LIMIT),
        future: [],
        lastEdit: mergeKey ? { key: mergeKey, at: now } : null,
      };
    }),

  patch: (id, patch) =>
    get().commit((doc) => patchLayer(doc, id, patch), `${id}:${Object.keys(patch).join()}`),

  undo: () =>
    set((s) => {
      const previous = s.past[s.past.length - 1];
      if (!s.doc || !previous) return s;
      return {
        doc: previous,
        past: s.past.slice(0, -1),
        future: [s.doc, ...s.future],
        dirty: true,
        lastEdit: null,
      };
    }),

  redo: () =>
    set((s) => {
      const next = s.future[0];
      if (!s.doc || !next) return s;
      return {
        doc: next,
        past: [...s.past, s.doc],
        future: s.future.slice(1),
        dirty: true,
        lastEdit: null,
      };
    }),

  select: (id) => set({ selectedId: id }),
  set: (partial) => set(partial),
}));
