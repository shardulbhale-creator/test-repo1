// Hardened Vercel Serverless Function — Multi-Language Code Execution Runner
// Route: /api/run
// Supports: python310, python39-ml, javascript (node:vm), sql (SQLite via Python wrapper), cpp (g++), c (gcc)

import vm from "node:vm";
import { applySecurityHeaders, checkRateLimit, sendError } from "./_lib/security.js";

const WANDBOX_URL = "https://wandbox.org/api/compile.json";
const MAX_CODE_LEN = 25_000;
const MAX_STDIN_LEN = 4_000;
const MAX_OUTPUT_LEN = 65_536;

const COMPILER_MAP = {
  python310: { compiler: "cpython-3.10.22", label: "Python 3.10" },
  "python39-ml": { compiler: "cpython-3.9.25", label: "Python 3.9 (ML)" },
  cpp: { compiler: "gcc-head", options: "warning,gnu++17", label: "C++ (g++)" },
  c: { compiler: "gcc-head-c", options: "warning,c11", label: "C (gcc)" },
  java: { compiler: "openjdk-jdk-22+36", label: "Java (JDK 22)" },
};

const LANGUAGE_ALIASES = {
  python: "python310",
  py: "python310",
  python3: "python310",
  "python3.10": "python310",
  "python3.9": "python39-ml",
  ml: "python39-ml",
  js: "javascript",
  node: "javascript",
  nodejs: "javascript",
  "c++": "cpp",
  "g++": "cpp",
  gcc: "c",
  "c(gcc)": "c",
  "c(gcl)": "c",
  sqlite: "sql",
  sqlite3: "sql",
};

function normalizeLanguage(raw) {
  const key = String(raw || "").trim().toLowerCase();
  return LANGUAGE_ALIASES[key] || key;
}

function truncate(s) {
  const str = String(s || "");
  return str.length <= MAX_OUTPUT_LEN ? str : `${str.slice(0, MAX_OUTPUT_LEN)}\n... [truncated]`;
}

function runJavaScriptInVm(code) {
  const started = Date.now();
  const logs = [];
  const errors = [];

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

  const sandbox = {
    console: {
      log: (...args) => logs.push(fmt(args)),
      info: (...args) => logs.push(fmt(args)),
      warn: (...args) => logs.push(`[WARN] ${fmt(args)}`),
      error: (...args) => errors.push(fmt(args)),
    },
    Math,
    Date,
    JSON,
    Array,
    Object,
    String,
    Number,
    Boolean,
    Map,
    Set,
    RegExp,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
  };

  try {
    vm.createContext(sandbox);
    const script = new vm.Script(code, { filename: "script.js" });
    const result = script.runInContext(sandbox, { timeout: 3000 });
    if (result !== undefined && logs.length === 0) {
      logs.push(fmt([result]));
    }
    return {
      success: errors.length === 0,
      language: "javascript",
      engine: "Node.js VM Sandbox",
      stdout: truncate(logs.join("\n")),
      stderr: truncate(errors.join("\n")),
      exitCode: errors.length === 0 ? 0 : 1,
      executionTimeMs: Date.now() - started,
    };
  } catch (err) {
    return {
      success: false,
      language: "javascript",
      engine: "Node.js VM Sandbox",
      stdout: truncate(logs.join("\n")),
      stderr: truncate(err?.stack || err?.message || String(err)),
      exitCode: 1,
      executionTimeMs: Date.now() - started,
    };
  }
}

function buildSqlPythonWrapper(userSql) {
  const encoded = JSON.stringify(userSql);
  return `import json, sqlite3
conn = sqlite3.connect(":memory:")
conn.execute("PRAGMA foreign_keys = ON")
conn.executescript("""
CREATE TABLE students (id INTEGER PRIMARY KEY, name TEXT NOT NULL, department TEXT NOT NULL, year INTEGER NOT NULL, cgpa REAL NOT NULL);
CREATE TABLE courses (code TEXT PRIMARY KEY, title TEXT NOT NULL, credits INTEGER NOT NULL, department TEXT NOT NULL);
CREATE TABLE enrollments (student_id INTEGER NOT NULL, course_code TEXT NOT NULL, grade TEXT NOT NULL, score INTEGER NOT NULL, FOREIGN KEY (student_id) REFERENCES students(id), FOREIGN KEY (course_code) REFERENCES courses(code));
INSERT INTO students VALUES (1,'Shardul Bhale','CS & AI',3,9.2),(2,'Aarav Sharma','CS & AI',3,8.7),(3,'Ananya Iyer','Data Science',4,9.5),(4,'Rohan Mehta','CS & AI',2,8.1),(5,'Priya Kulkarni','Data Science',3,8.9);
INSERT INTO courses VALUES ('CS301','Data Structures & Algorithms',4,'CS & AI'),('CS302','Database Management Systems',4,'CS & AI'),('AI401','Machine Learning Foundations',4,'Data Science'),('AI402','Deep Learning & Transformers',3,'Data Science');
INSERT INTO enrollments VALUES (1,'CS301','A+',96),(1,'CS302','A+',93),(1,'AI401','A',89),(2,'CS301','A',86),(2,'CS302','B+',82),(3,'AI401','A+',98),(3,'AI402','A+',95),(4,'CS301','B+',79),(5,'AI401','A',90),(5,'CS302','A',88);
""")
sql = ${encoded}
def split_sql(src):
    stmts, buf, s_q, d_q, i, n = [], [], False, False, 0, len(src)
    while i < n:
        ch = src[i]
        nxt = src[i + 1] if i + 1 < n else ""
        if not s_q and not d_q and ch == "-" and nxt == "-":
            while i < n and src[i] != "\\n":
                i += 1
            continue
        if not s_q and not d_q and ch == "/" and nxt == "*":
            i += 2
            while i + 1 < n and not (src[i] == "*" and src[i + 1] == "/"):
                i += 1
            i += 2
            continue
        if ch == "'" and not d_q:
            s_q = not s_q
        elif ch == '"' and not s_q:
            d_q = not d_q
        if ch == ";" and not s_q and not d_q:
            st = "".join(buf).strip()
            if st:
                stmts.append(st)
            buf = []
        else:
            buf.append(ch)
        i += 1
    rem = "".join(buf).strip()
    if rem:
        stmts.append(rem)
    return stmts
stmts = split_sql(sql)
messages = []
table = None
ok = True
err = ""
try:
    for st in stmts:
        cur = conn.execute(st)
        if cur.description is not None:
            cols = [d[0] for d in cur.description]
            rows = [list(r) for r in cur.fetchmany(200)]
            table = {"columns": cols, "rows": rows}
            messages.append(f"Query returned {len(rows)} row(s).")
        else:
            conn.commit()
            messages.append(f"Executed OK ({max(0, cur.rowcount)} row(s) affected).")
except Exception as e:
    ok = False
    err = f"SQLite Error: {e}"
print("__SQL_RESULT__" + json.dumps({"success": ok, "messages": messages, "table": table, "error": err}))
`;
}

async function callWandbox(compiler, code, stdinData, options) {
  const started = Date.now();
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    try {
      const body = { compiler, code, stdin: stdinData || "", save: false };
      if (options) body.options = options;
      const resp = await fetch(WANDBOX_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify(body),
      });
      clearTimeout(timer);
      if ((resp.status === 502 || resp.status === 503 || resp.status === 504) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
      const elapsed = Date.now() - started;
      if (!resp.ok) {
        return {
          success: false,
          engine: `Wandbox (${compiler})`,
          stdout: "",
          stderr: `Cloud compiler returned HTTP ${resp.status}. Please retry in a moment.`,
          exitCode: 1,
          executionTimeMs: elapsed,
        };
      }
      const data = await resp.json();
      const stdout = truncate(data.program_output || "");
      const compilerErr = String(data.compiler_error || "").trim();
      const progErr = String(data.program_error || "").trim();
      const exitCode = /^\d+$/.test(String(data.status)) ? Number(data.status) : 1;
      const success = exitCode === 0;
      const stderrParts = [];
      if (compilerErr) {
        stderrParts.push(success ? `[Compiler Warning]\n${compilerErr}` : compilerErr);
      }
      if (progErr) stderrParts.push(progErr);
      return {
        success,
        engine: `Wandbox Cloud (${compiler})`,
        stdout,
        stderr: truncate(stderrParts.join("\n")),
        warnings: success && compilerErr ? truncate(compilerErr) : "",
        exitCode,
        executionTimeMs: elapsed,
      };
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 500));
        continue;
      }
    }
  }
  return {
    success: false,
    engine: `Wandbox (${compiler})`,
    stdout: "",
    stderr: `Compiler unreachable: ${lastError?.message || "timeout"}.`,
    exitCode: 1,
    executionTimeMs: Date.now() - started,
  };
}

export default async function handler(req, res) {
  applySecurityHeaders(req, res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method === "GET") {
    return res.status(200).json({
      status: "online",
      supportedLanguages: ["web", "python310", "python39-ml", "javascript", "sql", "cpp", "c", "java"],
    });
  }
  if (req.method !== "POST") {
    return sendError(res, 405, "METHOD_NOT_ALLOWED", "Only POST is supported.");
  }
  if (!checkRateLimit(req, res, "code-run", 25, 60_000)) return;

  try {
    const { language, code, stdin = "" } = req.body || {};
    const lang = normalizeLanguage(language);

    if (!code || typeof code !== "string") {
      return sendError(res, 400, "BAD_REQUEST", "Source code is required.");
    }
    if (code.length > MAX_CODE_LEN) {
      return sendError(res, 400, "PAYLOAD_TOO_LARGE", `Code exceeds ${MAX_CODE_LEN} characters.`);
    }
    if (String(stdin).length > MAX_STDIN_LEN) {
      return sendError(res, 400, "PAYLOAD_TOO_LARGE", `stdin exceeds ${MAX_STDIN_LEN} characters.`);
    }

    if (lang === "javascript") {
      return res.status(200).json(runJavaScriptInVm(code));
    }

    if (lang === "sql") {
      const wrapped = buildSqlPythonWrapper(code);
      const wb = await callWandbox("cpython-3.10.22", wrapped, "");
      const marker = "__SQL_RESULT__";
      const idx = wb.stdout.indexOf(marker);
      if (idx >= 0) {
        try {
          const parsed = JSON.parse(wb.stdout.slice(idx + marker.length).trim());
          return res.status(200).json({
            success: parsed.success,
            language: "sql",
            engine: "SQLite 3 (Cloud Sandbox)",
            stdout: (parsed.messages || []).join("\n"),
            stderr: parsed.error || "",
            exitCode: parsed.success ? 0 : 1,
            executionTimeMs: wb.executionTimeMs,
            table: parsed.table || null,
            messages: parsed.messages || [],
          });
        } catch {
          // fall through
        }
      }
      return res.status(200).json({
        success: false,
        language: "sql",
        engine: "SQLite 3 (Cloud Sandbox)",
        stdout: "",
        stderr: wb.stderr || "SQL execution failed.",
        exitCode: 1,
        executionTimeMs: wb.executionTimeMs,
        table: null,
      });
    }

    const meta = COMPILER_MAP[lang];
    if (!meta) {
      return sendError(res, 400, "UNSUPPORTED_LANGUAGE", `Unsupported language: ${lang}`);
    }

    const execCode =
      lang === "java"
        ? code.replace(/\bpublic\s+class\s+([A-Za-z_]\w*)/g, "class $1")
        : code;
    const result = await callWandbox(meta.compiler, execCode, String(stdin), meta.options);
    if (
      lang === "python39-ml" &&
      !result.success &&
      /ModuleNotFoundError: No module named '(numpy|pandas|scipy|sklearn|matplotlib)'/.test(result.stderr || "")
    ) {
      result.stderr =
        `${result.stderr.trim()}\n\n[Tip] The cloud runner (Wandbox cpython-3.9.25) only includes the Python standard library. ` +
        `Run the local FastAPI backend (campus-ai/campus-ai/campus-ai/api.py) to execute NumPy/Pandas ML scripts.`;
    }
    return res.status(200).json({
      language: lang,
      ...result,
    });
  } catch (err) {
    console.error("Code runner error:", err);
    return sendError(res, 500, "INTERNAL_ERROR", "Code execution server error.");
  }
}
