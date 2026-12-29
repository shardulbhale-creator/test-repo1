import { useState, useMemo } from "react";
import "./AnatomyAtelierLab.css";

const ANATOMY_ATELIER_URL = "https://anatomyatelier.org/";

export default function AnatomyAtelierLab({ onAwardXp, onSaveNote }) {
  const [reloadKey, setReloadKey] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  // Default ON: locks the frame to the top 3D study workspace and hides bottom ad/SEO sections
  const [focusStudyMode, setFocusStudyMode] = useState(true);

  // Memoize iframe so toolbar toggles (like fullscreen) never recreate the WebGL context.
  // Strict sandbox omits allow-popups & allow-top-navigation so gambling/ad redirects are blocked.
  const atelierFrame = useMemo(() => {
    if (isPaused) return null;
    return (
      <iframe
        key={`${reloadKey}-${focusStudyMode ? "focus" : "full"}`}
        src={ANATOMY_ATELIER_URL}
        title="Anatomy Atelier — Interactive 3D Human Anatomy Explorer"
        className={`aa-iframe ${focusStudyMode ? "is-focus-mode" : ""}`}
        loading="lazy"
        scrolling={focusStudyMode ? "no" : "yes"}
        sandbox="allow-scripts allow-same-origin"
        allow="fullscreen; xr-spatial-tracking"
        allowFullScreen
        referrerPolicy="no-referrer-when-downgrade"
        onLoad={() => {
          setIsLoaded(true);
          if (onAwardXp) onAwardXp(10);
        }}
      />
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPaused, reloadKey, focusStudyMode]);

  function handleReload() {
    setIsLoaded(false);
    setIsPaused(false);
    setReloadKey((k) => k + 1);
  }

  function handleTogglePause() {
    setIsPaused((prev) => {
      const next = !prev;
      if (next) setIsLoaded(false);
      return next;
    });
  }

  function handleSaveNote() {
    if (!onSaveNote) return;
    onSaveNote(
      "Anatomy Atelier — 3D Study Session",
      `### 🫀 Anatomy Atelier (Interactive 3D Human Anatomy Explorer)\n\n- **Resource**: [${ANATOMY_ATELIER_URL}](${ANATOMY_ATELIER_URL})\n- **Tip**: Use this alongside **3D Anatomy Lab (Cogni Anatomy)** to compare anatomical layers, landmarks, and spatial relationships.\n\n#### My Key Observations:\n- Structure: \n- Relations / Neurovascular supply: \n- Clinical correlation: `,
      "Anatomy"
    );
  }

  return (
    <div className={`aa-shell ${isFullscreen ? "is-fullscreen" : ""}`}>
      <header className="aa-toolbar">
        <div className="aa-toolbar-left">
          <div className="aa-badge-icon">🫀</div>
          <div className="aa-title-group">
            <h2>Anatomy Atelier</h2>
            <span>Interactive 3D Human Anatomy Explorer · MBBS Companion</span>
          </div>
        </div>

        <div className="aa-toolbar-actions">
          <button
            type="button"
            className={`aa-btn ${focusStudyMode ? "active" : ""}`}
            onClick={() => {
              setIsLoaded(false);
              setFocusStudyMode((v) => !v);
            }}
            title={
              focusStudyMode
                ? "Study Focus Mode ON — bottom ad/SEO sections hidden and popups blocked"
                : "Full scroll enabled"
            }
          >
            {focusStudyMode ? "🎯 Study Focus ON" : "↕ Full Scroll"}
          </button>

          <button
            type="button"
            className={`aa-btn ${isPaused ? "resume" : "pause"}`}
            onClick={handleTogglePause}
            title={isPaused ? "Resume 3D Viewer" : "Pause 3D Viewer to save GPU & laptop fan"}
          >
            {isPaused ? "▶ Resume 3D" : "⏸ Pause 3D"}
          </button>

          <button
            type="button"
            className="aa-btn"
            onClick={handleReload}
            title="Reload Anatomy Atelier"
          >
            ↻ Reload
          </button>

          <button
            type="button"
            className="aa-btn"
            onClick={handleSaveNote}
            title="Save study session note (+20 XP)"
          >
            💾 Save Note
          </button>

          <button
            type="button"
            className={`aa-btn ${isFullscreen ? "active" : ""}`}
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? "Exit Fullscreen" : "Expand Fullscreen"}
          >
            {isFullscreen ? "⤡ Exit" : "⛶ Fullscreen"}
          </button>

          <a
            href={ANATOMY_ATELIER_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="aa-btn primary"
            title="Open Anatomy Atelier directly in a new tab"
          >
            ↗ Open New Tab
          </a>
        </div>
      </header>

      <div className="aa-viewport">
        {isPaused ? (
          <div className="aa-paused-state">
            <div className="aa-paused-icon">⏸</div>
            <h3>Anatomy Atelier 3D Paused</h3>
            <p>
              WebGL rendering is paused to reduce CPU/GPU usage and keep your laptop cool.
              Your existing <strong>3D Anatomy Lab</strong> remains completely untouched.
            </p>
            <div className="aa-paused-actions">
              <button
                type="button"
                className="aa-btn primary"
                onClick={handleTogglePause}
              >
                ▶ Resume 3D Explorer
              </button>
              <a
                href={ANATOMY_ATELIER_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="aa-btn"
              >
                ↗ Open in New Tab
              </a>
            </div>
          </div>
        ) : (
          <>
            {!isLoaded && (
              <div className="aa-loading-overlay">
                <div className="aa-spinner" />
                <strong>Loading Anatomy Atelier 3D...</strong>
                <span>If loading feels slow on your network, click “Open New Tab” above.</span>
              </div>
            )}
            {atelierFrame}
          </>
        )}
      </div>

      <footer className="aa-footer-bar">
        <span>
          Source: <a href={ANATOMY_ATELIER_URL} target="_blank" rel="noopener noreferrer">anatomyatelier.org</a> · Popups blocked &amp; bottom ads hidden in Study Focus Mode.
        </span>
        <span>For 100% ad-free 3D anatomy, use the main <strong>3D Anatomy Lab</strong> tab.</span>
      </footer>
    </div>
  );
}
