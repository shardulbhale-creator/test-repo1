"""Hardened Multi-Language Code Execution Engine for Campus AI Code Playground.

Supports:
- python310      (local Python subprocess; Wandbox fallback if unavailable)
- python39-ml    (local Python with numpy/pandas; Wandbox fallback if unavailable)
- javascript     (local Node.js subprocess; Wandbox fallback)
- sql            (isolated in-memory SQLite pre-seeded with realistic academic tables)
- cpp            (local g++ if installed; Wandbox GCC C++ API fallback)
- c              (local gcc if installed; Wandbox GCC C API fallback)
"""

import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
from typing import Any, Dict, List, Optional

import httpx

MAX_OUTPUT_CHARS = 65536
EXEC_TIMEOUT_SEC = 8.0
WANDBOX_URL = "https://wandbox.org/api/compile.json"

SUPPORTED_LANGUAGES = {
    "python310": {"label": "Python 3.10", "wandbox_compiler": "cpython-3.10.22"},
    "python39-ml": {"label": "Python 3.9 (ML)", "wandbox_compiler": "cpython-3.9.25"},
    "javascript": {"label": "JavaScript", "wandbox_compiler": "nodejs-20.17.0"},
    "sql": {"label": "SQL (SQLite)", "wandbox_compiler": None},
    "cpp": {"label": "C++ (g++)", "wandbox_compiler": "gcc-head"},
    "c": {"label": "C (gcc)", "wandbox_compiler": "gcc-head-c"},
    "java": {"label": "Java (JDK 22)", "wandbox_compiler": "openjdk-jdk-22+36"},
}

LANGUAGE_ALIASES = {
    "python": "python310",
    "py": "python310",
    "python3": "python310",
    "python3.10": "python310",
    "python3.9": "python39-ml",
    "ml": "python39-ml",
    "js": "javascript",
    "node": "javascript",
    "nodejs": "javascript",
    "c++": "cpp",
    "g++": "cpp",
    "gcc": "c",
    "c(gcc)": "c",
    "c(gcl)": "c",
    "sqlite": "sql",
    "sqlite3": "sql",
}


def normalize_language(language: str) -> str:
    raw = (language or "").strip().lower()
    return LANGUAGE_ALIASES.get(raw, raw)


def _truncate(text: str) -> str:
    if not text:
        return ""
    if len(text) <= MAX_OUTPUT_CHARS:
        return text
    return text[:MAX_OUTPUT_CHARS] + "\n... [output truncated at 64 KB]"


def _seed_sql_db(conn: sqlite3.Connection) -> None:
    """Seed realistic university tables into an isolated in-memory SQLite DB."""
    conn.executescript(
        """
        CREATE TABLE students (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            department TEXT NOT NULL,
            year INTEGER NOT NULL,
            cgpa REAL NOT NULL
        );

        CREATE TABLE courses (
            code TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            credits INTEGER NOT NULL,
            department TEXT NOT NULL
        );

        CREATE TABLE enrollments (
            student_id INTEGER NOT NULL,
            course_code TEXT NOT NULL,
            grade TEXT NOT NULL,
            score INTEGER NOT NULL,
            FOREIGN KEY (student_id) REFERENCES students(id),
            FOREIGN KEY (course_code) REFERENCES courses(code)
        );

        INSERT INTO students VALUES
            (1, 'Shardul Bhale', 'CS & AI', 3, 9.2),
            (2, 'Aarav Sharma', 'CS & AI', 3, 8.7),
            (3, 'Ananya Iyer', 'Data Science', 4, 9.5),
            (4, 'Rohan Mehta', 'CS & AI', 2, 8.1),
            (5, 'Priya Kulkarni', 'Data Science', 3, 8.9);

        INSERT INTO courses VALUES
            ('CS301', 'Data Structures & Algorithms', 4, 'CS & AI'),
            ('CS302', 'Database Management Systems', 4, 'CS & AI'),
            ('AI401', 'Machine Learning Foundations', 4, 'Data Science'),
            ('AI402', 'Deep Learning & Transformers', 3, 'Data Science');

        INSERT INTO enrollments VALUES
            (1, 'CS301', 'A+', 96),
            (1, 'CS302', 'A+', 93),
            (1, 'AI401', 'A', 89),
            (2, 'CS301', 'A', 86),
            (2, 'CS302', 'B+', 82),
            (3, 'AI401', 'A+', 98),
            (3, 'AI402', 'A+', 95),
            (4, 'CS301', 'B+', 79),
            (5, 'AI401', 'A', 90),
            (5, 'CS302', 'A', 88);
        """
    )


def _split_sql_statements(sql: str) -> List[str]:
    """Split SQL script cleanly while respecting quoted strings and -- / /* */ comments."""
    statements: List[str] = []
    buf: List[str] = []
    in_single = False
    in_double = False
    i = 0
    n = len(sql)
    while i < n:
        ch = sql[i]
        nxt = sql[i + 1] if i + 1 < n else ""
        if not in_single and not in_double and ch == "-" and nxt == "-":
            while i < n and sql[i] != "\n":
                i += 1
            continue
        if not in_single and not in_double and ch == "/" and nxt == "*":
            i += 2
            while i + 1 < n and not (sql[i] == "*" and sql[i + 1] == "/"):
                i += 1
            i += 2
            continue
        if ch == "'" and not in_double:
            in_single = not in_single
        elif ch == '"' and not in_single:
            in_double = not in_double
        if ch == ";" and not in_single and not in_double:
            stmt = "".join(buf).strip()
            if stmt:
                statements.append(stmt)
            buf = []
        else:
            buf.append(ch)
        i += 1
    tail = "".join(buf).strip()
    if tail:
        statements.append(tail)
    return statements


def _run_sql(code: str) -> Dict[str, Any]:
    started = time.perf_counter()
    conn = sqlite3.connect(":memory:")
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        _seed_sql_db(conn)
        statements = _split_sql_statements(code)
        if not statements:
            return {
                "success": True,
                "language": "sql",
                "engine": "SQLite 3 (In-Memory Sandbox)",
                "stdout": "No SQL statements to execute.",
                "stderr": "",
                "exitCode": 0,
                "executionTimeMs": 0,
                "table": None,
                "messages": ["Ready. Available tables: students, courses, enrollments."],
            }

        last_table: Optional[Dict[str, Any]] = None
        messages: List[str] = []
        for stmt in statements:
            cur = conn.execute(stmt)
            if cur.description is not None:
                columns = [desc[0] for desc in cur.description]
                rows = [list(r) for r in cur.fetchmany(200)]
                last_table = {"columns": columns, "rows": rows}
                messages.append(f"Query returned {len(rows)} row(s).")
            else:
                conn.commit()
                messages.append(f"Executed OK ({cur.rowcount if cur.rowcount >= 0 else 0} row(s) affected).")

        elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
        return {
            "success": True,
            "language": "sql",
            "engine": "SQLite 3 (In-Memory Sandbox)",
            "stdout": "\n".join(messages),
            "stderr": "",
            "exitCode": 0,
            "executionTimeMs": elapsed_ms,
            "table": last_table,
            "messages": messages,
        }
    except sqlite3.Error as exc:
        elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
        return {
            "success": False,
            "language": "sql",
            "engine": "SQLite 3 (In-Memory Sandbox)",
            "stdout": "",
            "stderr": f"SQLite Error: {exc}",
            "exitCode": 1,
            "executionTimeMs": elapsed_ms,
            "table": None,
            "messages": [],
        }
    finally:
        conn.close()


def _run_subprocess(cmd: List[str], cwd: str, stdin_data: str = "", timeout: float = EXEC_TIMEOUT_SEC) -> Dict[str, Any]:
    env = {
        **os.environ,
        "PYTHONUNBUFFERED": "1",
        "PYTHONIOENCODING": "utf-8",
        "MPLBACKEND": "Agg",
    }
    started = time.perf_counter()
    try:
        proc = subprocess.run(
            cmd,
            input=stdin_data,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout,
            cwd=cwd,
            env=env,
            shell=False,
        )
        elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
        return {
            "success": proc.returncode == 0,
            "stdout": _truncate(proc.stdout),
            "stderr": _truncate(proc.stderr),
            "exitCode": proc.returncode,
            "executionTimeMs": elapsed_ms,
        }
    except subprocess.TimeoutExpired:
        return {
            "success": False,
            "stdout": "",
            "stderr": f"Execution timed out after {timeout:.0f} seconds (check for infinite loops or waiting input).",
            "exitCode": 124,
            "executionTimeMs": round(timeout * 1000, 1),
        }


def _run_via_wandbox(language: str, code: str, stdin_data: str = "") -> Dict[str, Any]:
    meta = SUPPORTED_LANGUAGES.get(language)
    compiler = meta.get("wandbox_compiler") if meta else None
    if not compiler:
        return {
            "success": False,
            "language": language,
            "engine": "unavailable",
            "stdout": "",
            "stderr": f"No remote compiler configured for {language}.",
            "exitCode": 1,
            "executionTimeMs": 0,
        }

    if language == "java":
        # Wandbox compiles Java sources as prog.java; remove `public` class modifier so
        # `public class Main` / `public class Solution` compile cleanly without errors.
        code = re.sub(r"\bpublic\s+class\s+([A-Za-z_]\w*)", r"class \1", code)

    payload: Dict[str, Any] = {
        "compiler": compiler,
        "code": code,
        "stdin": stdin_data or "",
        "save": False,
    }
    if language == "cpp":
        payload["options"] = "warning,gnu++17"
    elif language == "c":
        payload["options"] = "warning,c11"

    started = time.perf_counter()
    last_err: Optional[Exception] = None
    resp = None
    for attempt in range(2):
        try:
            with httpx.Client(timeout=20.0) as client:
                resp = client.post(WANDBOX_URL, json=payload)
            if resp.status_code in (502, 503, 504) and attempt == 0:
                time.sleep(0.5)
                continue
            break
        except Exception as exc:
            last_err = exc
            if attempt == 0:
                time.sleep(0.5)
                continue
    elapsed_ms = round((time.perf_counter() - started) * 1000, 1)
    if resp is None:
        return {
            "success": False,
            "language": language,
            "engine": "Wandbox Cloud Compiler",
            "stdout": "",
            "stderr": f"Could not reach cloud compiler ({last_err}). Install gcc/g++ locally or check internet connection.",
            "exitCode": 1,
            "executionTimeMs": elapsed_ms,
        }
    try:
        if resp.status_code != 200:
            return {
                "success": False,
                "language": language,
                "engine": "Wandbox Cloud Compiler",
                "stdout": "",
                "stderr": f"Cloud compiler returned HTTP {resp.status_code}. Please try again.",
                "exitCode": 1,
                "executionTimeMs": elapsed_ms,
            }
        data = resp.json()
        stdout = _truncate(data.get("program_output") or "")
        compiler_err = (data.get("compiler_error") or "").strip()
        prog_err = (data.get("program_error") or "").strip()
        status_code = int(data.get("status", "1")) if str(data.get("status", "1")).isdigit() else 1
        success = status_code == 0
        stderr_parts: List[str] = []
        if compiler_err:
            stderr_parts.append(f"[Compiler Warning]\n{compiler_err}" if success else compiler_err)
        if prog_err:
            stderr_parts.append(prog_err)
        stderr = _truncate("\n".join(stderr_parts))
        return {
            "success": success,
            "language": language,
            "engine": f"Wandbox Cloud ({compiler})",
            "stdout": stdout,
            "stderr": stderr,
            "warnings": _truncate(compiler_err) if (success and compiler_err) else "",
            "exitCode": status_code,
            "executionTimeMs": elapsed_ms,
        }
    except Exception as exc:
        return {
            "success": False,
            "language": language,
            "engine": "Wandbox Cloud Compiler",
            "stdout": "",
            "stderr": f"Unexpected compiler response ({exc}).",
            "exitCode": 1,
            "executionTimeMs": elapsed_ms,
        }


def execute_code(language: str, code: str, stdin_data: str = "") -> Dict[str, Any]:
    lang = normalize_language(language)
    if lang not in SUPPORTED_LANGUAGES:
        return {
            "success": False,
            "language": lang,
            "engine": "none",
            "stdout": "",
            "stderr": f"Unsupported language '{language}'. Supported: {', '.join(SUPPORTED_LANGUAGES.keys())}",
            "exitCode": 1,
            "executionTimeMs": 0,
        }

    if lang == "sql":
        return _run_sql(code)

    if lang in ("python310", "python39-ml"):
        with tempfile.TemporaryDirectory(prefix="campus_py_") as tmpdir:
            script_path = os.path.join(tmpdir, "main.py")
            with open(script_path, "w", encoding="utf-8") as fh:
                fh.write(code)
            res = _run_subprocess([sys.executable, "-u", script_path], cwd=tmpdir, stdin_data=stdin_data)
            res["language"] = lang
            ver = f"{sys.version_info.major}.{sys.version_info.minor}"
            res["engine"] = f"Local Python {ver} Runtime" if lang == "python310" else f"Local Python {ver} (ML: NumPy/Pandas)"
            return res

    if lang == "javascript":
        node_bin = shutil.which("node")
        if node_bin:
            with tempfile.TemporaryDirectory(prefix="campus_js_") as tmpdir:
                script_path = os.path.join(tmpdir, "script.mjs")
                with open(script_path, "w", encoding="utf-8") as fh:
                    fh.write(code)
                res = _run_subprocess([node_bin, script_path], cwd=tmpdir, stdin_data=stdin_data)
                res["language"] = lang
                res["engine"] = "Local Node.js Runtime"
                return res
        return _run_via_wandbox(lang, code, stdin_data)

    if lang == "cpp":
        gpp_bin = shutil.which("g++")
        if gpp_bin:
            with tempfile.TemporaryDirectory(prefix="campus_cpp_") as tmpdir:
                src = os.path.join(tmpdir, "main.cpp")
                exe = os.path.join(tmpdir, "main.exe" if os.name == "nt" else "main")
                with open(src, "w", encoding="utf-8") as fh:
                    fh.write(code)
                comp = _run_subprocess([gpp_bin, "-std=c++17", "-O2", src, "-o", exe], cwd=tmpdir, timeout=12.0)
                if not comp["success"]:
                    comp["language"] = lang
                    comp["engine"] = "Local GCC (g++)"
                    return comp
                run = _run_subprocess([exe], cwd=tmpdir, stdin_data=stdin_data)
                run["language"] = lang
                run["engine"] = "Local GCC (g++ -std=c++17)"
                run["executionTimeMs"] = round(comp["executionTimeMs"] + run["executionTimeMs"], 1)
                return run
        return _run_via_wandbox(lang, code, stdin_data)

    if lang == "c":
        gcc_bin = shutil.which("gcc")
        if gcc_bin:
            with tempfile.TemporaryDirectory(prefix="campus_c_") as tmpdir:
                src = os.path.join(tmpdir, "main.c")
                exe = os.path.join(tmpdir, "main.exe" if os.name == "nt" else "main")
                with open(src, "w", encoding="utf-8") as fh:
                    fh.write(code)
                comp = _run_subprocess([gcc_bin, "-std=c11", "-O2", src, "-o", exe], cwd=tmpdir, timeout=12.0)
                if not comp["success"]:
                    comp["language"] = lang
                    comp["engine"] = "Local GCC (c11)"
                    return comp
                run = _run_subprocess([exe], cwd=tmpdir, stdin_data=stdin_data)
                run["language"] = lang
                run["engine"] = "Local GCC (c11)"
                run["executionTimeMs"] = round(comp["executionTimeMs"] + run["executionTimeMs"], 1)
                return run
        return _run_via_wandbox(lang, code, stdin_data)

    return _run_via_wandbox(lang, code, stdin_data)
