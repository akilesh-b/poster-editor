import { FAMILIES, textWidth } from "./fonts";
import type { TextLayer } from "./model";
import { duplicateLayer, moveLayer, removeLayer } from "./model";
import { useStore } from "./store";

export function LayersPanel() {
  const doc = useStore((s) => s.doc)!;
  const selectedId = useStore((s) => s.selectedId);
  const select = useStore((s) => s.select);
  const patch = useStore((s) => s.patch);
  return (
    <aside className="panel layers">
      <h2>
        Layers <span>{doc.layers.length}</span>
      </h2>
      {doc.layers.length === 0 && (
        <p className="hint">Nothing here yet. Use Mark text or Cut out to pick things off the poster.</p>
      )}
      <ul>
        {[...doc.layers].reverse().map((layer) => (
          <li key={layer.id} className={layer.id === selectedId ? "selected" : ""}>
            <button
              className="layer-name"
              aria-pressed={layer.id === selectedId}
              onClick={() => select(layer.id)}
            >
              <span className="kind">{layer.type === "text" ? "T" : "▣"}</span>
              <span className="label">
                {layer.type === "text" ? layer.text.trim() || layer.name : layer.name}
              </span>
            </button>
            <button
              title={layer.locked ? "Unlock" : "Lock"}
              aria-label={`${layer.locked ? "Unlock" : "Lock"} ${layer.name}`}
              className={layer.locked ? "on" : ""}
              onClick={() => patch(layer.id, { locked: !layer.locked })}
            >
              {layer.locked ? "Locked" : "Lock"}
            </button>
            <button
              title={layer.visible ? "Hide" : "Show"}
              aria-label={`${layer.visible ? "Hide" : "Show"} ${layer.name}`}
              className={layer.visible ? "" : "on"}
              onClick={() => patch(layer.id, { visible: !layer.visible })}
            >
              {layer.visible ? "Hide" : "Show"}
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}

export function Inspector() {
  const layer = useStore((s) => s.doc?.layers.find((l) => l.id === s.selectedId));
  const patch = useStore((s) => s.patch);
  const commit = useStore((s) => s.commit);
  const select = useStore((s) => s.select);
  if (!layer) {
    return (
      <aside className="panel inspector">
        <h2>Properties</h2>
        <p className="hint">Select a layer to change it. Dashed boxes on the poster are editable text.</p>
      </aside>
    );
  }
  const fromPoster = !!layer.coverId;
  return (
    <aside className="panel inspector">
      <h2>{layer.type === "text" ? "Text" : "Image"}</h2>
      {/* The key gives every layer its own fields, so focus and drafts never leak across. */}
      <fieldset disabled={layer.locked} key={layer.id}>
        {layer.type === "text" && <TextFields layer={layer} />}
        <div className="row">
          <NumberField label="X" value={layer.x} onChange={(x) => patch(layer.id, { x })} />
          <NumberField label="Y" value={layer.y} onChange={(y) => patch(layer.id, { y })} />
        </div>
        <div className="row">
          <NumberField label="Width" min={4} value={layer.width} onChange={(width) => patch(layer.id, { width })} />
          <NumberField label="Rotation" value={layer.rotation} onChange={(rotation) => patch(layer.id, { rotation })} />
        </div>
        <label>
          Opacity
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={layer.opacity}
            onChange={(e) => patch(layer.id, { opacity: Number(e.target.value) })}
          />
        </label>
        <div className="row">
          <button onClick={() => commit((d) => moveLayer(d, layer.id, 1))}>Bring forward</button>
          <button onClick={() => commit((d) => moveLayer(d, layer.id, -1))}>Send back</button>
        </div>
        <div className="row">
          <button
            onClick={() => {
              const id = crypto.randomUUID();
              commit((d) => duplicateLayer(d, layer.id, id));
              select(id);
            }}
          >
            Duplicate
          </button>
          <button
            className="danger"
            title={fromPoster ? "Erase this from the poster" : "Delete this layer"}
            onClick={() => {
              commit((d) => removeLayer(d, layer.id, true));
              select(null);
            }}
          >
            Delete
          </button>
        </div>
        {layer.type === "text" && layer.pristine && (
          <button
            className="wide"
            title="Leave these pixels as they are and stop treating them as text"
            onClick={() => {
              commit((d) => removeLayer(d, layer.id, false));
              select(null);
            }}
          >
            Not text, ignore it
          </button>
        )}
      </fieldset>
    </aside>
  );
}

function TextFields({ layer }: { layer: TextLayer }) {
  const patchLayer = useStore((s) => s.patch);
  // Text taken off a poster was one line, so let its box grow instead of wrapping it.
  const patch = (id: string, change: Partial<TextLayer>) => {
    const width = layer.coverId ? Math.max(layer.width, textWidth({ ...layer, ...change })) : layer.width;
    patchLayer(id, { ...change, width });
  };
  const families = FAMILIES.includes(layer.fontFamily) ? FAMILIES : [layer.fontFamily, ...FAMILIES];
  return (
    <>
      <label>
        Words
        <textarea
          id="text-input"
          rows={3}
          value={layer.text}
          onChange={(e) => patch(layer.id, { text: e.target.value })}
        />
      </label>
      {layer.pristine && (
        <p className="hint">Still the original pixels. Your first change switches it to the closest matching font.</p>
      )}
      <label>
        Font
        <select value={layer.fontFamily} onChange={(e) => patch(layer.id, { fontFamily: e.target.value })}>
          {families.map((family) => (
            <option key={family}>{family}</option>
          ))}
        </select>
      </label>
      <div className="row">
        <NumberField label="Size" min={4} value={layer.fontSize} onChange={(fontSize) => patch(layer.id, { fontSize })} />
        <NumberField label="Spacing" value={layer.letterSpacing} onChange={(letterSpacing) => patch(layer.id, { letterSpacing })} />
      </div>
      <div className="row">
        <label>
          Weight
          <select
            value={layer.fontWeight}
            onChange={(e) => patch(layer.id, { fontWeight: e.target.value === "700" ? 700 : 400 })}
          >
            <option value={400}>Regular</option>
            <option value={700}>Bold</option>
          </select>
        </label>
        <label>
          Align
          <select
            value={layer.textAlign}
            onChange={(e) => patch(layer.id, { textAlign: e.target.value as TextLayer["textAlign"] })}
          >
            <option value="left">Left</option>
            <option value="center">Center</option>
            <option value="right">Right</option>
          </select>
        </label>
      </div>
      <label>
        Colour
        <input type="color" value={layer.color} onChange={(e) => patch(layer.id, { color: e.target.value })} />
      </label>
    </>
  );
}

function NumberField(props: { label: string; value: number; min?: number; onChange: (v: number) => void }) {
  return (
    <label>
      {props.label}
      <input
        type="number"
        min={props.min}
        value={Math.round(props.value * 10) / 10}
        onChange={(e) => {
          const value = e.target.valueAsNumber;
          if (Number.isFinite(value) && value >= (props.min ?? -Infinity)) props.onChange(value);
        }}
      />
    </label>
  );
}
