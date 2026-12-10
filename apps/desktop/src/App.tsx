import { useEffect, useRef, useState } from "react";
import { addImage, addText, exportImage, openFile, saveProject } from "./actions";
import { Canvas, type CanvasHandle } from "./Canvas";
import { moveLayer, removeLayer } from "./model";
import { Inspector, LayersPanel } from "./Panels";
import { useStore, type Tool } from "./store";

const OPEN_TYPES = "image/png,image/jpeg,image/webp,.posterproj";

export default function App() {
  const doc = useStore((s) => s.doc);
  const tool = useStore((s) => s.tool);
  const busy = useStore((s) => s.busy);
  const message = useStore((s) => s.message);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const { set, undo, redo } = useStore.getState();
  const canvas = useRef<CanvasHandle>(null);
  const openInput = useRef<HTMLInputElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [dropping, setDropping] = useState(false);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (useStore.getState().dirty) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    if (message?.kind !== "info") return;
    const timer = setTimeout(() => set({ message: null }), 6000);
    return () => clearTimeout(timer);
  }, [message, set]);

  const toolButton = (name: Tool, label: string, title: string) => (
    <button
      className={tool === name ? "on" : ""}
      aria-pressed={tool === name}
      title={title}
      onClick={() => set({ tool: name })}
    >
      {label}
    </button>
  );

  return (
    <div
      className="app"
      onDragOver={(e) => {
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropping(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDropping(false);
        const file = e.dataTransfer.files[0];
        if (file) void openFile(file);
      }}
    >
      <header>
        <strong className="brand">Poster Editor</strong>
        <button onClick={() => openInput.current?.click()}>Open</button>
        {doc && (
          <>
            <button onClick={() => void saveProject()}>Save project</button>
            <i />
            <button disabled={!canUndo} onClick={undo}>Undo</button>
            <button disabled={!canRedo} onClick={redo}>Redo</button>
            <i />
            {toolButton("select", "Select", "Select and move layers (V)")}
            {toolButton("text", "Mark text", "Drag a box around a line of text that was missed (T)")}
            {toolButton("cutout", "Cut out", "Drag a box around an object to lift it off the poster (C)")}
            <i />
            <button onClick={addText}>Add text</button>
            <button onClick={() => imageInput.current?.click()}>Add image</button>
            <span className="grow" />
            <button onClick={() => void exportImage(() => canvas.current!.render(), "image/jpeg")}>
              Export JPG
            </button>
            <button
              className="primary"
              onClick={() => void exportImage(() => canvas.current!.render(), "image/png")}
            >
              Export PNG
            </button>
          </>
        )}
      </header>

      {doc ? (
        <main className="workspace">
          <LayersPanel />
          <Canvas ref={canvas} />
          <Inspector />
        </main>
      ) : (
        <main className="start">
          <h1>Change one thing on a poster. Keep the rest.</h1>
          <p>
            Open a finished poster image. Poster Editor finds the text so you can fix a price, a date
            or a name, and leaves every other pixel alone.
          </p>
          <button className="primary big" onClick={() => openInput.current?.click()}>
            Open a poster
          </button>
          <small>or drop a PNG, JPEG, WebP or .posterproj file here. Nothing leaves your computer.</small>
        </main>
      )}

      {tool !== "select" && !busy && (
        <div className="toast" role="status">
          {tool === "text" ? "Drag a box around one line of text." : "Drag a box around one object."}
          <button onClick={() => set({ tool: "select" })}>Cancel</button>
        </div>
      )}
      {message && tool === "select" && !busy && (
        <div className={`toast ${message.kind}`} role={message.kind === "error" ? "alert" : "status"}>
          {message.text}
          <button onClick={() => set({ message: null })}>Dismiss</button>
        </div>
      )}
      {busy && <div className="busy" role="status"><div>{busy}</div></div>}
      {dropping && <div className="busy drop"><div>Drop to open</div></div>}

      <input
        ref={openInput}
        type="file"
        hidden
        accept={OPEN_TYPES}
        data-testid="open-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void openFile(file);
        }}
      />
      <input
        ref={imageInput}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void addImage(file);
        }}
      />
    </div>
  );
}

function onKey(e: KeyboardEvent) {
  const s = useStore.getState();
  if (!s.doc || s.busy) return;
  const key = e.key.toLowerCase();
  const command = e.ctrlKey || e.metaKey;
  if (command && key === "s") {
    e.preventDefault();
    void saveProject();
    return;
  }
  const target = e.target as HTMLElement;
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
  if (command && (key === "z" || key === "y")) {
    // Fields are driven by the document, so the browser's own undo would fight with ours.
    e.preventDefault();
    if (key === "y" || e.shiftKey) s.redo();
    else s.undo();
    return;
  }
  if (typing || command || e.altKey) return;
  if (key === "v") s.set({ tool: "select" });
  else if (key === "t") s.set({ tool: "text" });
  else if (key === "c") s.set({ tool: "cutout" });
  else if (key === "escape") {
    s.set({ tool: "select" });
    s.select(null);
  }
  const layer = s.doc.layers.find((l) => l.id === s.selectedId);
  if (!layer || layer.locked) return;
  const step = e.shiftKey ? 10 : 1;
  if (key === "delete" || key === "backspace") {
    e.preventDefault();
    s.commit((d) => removeLayer(d, layer.id, true));
    s.select(null);
  } else if (key === "]") s.commit((d) => moveLayer(d, layer.id, 1));
  else if (key === "[") s.commit((d) => moveLayer(d, layer.id, -1));
  else if (key.startsWith("arrow")) {
    e.preventDefault();
    if (key === "arrowleft") s.patch(layer.id, { x: layer.x - step });
    if (key === "arrowright") s.patch(layer.id, { x: layer.x + step });
    if (key === "arrowup") s.patch(layer.id, { y: layer.y - step });
    if (key === "arrowdown") s.patch(layer.id, { y: layer.y + step });
  }
}
