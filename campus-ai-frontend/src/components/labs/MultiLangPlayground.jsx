import { useState, useRef, useEffect, useMemo } from "react";
import "./MultiLangPlayground.css";
import { getAuthHeaders } from "../../services/cloudSyncService";
import { buildWebPreviewSrcDoc, insertSnippetIntoHtml } from "../../utils/webPreviewBuilder";
import MediaInsertModal from "./MediaInsertModal";
import SmartCodeTextarea from "./SmartCodeTextarea";

const LANGUAGES = [
  {
    id: "web",
    label: "Web",
    shortMeta: "HTML · CSS · JS",
    icon: "🌐",
    fileLabel: "index.html",
    accent: "#3b82f6",
  },
  {
    id: "python310",
    label: "Python 3.10",
    shortMeta: "CPython Runtime",
    icon: "🐍",
    fileLabel: "main.py",
    accent: "#38bdf8",
  },
  {
    id: "python39-ml",
    label: "Python 3.9 (ML)",
    shortMeta: "NumPy · Pandas",
    icon: "🤖",
    fileLabel: "ml_lab.py",
    accent: "#a855f7",
  },
  {
    id: "javascript",
    label: "JavaScript",
    shortMeta: "ES2024 · Node/VM",
    icon: "JS",
    fileLabel: "script.js",
    accent: "#eab308",
  },
  {
    id: "sql",
    label: "SQL",
    shortMeta: "SQLite 3 DB",
    icon: "🗄️",
    fileLabel: "query.sql",
    accent: "#10b981",
  },
  {
    id: "cpp",
    label: "C++",
    shortMeta: "g++ 17",
    icon: "C++",
    fileLabel: "main.cpp",
    accent: "#06b6d4",
  },
  {
    id: "c",
    label: "C (gcc)",
    shortMeta: "gcc C11",
    icon: "C",
    fileLabel: "main.c",
    accent: "#60a5fa",
  },
];

const STARTER_WEB = {
  html: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Campus AI Web Lab</title>
</head>
<body>
  <div class="card">
    <span class="badge">LIVE PREVIEW</span>
    <h1>Hello, Developer!</h1>
    <p>Edit HTML, CSS, or JavaScript on the left and click <strong>Run Code</strong>.</p>
    <button id="countBtn" onclick="increment()">Clicked: 0 times</button>
  </div>
</body>
</html>`,
  css: `body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  font-family: 'Segoe UI', system-ui, sans-serif;
  background: linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%);
  color: #0f172a;
}

.card {
  max-width: 420px;
  padding: 28px 32px;
  border-radius: 16px;
  background: #ffffff;
  box-shadow: 0 20px 45px rgba(15, 23, 42, 0.12);
  text-align: center;
}

.badge {
  display: inline-block;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 800;
  letter-spacing: 0.8px;
  background: #dbeafe;
  color: #1d4ed8;
}

h1 { margin: 12px 0 8px; font-size: 26px; }
p { color: #475569; line-height: 1.5; }

button {
  margin-top: 12px;
  padding: 10px 20px;
  border: none;
  border-radius: 10px;
  background: #2563eb;
  color: #fff;
  font-weight: 700;
  cursor: pointer;
}

button:hover { background: #1d4ed8; }`,
  js: `let count = 0;

function increment() {
  count += 1;
  const btn = document.getElementById("countBtn");
  btn.textContent = "Clicked: " + count + (count === 1 ? " time" : " times");
  console.log("Counter updated ->", count);
}

console.log("Campus AI Web Playground ready!");`,
};

const STARTER_CODE = {
  python310: `# Python 3.10 — Campus AI Code Playground
def two_sum(nums, target):
    seen = {}
    for i, num in enumerate(nums):
        comp = target - num
        if comp in seen:
            return [seen[comp], i]
        seen[num] = i
    return []

nums = [2, 7, 11, 15]
target = 9
print(f"Input: nums={nums}, target={target}")
print(f"Two Sum indices -> {two_sum(nums, target)}")
`,
  "python39-ml": `# Python 3.9 (ML) — Data Science & Stats Lab
# Uses NumPy & Pandas locally; automatically uses stdlib statistics on lightweight cloud runners
import statistics

names = ["Shardul", "Aarav", "Ananya", "Rohan", "Priya", "Kabir"]
scores = [86, 92, 78, 95, 89, 91]

try:
    import numpy as np
    import pandas as pd

    arr = np.array(scores)
    df = pd.DataFrame({
        "Student": names,
        "Score": arr,
        "Status": np.where(arr >= 85, "Distinction", "Pass"),
    })
    print("=== Cohort Summary (NumPy + Pandas) ===")
    print(df.to_string(index=False))
    print(f"\\nMean: {arr.mean():.2f} | Std Dev: {arr.std():.2f} | Max: {arr.max()} | Min: {arr.min()}")
except ImportError:
    print("=== Cohort Summary (Python 3.9 Stats Engine) ===")
    print(f"{'Student':<10} {'Score':>5}  Status")
    for n, s in zip(names, scores):
        status = "Distinction" if s >= 85 else "Pass"
        print(f"{n:<10} {s:>5}  {status}")
    print(f"\\nMean: {statistics.mean(scores):.2f} | Std Dev: {statistics.pstdev(scores):.2f} | Max: {max(scores)} | Min: {min(scores)}")
    print("Note: Connect the local FastAPI backend for NumPy / Pandas / SciPy.")
`,
  javascript: `// JavaScript (ES2024) — Campus AI Code Playground
const students = [
  { name: "Shardul", xp: 520 },
  { name: "Aarav", xp: 450 },
  { name: "Ananya", xp: 610 },
  { name: "Rohan", xp: 390 },
];

const ranked = [...students].sort((a, b) => b.xp - a.xp);
console.log("Leaderboard:");
ranked.forEach((s, i) => {
  console.log(\`#\${i + 1} \${s.name} — \${s.xp} XP\`);
});

const avg = students.reduce((sum, s) => sum + s.xp, 0) / students.length;
console.log("\\nAverage XP:", avg.toFixed(1));
`,
  sql: `-- SQLite 3 Sandbox
-- Available tables: students, courses, enrollments

SELECT
    s.name,
    s.department,
    c.code,
    c.title,
    e.grade,
    e.score
FROM enrollments e
JOIN students s ON s.id = e.student_id
JOIN courses c ON c.code = e.course_code
WHERE e.score >= 85
ORDER BY e.score DESC;
`,
  cpp: `// C++17 (g++) — Campus AI Code Playground
#include <iostream>
#include <vector>
#include <algorithm>
using namespace std;

int main() {
    vector<int> nums = {42, 7, 19, 3, 25, 11};
    sort(nums.begin(), nums.end());

    cout << "Sorted Array: ";
    for (int x : nums) cout << x << " ";
    cout << endl;

    int sum = 0;
    for (int x : nums) sum += x;
    cout << "Sum = " << sum << ", Min = " << nums.front() << ", Max = " << nums.back() << endl;
    return 0;
}
`,
  c: `// C11 (gcc) — Campus AI Code Playground
#include <stdio.h>

int fibonacci(int n) {
    if (n <= 1) return n;
    return fibonacci(n - 1) + fibonacci(n - 2);
}

int main(void) {
    int terms = 10;
    printf("Fibonacci Series (%d terms):\\n", terms);
    for (int i = 0; i < terms; i++) {
        printf("%d ", fibonacci(i));
    }
    printf("\\n");
    return 0;
}
`,
};

const STORAGE_KEY_PREFIX = "campus-ai-ide-v1:";

function loadDraft(key, fallback) {
  try {
    const val = localStorage.getItem(STORAGE_KEY_PREFIX + key);
    return val !== null ? val : fallback;
  } catch {
    return fallback;
  }
}

function saveDraft(key, value) {
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + key, value);
  } catch {
    // ignore quota issues
  }
}

function runJsInBrowser(code) {
  const started = performance.now();
  const logs = [];
  const errs = [];
  const fmt = (args) =>
    args
      .map((a) => {
        if (typeof a === "object" && a !== null) {
          try {
            return JSON.stringify(a, null, 2);
          } catch {
            return String(a);
          }
        }
        return String(a);
      })
      .join(" ");

  const fakeConsole = {
    log: (...args) => logs.push(fmt(args)),
    info: (...args) => logs.push(fmt(args)),
    warn: (...args) => logs.push(`[WARN] ${fmt(args)}`),
    error: (...args) => errs.push(fmt(args)),
  };

  try {
    const fn = new Function("console", code);
    const ret = fn(fakeConsole);
    if (ret !== undefined && logs.length === 0) logs.push(fmt([ret]));
    return {
      success: errs.length === 0,
      engine: "Browser JS Sandbox (Instant)",
      stdout: logs.join("\n"),
      stderr: errs.join("\n"),
      exitCode: errs.length === 0 ? 0 : 1,
      executionTimeMs: Math.round((performance.now() - started) * 10) / 10,
    };
  } catch (err) {
    return {
      success: false,
      engine: "Browser JS Sandbox (Instant)",
      stdout: logs.join("\n"),
      stderr: err?.stack || err?.message || String(err),
      exitCode: 1,
      executionTimeMs: Math.round((performance.now() - started) * 10) / 10,
    };
  }
}

export default function MultiLangPlayground({ onAwardXp, onSaveNote }) {
  const [languageId, setLanguageId] = useState(() => loadDraft("last-lang", "web"));
  const [isLangMenuOpen, setIsLangMenuOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Web 3-file editor state
  const [webTab, setWebTab] = useState("html"); // 'html' | 'css' | 'js'
  const [webHtml, setWebHtml] = useState(() => loadDraft("web-html", STARTER_WEB.html));
  const [webCss, setWebCss] = useState(() => loadDraft("web-css", STARTER_WEB.css));
  const [webJs, setWebJs] = useState(() => loadDraft("web-js", STARTER_WEB.js));
  const [renderedWeb, setRenderedWeb] = useState(() => ({
    html: loadDraft("web-html", STARTER_WEB.html),
    css: loadDraft("web-css", STARTER_WEB.css),
    js: loadDraft("web-js", STARTER_WEB.js),
  }));
  const [previewKey, setPreviewKey] = useState(1);
  const [webConsoleLogs, setWebConsoleLogs] = useState([]);
  const [showWebConsole, setShowWebConsole] = useState(false);
  const [isMediaOpen, setIsMediaOpen] = useState(false);

  // Non-web code drafts keyed by language
  const [codeDrafts, setCodeDrafts] = useState(() => ({
    python310: loadDraft("python310", STARTER_CODE.python310),
    "python39-ml": loadDraft("python39-ml", STARTER_CODE["python39-ml"]),
    javascript: loadDraft("javascript", STARTER_CODE.javascript),
    sql: loadDraft("sql", STARTER_CODE.sql),
    cpp: loadDraft("cpp", STARTER_CODE.cpp),
    c: loadDraft("c", STARTER_CODE.c),
  }));

  const [stdinText, setStdinText] = useState("");
  const [showStdin, setShowStdin] = useState(false);

  // Execution result state
  const [isRunning, setIsRunning] = useState(false);
  const [runResult, setRunResult] = useState(null);
  const [copiedOutput, setCopiedOutput] = useState(false);

  // Editor preferences
  const [fontSize, setFontSize] = useState(14);
  const [tabSize, setTabSize] = useState(4);
  const [wordWrap, setWordWrap] = useState(false);
  const [autoRunWeb, setAutoRunWeb] = useState(false);
  const [suggestionsEnabled, setSuggestionsEnabled] = useState(true);
  const [cursorPos, setCursorPos] = useState({ line: 1, col: 1 });

  // Resizable split pane (%)
  const [splitPct, setSplitPct] = useState(55);
  const splitContainerRef = useRef(null);
  const isDraggingRef = useRef(false);

  const gutterRef = useRef(null);
  const textareaRef = useRef(null);
  const langMenuRef = useRef(null);
  const settingsRef = useRef(null);

  const activeLang = useMemo(
    () => LANGUAGES.find((l) => l.id === languageId) || LANGUAGES[0],
    [languageId]
  );

  // Persist drafts cleanly
  useEffect(() => {
    saveDraft("last-lang", languageId);
  }, [languageId]);

  useEffect(() => {
    saveDraft("web-html", webHtml);
    saveDraft("web-css", webCss);
    saveDraft("web-js", webJs);
  }, [webHtml, webCss, webJs]);

  useEffect(() => {
    Object.entries(codeDrafts).forEach(([k, v]) => saveDraft(k, v));
  }, [codeDrafts]);

  // Close popovers on outside click
  useEffect(() => {
    function handleOutside(e) {
      if (langMenuRef.current && !langMenuRef.current.contains(e.target)) {
        setIsLangMenuOpen(false);
      }
      if (settingsRef.current && !settingsRef.current.contains(e.target)) {
        setIsSettingsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  // Capture console logs from sandboxed Web preview iframe
  useEffect(() => {
    function onMsg(event) {
      if (event.data && event.data.source === "campus-web-preview") {
        setWebConsoleLogs((prev) => [
          ...prev.slice(-49),
          { type: event.data.level || "log", text: event.data.text },
        ]);
      }
    }
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  // Resizable split drag handlers
  useEffect(() => {
    function onMove(e) {
      if (!isDraggingRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.min(78, Math.max(28, pct)));
    }
    function onUp() {
      isDraggingRef.current = false;
      document.body.style.cursor = "";
    }
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, []);

  const currentCode =
    languageId === "web"
      ? webTab === "html"
        ? webHtml
        : webTab === "css"
        ? webCss
        : webJs
      : codeDrafts[languageId] || "";

  function updateCurrentCode(val) {
    if (languageId === "web") {
      if (webTab === "html") setWebHtml(val);
      else if (webTab === "css") setWebCss(val);
      else setWebJs(val);
    } else {
      setCodeDrafts((prev) => ({ ...prev, [languageId]: val }));
    }
  }

  const lineCount = Math.max(1, currentCode.split("\n").length);

  // Debounced live preview when Auto-Run Preview is enabled
  useEffect(() => {
    if (!autoRunWeb || languageId !== "web") return undefined;
    const t = setTimeout(() => {
      setRenderedWeb({ html: webHtml, css: webCss, js: webJs });
    }, 280);
    return () => clearTimeout(t);
  }, [autoRunWeb, languageId, webHtml, webCss, webJs]);

  // Build resilient sandboxed Web preview srcDoc
  const webSrcDoc = useMemo(
    () => buildWebPreviewSrcDoc(renderedWeb.html, renderedWeb.css, renderedWeb.js, "campus-web-preview"),
    [renderedWeb]
  );

  function handleInsertMedia(snippet) {
    const updatedHtml = insertSnippetIntoHtml(webHtml, snippet);
    setWebHtml(updatedHtml);
    setWebTab("html");
    setWebConsoleLogs([]);
    setRenderedWeb({ html: updatedHtml, css: webCss, js: webJs });
    setPreviewKey((k) => k + 1);
    if (onAwardXp) onAwardXp(5);
  }

  async function handleRunCode() {
    if (languageId === "web") {
      setWebConsoleLogs([]);
      setRenderedWeb({ html: webHtml, css: webCss, js: webJs });
      setPreviewKey((k) => k + 1);
      if (onAwardXp) onAwardXp(5);
      return;
    }

    const codeToRun = codeDrafts[languageId] || "";
    if (!codeToRun.trim()) return;

    setIsRunning(true);
    setRunResult(null);

    try {
      const resp = await fetch("/api/run", {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          language: languageId,
          code: codeToRun,
          stdin: stdinText,
        }),
      });

      if (resp.ok) {
        const data = await resp.json();
        setRunResult(data);
        if (data.success && onAwardXp) onAwardXp(10);
        return;
      }

      // If JavaScript backend endpoint returned error, still run cleanly in browser VM
      if (languageId === "javascript") {
        const localRes = runJsInBrowser(codeToRun);
        setRunResult(localRes);
        if (localRes.success && onAwardXp) onAwardXp(10);
        return;
      }

      const errData = await resp.json().catch(() => ({}));
      setRunResult({
        success: false,
        engine: "Backend Runner",
        stdout: "",
        stderr:
          errData?.error?.message ||
          `Server returned HTTP ${resp.status}. Make sure the backend server is running.`,
        exitCode: 1,
        executionTimeMs: 0,
      });
    } catch {
      if (languageId === "javascript") {
        const localRes = runJsInBrowser(codeToRun);
        setRunResult(localRes);
        if (localRes.success && onAwardXp) onAwardXp(10);
        return;
      }
      setRunResult({
        success: false,
        engine: "Offline",
        stdout: "",
        stderr:
          "Could not reach /api/run execution backend. Start FastAPI (uvicorn api:app --reload) locally or check your internet connection.",
        exitCode: 1,
        executionTimeMs: 0,
      });
    } finally {
      setIsRunning(false);
    }
  }

  function handleResetCode() {
    if (!window.confirm(`Reset ${activeLang.label} code back to starter template?`)) return;
    if (languageId === "web") {
      setWebHtml(STARTER_WEB.html);
      setWebCss(STARTER_WEB.css);
      setWebJs(STARTER_WEB.js);
      setRenderedWeb({ html: STARTER_WEB.html, css: STARTER_WEB.css, js: STARTER_WEB.js });
      setWebConsoleLogs([]);
      setPreviewKey((k) => k + 1);
    } else {
      setCodeDrafts((prev) => ({ ...prev, [languageId]: STARTER_CODE[languageId] || "" }));
      setRunResult(null);
    }
  }

  function handleSaveToNotes() {
    if (!onSaveNote) return;
    if (languageId === "web") {
      onSaveNote(
        `Web Playground Snapshot`,
        `### 🌐 Web Playground (HTML · CSS · JS)\n\n#### HTML\n\`\`\`html\n${webHtml}\n\`\`\`\n\n#### CSS\n\`\`\`css\n${webCss}\n\`\`\`\n\n#### JS\n\`\`\`javascript\n${webJs}\n\`\`\``,
        "Web Development"
      );
    } else {
      const fenced = languageId.startsWith("python") ? "python" : languageId;
      onSaveNote(
        `${activeLang.label} Practice Snippet`,
        `### 💻 ${activeLang.label} (${activeLang.fileLabel})\n\n\`\`\`${fenced}\n${currentCode}\n\`\`\`${runResult?.stdout ? `\n\n#### Output\n\`\`\`\n${runResult.stdout}\n\`\`\`` : ""}`,
        activeLang.label
      );
    }
  }

  function handleEditorKeyDown(e) {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleRunCode();
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const el = e.target;
      const start = el.selectionStart;
      const end = el.selectionEnd;
      const spaces = " ".repeat(tabSize);
      const next = currentCode.substring(0, start) + spaces + currentCode.substring(end);
      updateCurrentCode(next);
      requestAnimationFrame(() => {
        el.selectionStart = el.selectionEnd = start + tabSize;
      });
    }
  }

  function updateCursor(e) {
    const el = e.target;
    const before = el.value.substring(0, el.selectionStart);
    const lines = before.split("\n");
    setCursorPos({ line: lines.length, col: lines[lines.length - 1].length + 1 });
  }

  function handleCopyOutput() {
    const text = runResult
      ? [runResult.stdout, runResult.stderr].filter(Boolean).join("\n")
      : "";
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedOutput(true);
    setTimeout(() => setCopiedOutput(false), 1500);
  }

  return (
    <div className={`mlp-shell ${isFullscreen ? "is-fullscreen" : ""}`}>
      {/* =====================================================================
          TOP IDE TOOLBAR — LEFT LANGUAGE DROPDOWN + RIGHT ICON CONTROLS
          ===================================================================== */}
      <header className="mlp-topbar">
        <div className="mlp-topbar-left" ref={langMenuRef}>
          <button
            type="button"
            className="mlp-lang-trigger"
            onClick={() => setIsLangMenuOpen((v) => !v)}
            aria-expanded={isLangMenuOpen}
            title="Select programming language runtime"
          >
            <span className="mlp-lang-dot" style={{ background: activeLang.accent }} />
            <span className="mlp-lang-label">{activeLang.label}</span>
            <span className="mlp-lang-meta-pill">{activeLang.shortMeta}</span>
            <span className={`mlp-chevron ${isLangMenuOpen ? "open" : ""}`}>▾</span>
          </button>

          {isLangMenuOpen && (
            <div className="mlp-lang-dropdown" role="menu">
              <div className="mlp-dropdown-caption">Choose Language / Runtime</div>
              {LANGUAGES.map((lang) => {
                const isSelected = lang.id === languageId;
                return (
                  <button
                    key={lang.id}
                    type="button"
                    className={`mlp-lang-option ${isSelected ? "selected" : ""}`}
                    onClick={() => {
                      setLanguageId(lang.id);
                      setIsLangMenuOpen(false);
                      setRunResult(null);
                    }}
                    role="menuitem"
                  >
                    <span
                      className="mlp-opt-badge"
                      style={{
                        color: lang.accent,
                        borderColor: `${lang.accent}55`,
                        background: `${lang.accent}18`,
                      }}
                    >
                      {lang.icon}
                    </span>
                    <span className="mlp-opt-text">
                      <strong>{lang.label}</strong>
                      <small>{lang.shortMeta}</small>
                    </span>
                    {isSelected && <span className="mlp-opt-check">✓</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="mlp-topbar-right">
          <div className="mlp-settings-wrap" ref={settingsRef}>
            <button
              type="button"
              className={`mlp-icon-btn ${isSettingsOpen ? "active" : ""}`}
              onClick={() => setIsSettingsOpen((v) => !v)}
              title="Editor Settings"
              aria-label="Editor Settings"
            >
              ⚙
            </button>

            {isSettingsOpen && (
              <div className="mlp-settings-popover">
                <div className="mlp-pop-title">Editor Settings</div>
                <label className="mlp-pop-row">
                  <span>Font Size</span>
                  <select value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))}>
                    {[12, 13, 14, 15, 16, 18].map((s) => (
                      <option key={s} value={s}>{s}px</option>
                    ))}
                  </select>
                </label>
                <label className="mlp-pop-row">
                  <span>Tab Size</span>
                  <select value={tabSize} onChange={(e) => setTabSize(Number(e.target.value))}>
                    <option value={2}>2 spaces</option>
                    <option value={4}>4 spaces</option>
                  </select>
                </label>
                <label className="mlp-pop-row">
                  <span>Word Wrap</span>
                  <input
                    type="checkbox"
                    checked={wordWrap}
                    onChange={(e) => setWordWrap(e.target.checked)}
                  />
                </label>
                <label className="mlp-pop-row">
                  <span>Code Suggestions</span>
                  <input
                    type="checkbox"
                    checked={suggestionsEnabled}
                    onChange={(e) => setSuggestionsEnabled(e.target.checked)}
                  />
                </label>
                {languageId === "web" && (
                  <label className="mlp-pop-row">
                    <span>Auto-Run Preview</span>
                    <input
                      type="checkbox"
                      checked={autoRunWeb}
                      onChange={(e) => setAutoRunWeb(e.target.checked)}
                    />
                  </label>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            className="mlp-icon-btn"
            onClick={handleSaveToNotes}
            title="Save code snapshot to My Notes"
            aria-label="Save to Notes"
          >
            💾
          </button>

          <button
            type="button"
            className="mlp-icon-btn"
            onClick={handleResetCode}
            title="Reset starter template"
            aria-label="Reset code"
          >
            ↻
          </button>

          <button
            type="button"
            className={`mlp-icon-btn ${isFullscreen ? "active" : ""}`}
            onClick={() => setIsFullscreen((v) => !v)}
            title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Playground"}
            aria-label="Toggle Fullscreen"
          >
            {isFullscreen ? "⤡" : "⛶"}
          </button>
        </div>
      </header>

      {/* =====================================================================
          MAIN SPLIT WORKSPACE: EDITOR (LEFT) | RESIZER | OUTPUT / PREVIEW (RIGHT)
          ===================================================================== */}
      <div className="mlp-split-body" ref={splitContainerRef}>
        {/* LEFT PANE: DARK OBSIDIAN CODE EDITOR */}
        <section className="mlp-editor-pane" style={{ width: `${splitPct}%` }}>
          {/* File Tabs Bar */}
          <div className="mlp-file-tabs">
            {languageId === "web" ? (
              <>
                <button
                  type="button"
                  className={`mlp-file-tab html ${webTab === "html" ? "active" : ""}`}
                  onClick={() => setWebTab("html")}
                >
                  <span className="tab-badge orange">5</span>
                  <span>HTML</span>
                </button>
                <button
                  type="button"
                  className={`mlp-file-tab css ${webTab === "css" ? "active" : ""}`}
                  onClick={() => setWebTab("css")}
                >
                  <span className="tab-badge blue">3</span>
                  <span>CSS</span>
                </button>
                <button
                  type="button"
                  className={`mlp-file-tab js ${webTab === "js" ? "active" : ""}`}
                  onClick={() => setWebTab("js")}
                >
                  <span className="tab-badge yellow">JS</span>
                  <span>JAVASCRIPT</span>
                </button>
                <button
                  type="button"
                  className="mlp-media-btn"
                  onClick={() => setIsMediaOpen(true)}
                  title="Insert image URL, upload local photo, or embed Video / YouTube link"
                >
                  🖼️ + Image / Video
                </button>
              </>
            ) : (
              <div className="mlp-single-file-row">
                <div className="mlp-file-tab active">
                  <span className="tab-lang-pill" style={{ color: activeLang.accent }}>●</span>
                  <span>{activeLang.fileLabel}</span>
                </div>
                {languageId !== "sql" && (
                  <button
                    type="button"
                    className={`mlp-stdin-toggle ${showStdin ? "active" : ""}`}
                    onClick={() => setShowStdin((v) => !v)}
                    title="Provide standard input (stdin) for scanf / input() / cin"
                  >
                    ⌨ stdin {showStdin ? "▴" : "▾"}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Code Editor Surface with Synchronized Line Numbers */}
          <div className="mlp-editor-surface">
            <div
              className="mlp-gutter"
              ref={gutterRef}
              style={{ fontSize: `${fontSize}px`, lineHeight: "1.6" }}
              aria-hidden="true"
            >
              {Array.from({ length: lineCount }, (_, idx) => (
                <div key={idx} className={cursorPos.line === idx + 1 ? "active-line" : ""}>
                  {idx + 1}
                </div>
              ))}
            </div>

            <SmartCodeTextarea
              ref={textareaRef}
              language={
                languageId === "web"
                  ? webTab === "js"
                    ? "javascript-web"
                    : webTab
                  : languageId
              }
              suggestionsEnabled={suggestionsEnabled}
              className={`mlp-code-textarea ${wordWrap ? "wrap" : "nowrap"}`}
              style={{ fontSize: `${fontSize}px`, lineHeight: "1.6", tabSize }}
              value={currentCode}
              onChange={(e) => updateCurrentCode(e.target.value)}
              onKeyDown={handleEditorKeyDown}
              onClick={updateCursor}
              onKeyUp={updateCursor}
              onScroll={(e) => {
                if (gutterRef.current) gutterRef.current.scrollTop = e.target.scrollTop;
              }}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              aria-label={`${activeLang.label} code editor`}
            />
          </div>

          {/* Collapsible stdin drawer for Python / C / C++ */}
          {languageId !== "web" && languageId !== "sql" && showStdin && (
            <div className="mlp-stdin-box">
              <div className="mlp-stdin-label">Standard Input (stdin)</div>
              <textarea
                rows={3}
                value={stdinText}
                onChange={(e) => setStdinText(e.target.value)}
                placeholder="Type input lines here for input() / scanf() / cin..."
              />
            </div>
          )}

          {/* Editor Bottom Bar with Signature Run Code Pill Button */}
          <footer className="mlp-editor-footer">
            <div className="mlp-footer-meta">
              <span>Ln {cursorPos.line}, Col {cursorPos.col}</span>
              <span className="mlp-dot-sep">·</span>
              <span>Ctrl + Space Suggestions</span>
              <span className="mlp-dot-sep">·</span>
              <span>Ctrl + Enter to Run</span>
            </div>

            <button
              type="button"
              className={`mlp-run-btn ${isRunning ? "is-running" : ""}`}
              onClick={handleRunCode}
              disabled={isRunning}
            >
              {isRunning ? "⏳ Running..." : "▶ Run Code"}
            </button>
          </footer>
        </section>

        {/* DRAGGABLE SPLIT RESIZER */}
        <div
          className="mlp-resizer"
          onMouseDown={() => {
            isDraggingRef.current = true;
            document.body.style.cursor = "col-resize";
          }}
          title="Drag to resize editor and output panes"
        >
          <span />
        </div>

        {/* RIGHT PANE: LIVE PREVIEW (WEB) | TABLE (SQL) | TERMINAL (PY / JS / C / C++) */}
        <section className="mlp-output-pane" style={{ width: `${100 - splitPct}%` }}>
          {languageId === "web" ? (
            <div className="mlp-web-preview-wrap">
              <iframe
                key={autoRunWeb ? "live" : previewKey}
                title="Live Web Preview"
                srcDoc={webSrcDoc}
                sandbox="allow-scripts allow-forms allow-popups allow-presentation"
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                className="mlp-preview-iframe"
              />
              <div className="mlp-web-console-bar">
                <button
                  type="button"
                  className="mlp-console-toggle"
                  onClick={() => setShowWebConsole((v) => !v)}
                >
                  <span>Console ({webConsoleLogs.length})</span>
                  <span>{showWebConsole ? "▾" : "▴"}</span>
                </button>
                {webConsoleLogs.length > 0 && (
                  <button
                    type="button"
                    className="mlp-console-clear"
                    onClick={() => setWebConsoleLogs([])}
                  >
                    Clear
                  </button>
                )}
              </div>
              {showWebConsole && (
                <div className="mlp-web-console-body">
                  {webConsoleLogs.length === 0 ? (
                    <span className="mlp-console-empty">No console output yet.</span>
                  ) : (
                    webConsoleLogs.map((log, i) => (
                      <div key={i} className={`mlp-console-line ${log.type}`}>
                        › {log.text}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="mlp-terminal-wrap">
              <div className="mlp-terminal-header">
                <div className="mlp-term-status">
                  <span className="mlp-term-title">Output · {activeLang.label}</span>
                  {isRunning && <span className="mlp-status-pill running">⏳ Executing...</span>}
                  {!isRunning && runResult && (
                    <span className={`mlp-status-pill ${runResult.success ? "ok" : "err"}`}>
                      {runResult.success ? `✓ Exited 0` : `✕ Exit ${runResult.exitCode}`}
                    </span>
                  )}
                  {!isRunning && runResult?.executionTimeMs !== undefined && (
                    <span className="mlp-time-pill">{runResult.executionTimeMs} ms</span>
                  )}
                </div>

                <div className="mlp-term-actions">
                  <button type="button" onClick={handleCopyOutput} disabled={!runResult}>
                    {copiedOutput ? "✓ Copied" : "Copy"}
                  </button>
                  <button type="button" onClick={() => setRunResult(null)} disabled={!runResult}>
                    Clear
                  </button>
                </div>
              </div>

              <div className="mlp-terminal-body">
                {!isRunning && !runResult && (
                  <div className="mlp-term-empty">
                    <div className="mlp-term-empty-icon">{activeLang.icon}</div>
                    <h4>Ready to execute {activeLang.label}</h4>
                    <p>
                      Click <strong>▶ Run Code</strong> or press <kbd>Ctrl</kbd> + <kbd>Enter</kbd> to see live output.
                    </p>
                    {languageId === "sql" && (
                      <div className="mlp-sql-hint">
                        Pre-seeded SQLite tables: <code>students</code> · <code>courses</code> · <code>enrollments</code>
                      </div>
                    )}
                  </div>
                )}

                {isRunning && (
                  <div className="mlp-term-running">
                    Executing on {activeLang.shortMeta} engine...
                  </div>
                )}

                {!isRunning && runResult && (
                  <>
                    {/* SQL Table Grid */}
                    {runResult.table && runResult.table.columns?.length > 0 && (
                      <div className="mlp-sql-table-wrap">
                        <div className="mlp-sql-table-meta">
                          Result Table · {runResult.table.rows.length} row(s)
                        </div>
                        <div className="mlp-sql-scroll">
                          <table className="mlp-sql-table">
                            <thead>
                              <tr>
                                {runResult.table.columns.map((col) => (
                                  <th key={col}>{col}</th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {runResult.table.rows.map((row, rIdx) => (
                                <tr key={rIdx}>
                                  {row.map((cell, cIdx) => (
                                    <td key={cIdx}>
                                      {cell === null ? <em className="sql-null">NULL</em> : String(cell)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {runResult.stdout && (
                      <pre className="mlp-stdout">{runResult.stdout}</pre>
                    )}

                    {runResult.stderr && (
                      <pre className="mlp-stderr">{runResult.stderr}</pre>
                    )}

                    {!runResult.stdout && !runResult.stderr && !runResult.table && (
                      <div className="mlp-term-muted">Program finished with no output.</div>
                    )}

                    <div className="mlp-engine-footer">
                      Engine: <strong>{runResult.engine || activeLang.shortMeta}</strong>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      <MediaInsertModal
        isOpen={isMediaOpen}
        onClose={() => setIsMediaOpen(false)}
        onInsert={handleInsertMedia}
      />
    </div>
  );
}
