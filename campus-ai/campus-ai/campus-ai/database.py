import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Iterator

from config import settings
from security import hash_password, is_password_hashed


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def get_db() -> Iterator[sqlite3.Connection]:
    db_file = Path(settings.DB_PATH)
    db_file.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_file), timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _column_exists(conn: sqlite3.Connection, table: str, column: str) -> bool:
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return any(row["name"] == column for row in rows)


def _table_exists(conn: sqlite3.Connection, table: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (table,)
    ).fetchone()
    return row is not None


def _apply_migrations(conn: sqlite3.Connection) -> None:
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        )
        """
    )

    applied = {
        row["version"] for row in conn.execute("SELECT version FROM schema_migrations").fetchall()
    }

    # Migration 1: Core relational schema (supports upgrading existing legacy campus_ai.db safely)
    if 1 not in applied:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                name TEXT NOT NULL,
                degree_id TEXT NOT NULL,
                degree TEXT NOT NULL,
                career_path TEXT NOT NULL,
                grad_year TEXT NOT NULL,
                avatar TEXT NOT NULL,
                streak_days INTEGER NOT NULL DEFAULT 1,
                quiz_score INTEGER NOT NULL DEFAULT 100,
                role TEXT NOT NULL DEFAULT 'student',
                is_active INTEGER NOT NULL DEFAULT 1,
                last_login_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT
            )
            """
        )

        # Upgrade legacy users table columns if created by v2
        for col_name, col_def in [
            ("role", "TEXT NOT NULL DEFAULT 'student'"),
            ("is_active", "INTEGER NOT NULL DEFAULT 1"),
            ("last_login_at", "TEXT"),
            ("updated_at", "TEXT"),
        ]:
            if not _column_exists(conn, "users", col_name):
                conn.execute(f"ALTER TABLE users ADD COLUMN {col_name} {col_def}")

        # Migrate any legacy plaintext passwords to scrypt hashes immediately
        legacy_users = conn.execute("SELECT id, password_hash FROM users").fetchall()
        for row in legacy_users:
            pw = row["password_hash"] or ""
            if not is_password_hashed(pw):
                conn.execute(
                    "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                    (hash_password(pw if pw else uuid.uuid4().hex), utc_now_iso(), row["id"]),
                )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS notes (
                id TEXT PRIMARY KEY,
                user_email TEXT NOT NULL,
                title TEXT NOT NULL,
                subject TEXT NOT NULL,
                content TEXT NOT NULL,
                pinned INTEGER NOT NULL DEFAULT 0,
                deleted_at TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        if not _column_exists(conn, "notes", "deleted_at"):
            conn.execute("ALTER TABLE notes ADD COLUMN deleted_at TEXT")

        conn.execute("CREATE INDEX IF NOT EXISTS idx_notes_user_email ON notes(user_email)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_notes_updated_at ON notes(updated_at)")

        # Legacy progress table (kept synced with normalized module_progress)
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS progress (
                user_email TEXT PRIMARY KEY,
                completed_modules TEXT NOT NULL DEFAULT '[]',
                quiz_answers TEXT NOT NULL DEFAULT '{}',
                last_synced_at TEXT NOT NULL
            )
            """
        )

        conn.execute(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
            (1, "core_users_notes_progress_scrypt_upgrade", utc_now_iso()),
        )

    # Migration 2: Refresh tokens, normalized module progress, quiz attempts, AI history, study plans
    if 2 not in applied:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS refresh_tokens (
                token_hash TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                expires_at REAL NOT NULL,
                revoked_at TEXT,
                user_agent TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_refresh_user ON refresh_tokens(user_id)")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS module_progress (
                user_email TEXT NOT NULL,
                module_id TEXT NOT NULL,
                completed_at TEXT NOT NULL,
                PRIMARY KEY (user_email, module_id)
            )
            """
        )

        # Backfill module_progress from legacy JSON progress table
        if _table_exists(conn, "progress"):
            now = utc_now_iso()
            for row in conn.execute("SELECT user_email, completed_modules FROM progress").fetchall():
                try:
                    mods = json.loads(row["completed_modules"] or "[]")
                except json.JSONDecodeError:
                    mods = []
                for mod_id in mods:
                    if isinstance(mod_id, str) and mod_id.strip():
                        conn.execute(
                            "INSERT OR IGNORE INTO module_progress (user_email, module_id, completed_at) VALUES (?, ?, ?)",
                            (row["user_email"], mod_id.strip(), now),
                        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS quiz_attempts (
                id TEXT PRIMARY KEY,
                user_email TEXT NOT NULL,
                subject_id TEXT,
                question_key TEXT NOT NULL,
                topic TEXT,
                question TEXT NOT NULL,
                selected_index INTEGER NOT NULL,
                correct_index INTEGER NOT NULL,
                is_correct INTEGER NOT NULL,
                xp_awarded INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_quiz_user_qkey ON quiz_attempts(user_email, question_key)"
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_quiz_user ON quiz_attempts(user_email)")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS ai_conversations (
                id TEXT PRIMARY KEY,
                user_email TEXT NOT NULL,
                degree_id TEXT NOT NULL,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_conv_user ON ai_conversations(user_email, updated_at)"
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS ai_messages (
                id TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL,
                user_email TEXT NOT NULL,
                role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
                content TEXT NOT NULL,
                model TEXT,
                created_at TEXT NOT NULL,
                FOREIGN KEY (conversation_id) REFERENCES ai_conversations(id) ON DELETE CASCADE
            )
        """
        )
        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_msg_conv ON ai_messages(conversation_id, created_at)"
        )

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS study_plans (
                id TEXT PRIMARY KEY,
                user_email TEXT NOT NULL,
                degree TEXT NOT NULL,
                days INTEGER NOT NULL,
                hours_per_day INTEGER NOT NULL,
                focus_topic TEXT,
                plan_markdown TEXT NOT NULL,
                model TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_plan_user ON study_plans(user_email, created_at)")

        conn.execute(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
            (2, "tokens_normalized_progress_quiz_ai_history", utc_now_iso()),
        )

    # Migration 3: Real calendar-synced daily study activity log on progress table
    if 3 not in applied:
        if not _column_exists(conn, "progress", "study_activity_log"):
            conn.execute("ALTER TABLE progress ADD COLUMN study_activity_log TEXT NOT NULL DEFAULT '{}'")
        conn.execute(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
            (3, "progress_study_activity_log", utc_now_iso()),
        )

    # Migration 4: Profile bio/daily goal columns + security audit_logs table
    if 4 not in applied:
        if not _column_exists(conn, "users", "bio"):
            conn.execute("ALTER TABLE users ADD COLUMN bio TEXT NOT NULL DEFAULT ''")
        if not _column_exists(conn, "users", "daily_goal_minutes"):
            conn.execute("ALTER TABLE users ADD COLUMN daily_goal_minutes INTEGER NOT NULL DEFAULT 90")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS audit_logs (
                id TEXT PRIMARY KEY,
                user_email TEXT,
                event TEXT NOT NULL,
                ip_address TEXT,
                request_id TEXT,
                metadata TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_audit_email_time ON audit_logs(user_email, created_at)")
        conn.execute(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)",
            (4, "profile_bio_goal_and_audit_logs", utc_now_iso()),
        )


def _seed_demo_scholars(conn: sqlite3.Connection) -> None:
    now = utc_now_iso()
    demo_pw_hash = hash_password("demo1234")  # strong scrypt hash

    scholars = [
        {
            "id": "user-mbbs-01",
            "email": "mbbs-scholar@campus.edu",
            "name": "Dr. Shardul Bhale",
            "degree_id": "mbbs",
            "degree": "MBBS (Medicine & Surgery)",
            "career_path": "clinical-cardiothoracic",
            "grad_year": "2027",
            "avatar": "🩺",
            "streak_days": 6,
            "quiz_score": 520,
            "modules": ["ana-1", "ana-2", "phy-1", "phar-1", "path-1"],
            "notes": [
                (
                    "note-mbbs-1",
                    "Clavicle Fracture & Subclavian Neurovascular Danger Zone",
                    "Gross Anatomy",
                    "# Right Clavicle Fracture Management\n\n- **Danger Zone**: Junction of medial 2/3 and lateral 1/3.\n- **Neurovascular Triad at Risk**:\n  - Subclavian Vein & Artery\n  - Suprascapular Nerve & Artery\n  - Brachial Plexus Trunks\n- **Clinical Signs**: Shoulder dropped downwards and forwards.",
                    1,
                ),
                (
                    "note-mbbs-2",
                    "Nutrient Foramen Rule — Directions in Long Bones",
                    "Gross Anatomy",
                    'High-yield mnemonic:\n*"To the elbow I go, from the knee I flee"*\n\n- Upper Limb: Nutrient canals point TOWARDS elbow.\n- Lower Limb: Nutrient canals point AWAY from knee.',
                    0,
                ),
            ],
        },
        {
            "id": "user-btech-01",
            "email": "btech-engineer@campus.edu",
            "name": "Aarav Sharma",
            "degree_id": "btech-cs",
            "degree": "BTech / BS (Computer Science & AI)",
            "career_path": "ai-engineer",
            "grad_year": "2027",
            "avatar": "👨‍💻",
            "streak_days": 12,
            "quiz_score": 450,
            "modules": ["py-1", "dsa-1", "ml-1", "dl-1"],
            "notes": [
                (
                    "note-btech-1",
                    "Self-Attention Mechanism & Transformer Complexity",
                    "Deep Learning & LLMs",
                    "# Attention is All You Need\n\n- Attention formula: $Attention(Q,K,V) = \\text{softmax}\\left(\\frac{QK^T}{\\sqrt{d_k}}\\right)V$\n- Quadratic complexity $O(N^2 \\cdot d)$ without KV caching.",
                    1,
                ),
            ],
        },
        {
            "id": "user-llb-01",
            "email": "llb-jurist@campus.edu",
            "name": "Adv. Ananya Iyer",
            "degree_id": "llb",
            "degree": "LLB (Law & Jurisprudence)",
            "career_path": "corporate-counsel",
            "grad_year": "2026",
            "avatar": "⚖️",
            "streak_days": 4,
            "quiz_score": 320,
            "modules": ["const-1", "cont-1", "tort-1"],
            "notes": [
                (
                    "note-llb-1",
                    "Basic Structure Doctrine — Kesavananda Bharati Landmark",
                    "Constitutional Law",
                    "# Kesavananda Bharati v. State of Kerala (1973)\n\n- Parliament cannot alter the Basic Structure under Article 368.\n- Pillars: Judicial Review, Federalism, Rule of Law.",
                    1,
                ),
            ],
        },
        {
            "id": "user-mba-01",
            "email": "mba-analyst@campus.edu",
            "name": "Rohan Mehta",
            "degree_id": "mba",
            "degree": "MBA / BBA (Business & Finance)",
            "career_path": "equity-analyst",
            "grad_year": "2026",
            "avatar": "💼",
            "streak_days": 5,
            "quiz_score": 240,
            "modules": ["acc-1", "econ-1", "corp-1"],
            "notes": [
                (
                    "note-mba-1",
                    "DCF Valuation & WACC Formulation",
                    "Corporate Finance",
                    "# Discounted Cash Flow (DCF)\n\n- Enterprise Value: $\\sum \\frac{FCFF_t}{(1 + WACC)^t} + \\frac{\\text{Terminal Value}}{(1 + WACC)^T}$",
                    1,
                ),
            ],
        },
    ]

    for s in scholars:
        conn.execute(
            """
            INSERT OR IGNORE INTO users (
                id, email, password_hash, name, degree_id, degree, career_path,
                grad_year, avatar, streak_days, quiz_score, role, is_active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'student', 1, ?, ?)
            """,
            (
                s["id"],
                s["email"],
                demo_pw_hash,
                s["name"],
                s["degree_id"],
                s["degree"],
                s["career_path"],
                s["grad_year"],
                s["avatar"],
                s["streak_days"],
                s["quiz_score"],
                now,
                now,
            ),
        )
        conn.execute(
            """
            INSERT OR IGNORE INTO progress (user_email, completed_modules, quiz_answers, last_synced_at)
            VALUES (?, ?, '{}', ?)
            """,
            (s["email"], json.dumps(s["modules"]), now),
        )
        for mod_id in s["modules"]:
            conn.execute(
                "INSERT OR IGNORE INTO module_progress (user_email, module_id, completed_at) VALUES (?, ?, ?)",
                (s["email"], mod_id, now),
            )
        for note_id, title, subject, content, pinned in s["notes"]:
            conn.execute(
                """
                INSERT OR IGNORE INTO notes (
                    id, user_email, title, subject, content, pinned, deleted_at, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
                """,
                (note_id, s["email"], title, subject, content, pinned, now, now),
            )


def init_db() -> None:
    with get_db() as conn:
        _apply_migrations(conn)
        if settings.ALLOW_DEMO_USERS:
            count = conn.execute("SELECT COUNT(*) AS count FROM users").fetchone()["count"]
            if count == 0:
                _seed_demo_scholars(conn)


def get_completed_modules(conn: sqlite3.Connection, email: str) -> list[str]:
    rows = conn.execute(
        "SELECT module_id FROM module_progress WHERE user_email = ? ORDER BY completed_at ASC",
        (email,),
    ).fetchall()
    return [r["module_id"] for r in rows]


def get_study_activity_log(conn: sqlite3.Connection, email: str) -> dict:
    row = conn.execute(
        "SELECT study_activity_log FROM progress WHERE user_email = ?",
        (email,),
    ).fetchone()
    if not row or not row["study_activity_log"]:
        return {}
    try:
        parsed = json.loads(row["study_activity_log"])
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def get_user_notes(conn: sqlite3.Connection, email: str) -> list[sqlite3.Row]:
    return conn.execute(
        """
        SELECT * FROM notes
        WHERE user_email = ? AND deleted_at IS NULL
        ORDER BY pinned DESC, updated_at DESC
        """,
        (email,),
    ).fetchall()


def check_db_health() -> bool:
    try:
        with get_db() as conn:
            conn.execute("SELECT 1").fetchone()
        return True
    except Exception:
        return False


def log_audit_event(
    conn: sqlite3.Connection,
    event: str,
    user_email: str = "",
    ip_address: str = "",
    request_id: str = "",
    metadata: dict | None = None,
) -> None:
    """Persist structured security/account audit trail events."""
    conn.execute(
        """
        INSERT INTO audit_logs (id, user_email, event, ip_address, request_id, metadata, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (
            f"aud-{uuid.uuid4().hex[:12]}",
            (user_email or "").strip().lower() or None,
            event,
            (ip_address or "")[:80],
            (request_id or "")[:64],
            json.dumps(metadata or {}),
            utc_now_iso(),
        ),
    )
