import { useState } from "react";

type EngineHealth = {
  status: string;
  api_version: string;
  engine_version: string;
};

export default function App() {
  const [health, setHealth] = useState<EngineHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function checkEngine() {
    setChecking(true);
    setError(null);
    try {
      // Development smoke test. In packaged builds, use the Rust-managed
      // sidecar bridge and never expose the session token to this WebView.
      const response = await fetch("http://127.0.0.1:8765/health");
      if (!response.ok) throw new Error(`Engine returned HTTP ${response.status}`);
      setHealth((await response.json()) as EngineHealth);
    } catch (err) {
      setHealth(null);
      setError(err instanceof Error ? err.message : "Could not reach AI engine");
    } finally {
      setChecking(false);
    }
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand-mark">P</div>
        <div>
          <strong>Poster Editor</strong>
          <span className="muted">Local creative workspace</span>
        </div>
        <div className="topbar-spacer" />
        <span className="offline-pill"><span /> Offline-first</span>
      </header>

      <section className="welcome">
        <p className="eyebrow">FOUNDATION · 0.1.0</p>
        <h1>Make every element editable.</h1>
        <p className="intro">
          Import a flattened poster, recover its text and visual elements,
          then refine every layer in a hands-on editor.
        </p>
        <div className="actions">
          <button className="primary" disabled>Import poster · coming next</button>
          <button className="secondary" onClick={checkEngine} disabled={checking}>
            {checking ? "Checking…" : "Check local AI engine"}
          </button>
        </div>
        {health && (
          <div className="status success">
            Engine online · API {health.api_version} · Engine {health.engine_version}
          </div>
        )}
        {error && <div className="status error">Engine unavailable: {error}</div>}
      </section>

      <section className="workspace-preview" aria-label="Editor foundation preview">
        <aside className="panel layers">
          <div className="panel-heading">Layers <span>0</span></div>
          <div className="empty-state">Your poster layers will appear here.</div>
        </aside>
        <div className="canvas-area">
          <div className="canvas-toolbar"><span>Untitled project</span><span>100%</span></div>
          <div className="canvas-placeholder">
            <div className="poster-outline">
              <span className="poster-icon">＋</span>
              <strong>Your canvas</strong>
              <small>Import an image to begin</small>
            </div>
          </div>
        </div>
        <aside className="panel inspector">
          <div className="panel-heading">Properties</div>
          <div className="empty-state">Select a layer to edit its properties.</div>
        </aside>
      </section>
      <footer>Designed for local processing. Your artwork stays on your device.</footer>
    </main>
  );
}
