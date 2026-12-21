"""Automated verification suite for Campus AI hardened FastAPI backend."""

import os
import sqlite3
import tempfile
import unittest

# Configure isolated temporary database & secret BEFORE importing app modules
_TMP_DIR = tempfile.TemporaryDirectory()
os.environ["DATABASE_PATH"] = os.path.join(_TMP_DIR.name, "test_campus_ai.db")
os.environ["JWT_SECRET"] = "test-secret-key-with-at-least-48-characters-1234567890"
os.environ["ALLOW_DEMO_USERS"] = "true"
os.environ["GEMINI_API_KEY"] = ""  # force deterministic offline fallback during unit tests
os.environ["RATE_LIMIT_AUTH_MAX"] = "100"

from fastapi.testclient import TestClient  # noqa: E402

import api as app_module  # noqa: E402
from database import get_db, init_db  # noqa: E402
from rate_limit import rate_limiter  # noqa: E402
from security import is_password_hashed  # noqa: E402


class CampusAIBackendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client_ctx = TestClient(app_module.app)
        cls.client = cls.client_ctx.__enter__()

    @classmethod
    def tearDownClass(cls):
        cls.client_ctx.__exit__(None, None, None)
        _TMP_DIR.cleanup()

    def setUp(self):
        rate_limiter.reset()

    def _auth_header(self, token: str):
        return {"Authorization": f"Bearer {token}"}

    def _register(self, email: str, password: str = "StrongPass123!", name: str = "Test Student"):
        return self.client.post(
            "/api/auth/register",
            json={
                "name": name,
                "email": email,
                "password": password,
                "degreeId": "mbbs",
                "degree": "MBBS (Medicine & Surgery)",
                "careerPath": "clinical-cardiothoracic",
                "gradYear": "2028",
            },
        )

    def test_01_health_and_security_headers(self):
        resp = self.client.get("/api/health")
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(body["status"], "ok")
        self.assertEqual(body["database"], "connected")
        self.assertEqual(resp.headers.get("x-content-type-options"), "nosniff")
        self.assertEqual(resp.headers.get("x-frame-options"), "DENY")
        self.assertTrue(resp.headers.get("x-request-id"))

    def test_02_register_hash_duplicate_and_weak_password(self):
        weak = self._register("weak@campus.edu", "1234")
        self.assertEqual(weak.status_code, 422)

        ok = self._register("alice@campus.edu", "StrongPass123!", "Alice Verma")
        self.assertEqual(ok.status_code, 201)
        data = ok.json()
        self.assertIn("accessToken", data)
        self.assertIn("refreshToken", data)
        self.assertNotIn("passwordHash", data["user"])
        self.assertNotIn("password_hash", data["user"])

        # Verify password is stored as scrypt hash, never plaintext
        with get_db() as conn:
            row = conn.execute("SELECT password_hash FROM users WHERE email = ?", ("alice@campus.edu",)).fetchone()
            self.assertTrue(is_password_hashed(row["password_hash"]))
            self.assertNotEqual(row["password_hash"], "StrongPass123!")

        dup = self._register("alice@campus.edu", "AnotherPass123!")
        self.assertEqual(dup.status_code, 409)

    def test_03_login_rejects_bad_credentials_no_auto_create(self):
        bad_pw = self.client.post("/api/auth/login", json={"email": "alice@campus.edu", "password": "wrong"})
        self.assertEqual(bad_pw.status_code, 401)

        missing = self.client.post("/api/auth/login", json={"email": "ghost@campus.edu", "password": "password"})
        self.assertEqual(missing.status_code, 401)

        # Ensure ghost user was NOT auto-created
        with get_db() as conn:
            row = conn.execute("SELECT id FROM users WHERE email = ?", ("ghost@campus.edu",)).fetchone()
            self.assertIsNone(row)

        good = self.client.post("/api/auth/login", json={"email": "alice@campus.edu", "password": "StrongPass123!"})
        self.assertEqual(good.status_code, 200)
        self.assertTrue(good.json()["success"])

    def test_04_forged_token_rejected_and_refresh_rotation_works(self):
        forged = self.client.get("/api/auth/me", headers=self._auth_header("eyJhbGciOiJIUzI1NiJ9.eyJlbWFpbCI6ImFsaWNlQGNhbXB1cy5lZHUifQ.fake"))
        self.assertEqual(forged.status_code, 401)

        login = self.client.post("/api/auth/login", json={"email": "alice@campus.edu", "password": "StrongPass123!"}).json()
        r1 = login["refreshToken"]

        rotated = self.client.post("/api/auth/refresh", json={"refreshToken": r1})
        self.assertEqual(rotated.status_code, 200)
        r2 = rotated.json()["refreshToken"]
        self.assertNotEqual(r1, r2)

        # Old refresh token must be rejected after rotation
        reuse = self.client.post("/api/auth/refresh", json={"refreshToken": r1})
        self.assertEqual(reuse.status_code, 401)

        # Logout revokes current refresh token
        self.client.post("/api/auth/logout", json={"refreshToken": r2})
        after_logout = self.client.post("/api/auth/refresh", json={"refreshToken": r2})
        self.assertEqual(after_logout.status_code, 401)

    def test_05_sync_auth_cross_user_isolation_and_tombstone_delete(self):
        # Unauthenticated sync must fail
        unauth = self.client.post("/api/sync", json={"action": "pull", "email": "alice@campus.edu"})
        self.assertEqual(unauth.status_code, 401)

        alice = self.client.post("/api/auth/login", json={"email": "alice@campus.edu", "password": "StrongPass123!"}).json()
        bob = self._register("bob@campus.edu", "BobStrongPass99!", "Bob Patel").json()

        # Bob cannot pull Alice's data
        cross_pull = self.client.post(
            "/api/sync",
            headers=self._auth_header(bob["accessToken"]),
            json={"action": "pull", "email": "alice@campus.edu"},
        )
        self.assertEqual(cross_pull.status_code, 403)

        # Alice pushes a note, then deletes it via deletedNoteIds tombstone
        push1 = self.client.post(
            "/api/sync",
            headers=self._auth_header(alice["accessToken"]),
            json={
                "action": "push",
                "email": "alice@campus.edu",
                "payload": {
                    "student": {"degreeId": "mbbs", "completedModules": ["ana-1", "ana-2"]},
                    "notes": [{"id": "n-temp-1", "title": "Temp Note", "subject": "Anatomy", "content": "Hello", "pinned": False}],
                },
            },
        )
        self.assertEqual(push1.status_code, 200)

        push_del = self.client.post(
            "/api/sync",
            headers=self._auth_header(alice["accessToken"]),
            json={
                "action": "push",
                "email": "alice@campus.edu",
                "payload": {"deletedNoteIds": ["n-temp-1"]},
            },
        )
        self.assertEqual(push_del.status_code, 200)

        pulled = self.client.post(
            "/api/sync",
            headers=self._auth_header(alice["accessToken"]),
            json={"action": "pull", "email": "alice@campus.edu"},
        ).json()
        note_ids = [n["id"] for n in pulled["data"]["notes"]]
        self.assertNotIn("n-temp-1", note_ids)
        self.assertEqual(pulled["data"]["student"]["completedModules"], ["ana-1", "ana-2"])

    def test_06_notes_crud_and_ownership(self):
        alice = self.client.post("/api/auth/login", json={"email": "alice@campus.edu", "password": "StrongPass123!"}).json()
        bob = self.client.post("/api/auth/login", json={"email": "bob@campus.edu", "password": "BobStrongPass99!"}).json()

        created = self.client.post(
            "/api/notes",
            headers=self._auth_header(alice["accessToken"]),
            json={"title": "Brachial Plexus", "subject": "Anatomy", "content": "C5-T1 roots", "pinned": True},
        )
        self.assertEqual(created.status_code, 201)
        nid = created.json()["note"]["id"]

        # Bob cannot edit or delete Alice's note
        self.assertEqual(
            self.client.patch(f"/api/notes/{nid}", headers=self._auth_header(bob["accessToken"]), json={"title": "Hacked"}).status_code,
            403,
        )
        self.assertEqual(
            self.client.delete(f"/api/notes/{nid}", headers=self._auth_header(bob["accessToken"])).status_code,
            403,
        )

        # Alice updates and deletes cleanly
        patched = self.client.patch(
            f"/api/notes/{nid}",
            headers=self._auth_header(alice["accessToken"]),
            json={"title": "Brachial Plexus v2"},
        )
        self.assertEqual(patched.status_code, 200)
        self.assertEqual(patched.json()["note"]["title"], "Brachial Plexus v2")

        deleted = self.client.delete(f"/api/notes/{nid}", headers=self._auth_header(alice["accessToken"]))
        self.assertEqual(deleted.status_code, 200)

    def test_07_module_progress_and_quiz_xp_idempotency(self):
        bob = self.client.post("/api/auth/login", json={"email": "bob@campus.edu", "password": "BobStrongPass99!"}).json()
        hdr = self._auth_header(bob["accessToken"])

        m1 = self.client.put("/api/progress/modules/phy-1", headers=hdr, json={"completed": True}).json()
        self.assertEqual(m1["xpDelta"], 25)
        m1_dup = self.client.put("/api/progress/modules/phy-1", headers=hdr, json={"completed": True}).json()
        self.assertEqual(m1_dup["xpDelta"], 0)

        q1 = self.client.post(
            "/api/quiz-attempts",
            headers=hdr,
            json={
                "subjectId": "anatomy",
                "questionKey": "ana-q1",
                "question": "Which nerve runs in the spiral groove?",
                "selectedIndex": 1,
                "correctIndex": 1,
            },
        ).json()
        self.assertTrue(q1["recorded"])
        self.assertEqual(q1["xpAwarded"], 50)

        q1_dup = self.client.post(
            "/api/quiz-attempts",
            headers=hdr,
            json={
                "subjectId": "anatomy",
                "questionKey": "ana-q1",
                "question": "Which nerve runs in the spiral groove?",
                "selectedIndex": 1,
                "correctIndex": 1,
            },
        ).json()
        self.assertTrue(q1_dup["duplicate"])
        self.assertEqual(q1_dup["xpAwarded"], 0)

    def test_08_ai_chat_persists_history_and_public_users_removed(self):
        alice = self.client.post("/api/auth/login", json={"email": "alice@campus.edu", "password": "StrongPass123!"}).json()
        hdr = self._auth_header(alice["accessToken"])

        # Public /users endpoint must NOT exist anymore
        self.assertEqual(self.client.get("/users").status_code, 404)

        chat = self.client.post(
            "/api/chat",
            headers=hdr,
            json={"question": "Explain the brachial plexus", "degreeId": "mbbs", "degree": "MBBS"},
        )
        self.assertEqual(chat.status_code, 200)
        conv_id = chat.json().get("conversationId")
        self.assertTrue(conv_id)

        msgs = self.client.get(f"/api/conversations/{conv_id}/messages", headers=hdr)
        self.assertEqual(msgs.status_code, 200)
        self.assertEqual(len(msgs.json()["messages"]), 2)

    def test_09_rate_limiting_enforced(self):
        old_max = app_module.settings.RATE_LIMIT_AI_MAX
        app_module.settings.RATE_LIMIT_AI_MAX = 2
        try:
            self.assertEqual(self.client.post("/api/chat", json={"question": "Q1"}).status_code, 200)
            self.assertEqual(self.client.post("/api/chat", json={"question": "Q2"}).status_code, 200)
            blocked = self.client.post("/api/chat", json={"question": "Q3"})
            self.assertEqual(blocked.status_code, 429)
            self.assertTrue(blocked.headers.get("retry-after"))
        finally:
            app_module.settings.RATE_LIMIT_AI_MAX = old_max

    def test_10_legacy_plaintext_db_migration(self):
        legacy_path = os.path.join(_TMP_DIR.name, "legacy.db")
        conn = sqlite3.connect(legacy_path)
        conn.execute(
            """CREATE TABLE users (
                id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
                name TEXT NOT NULL, degree_id TEXT NOT NULL, degree TEXT NOT NULL,
                career_path TEXT NOT NULL, grad_year TEXT NOT NULL, avatar TEXT NOT NULL,
                streak_days INTEGER DEFAULT 1, quiz_score INTEGER DEFAULT 100, created_at TEXT NOT NULL
            )"""
        )
        conn.execute(
            "INSERT INTO users VALUES ('u1','old@campus.edu','plain123','Old User','mbbs','MBBS','doc','2026','🩺',3,200,'2025-01-01')"
        )
        conn.execute(
            "CREATE TABLE notes (id TEXT PRIMARY KEY, user_email TEXT NOT NULL, title TEXT NOT NULL, subject TEXT NOT NULL, content TEXT NOT NULL, pinned INTEGER DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)"
        )
        conn.execute(
            "CREATE TABLE progress (user_email TEXT PRIMARY KEY, completed_modules TEXT NOT NULL, quiz_answers TEXT NOT NULL, last_synced_at TEXT NOT NULL)"
        )
        conn.execute("INSERT INTO progress VALUES ('old@campus.edu', '[\"ana-1\"]', '{}', '2025-01-01')")
        conn.commit()
        conn.close()

        prev_path = app_module.settings.DB_PATH
        app_module.settings.DB_PATH = legacy_path
        try:
            init_db()
            with get_db() as migrated:
                u = migrated.execute("SELECT password_hash, role FROM users WHERE email='old@campus.edu'").fetchone()
                self.assertTrue(is_password_hashed(u["password_hash"]))
                self.assertEqual(u["role"], "student")
                mods = migrated.execute("SELECT module_id FROM module_progress WHERE user_email='old@campus.edu'").fetchall()
                self.assertEqual([m["module_id"] for m in mods], ["ana-1"])
        finally:
            app_module.settings.DB_PATH = prev_path

    def test_11_profile_bio_goal_stats_export_audit_and_delete_account(self):
        reg = self._register("charlie@campus.edu", "CharliePass123!", "Charlie Rao")
        self.assertEqual(reg.status_code, 201)
        tok = reg.json()["accessToken"]
        hdr = self._auth_header(tok)

        # Update bio & dailyGoalMinutes
        upd = self.client.patch(
            "/api/auth/me",
            headers=hdr,
            json={"bio": "Future neurosurgeon", "dailyGoalMinutes": 120},
        )
        self.assertEqual(upd.status_code, 200)
        self.assertEqual(upd.json()["user"]["bio"], "Future neurosurgeon")
        self.assertEqual(upd.json()["user"]["dailyGoalMinutes"], 120)

        # Sync studyActivityLog roundtrip
        sync_push = self.client.post(
            "/api/sync",
            headers=hdr,
            json={
                "action": "push",
                "email": "charlie@campus.edu",
                "payload": {
                    "student": {
                        "studyActivityLog": {"2026-12-19": {"xp": 75, "actions": 2, "modules": 1, "quizzes": 1}},
                        "streakDays": 1,
                    }
                },
            },
        )
        self.assertEqual(sync_push.status_code, 200)

        # Server-computed stats endpoint
        stats = self.client.get("/api/stats", headers=hdr)
        self.assertEqual(stats.status_code, 200)
        self.assertEqual(stats.json()["activeStudyDays"], 1)
        self.assertEqual(stats.json()["studyActivityLog"]["2026-12-19"]["xp"], 75)

        # Export endpoint requires auth and returns archive
        self.assertEqual(self.client.get("/api/account/export").status_code, 401)
        exp = self.client.get("/api/account/export", headers=hdr)
        self.assertEqual(exp.status_code, 200)
        self.assertEqual(exp.json()["user"]["bio"], "Future neurosurgeon")

        # Audit logs contain register & profile_updated & account_exported
        logs = self.client.get("/api/account/audit-logs", headers=hdr)
        self.assertEqual(logs.status_code, 200)
        events = [row["event"] for row in logs.json()["logs"]]
        self.assertIn("register", events)
        self.assertIn("profile_updated", events)
        self.assertIn("account_exported", events)

        # Change password revokes old refresh token
        cp = self.client.post(
            "/api/auth/change-password",
            headers=hdr,
            json={"currentPassword": "CharliePass123!", "newPassword": "CharlieNewPass456!"},
        )
        self.assertEqual(cp.status_code, 200)
        self.assertEqual(
            self.client.post("/api/auth/login", json={"email": "charlie@campus.edu", "password": "CharliePass123!"}).status_code,
            401,
        )
        new_login = self.client.post(
            "/api/auth/login",
            json={"email": "charlie@campus.edu", "password": "CharlieNewPass456!"},
        )
        self.assertEqual(new_login.status_code, 200)
        new_hdr = self._auth_header(new_login.json()["accessToken"])

        # Delete account rejects wrong password, succeeds on right password & cascades
        bad_del = self.client.request("DELETE", "/api/account", headers=new_hdr, json={"password": "wrong"})
        self.assertEqual(bad_del.status_code, 401)

        good_del = self.client.request(
            "DELETE", "/api/account", headers=new_hdr, json={"password": "CharlieNewPass456!"}
        )
        self.assertEqual(good_del.status_code, 200)
        self.assertEqual(
            self.client.post("/api/auth/login", json={"email": "charlie@campus.edu", "password": "CharlieNewPass456!"}).status_code,
            401,
        )

    def test_12_code_playground_runner_endpoints(self):
        meta = self.client.get("/api/run")
        self.assertEqual(meta.status_code, 200)
        langs = meta.json().get("supportedLanguages", [])
        for expected in ("web", "python310", "python39-ml", "javascript", "sql", "cpp", "c"):
            self.assertIn(expected, langs)

        # Invalid language rejected
        bad = self.client.post("/api/run", json={"language": "brainfuck", "code": "+++."})
        self.assertEqual(bad.status_code, 422)

        # Python 3.10
        py = self.client.post(
            "/api/run",
            json={"language": "python310", "code": "print('hello-' + str(21 * 2))"},
        )
        self.assertEqual(py.status_code, 200)
        self.assertTrue(py.json()["success"], py.json())
        self.assertIn("hello-42", py.json()["stdout"])

        # Python 3.9 (ML) with numpy & pandas
        ml = self.client.post(
            "/api/run",
            json={
                "language": "python39-ml",
                "code": "import numpy as np, pandas as pd\ndf = pd.DataFrame({'s': [10, 20, 30]})\nprint(int(df['s'].mean()), int(np.sum(df['s'])))",
            },
        )
        self.assertEqual(ml.status_code, 200)
        self.assertTrue(ml.json()["success"], ml.json())
        self.assertIn("20 60", ml.json()["stdout"])

        # SQL (SQLite) with comment + JOIN returning structured table
        sql = self.client.post(
            "/api/run",
            json={
                "language": "sql",
                "code": "-- Top scholars\nSELECT s.name, c.code, e.score FROM enrollments e JOIN students s ON s.id = e.student_id JOIN courses c ON c.code = e.course_code ORDER BY e.score DESC LIMIT 3;",
            },
        )
        self.assertEqual(sql.status_code, 200)
        body = sql.json()
        self.assertTrue(body["success"], body)
        self.assertIsNotNone(body.get("table"))
        self.assertEqual(body["table"]["columns"], ["name", "code", "score"])
        self.assertEqual(len(body["table"]["rows"]), 3)

        # JavaScript
        js = self.client.post(
            "/api/run",
            json={"language": "javascript", "code": "console.log('js-ok', 6 * 7);"},
        )
        self.assertEqual(js.status_code, 200)
        self.assertTrue(js.json()["success"], js.json())
        self.assertIn("js-ok 42", js.json()["stdout"])

        # Alias + Unicode/emoji safety on Windows
        alias = self.client.post(
            "/api/run",
            json={"language": "python", "code": "print('Price: ₹349 ✅')"},
        )
        self.assertEqual(alias.status_code, 200)
        self.assertTrue(alias.json()["success"], alias.json())
        self.assertIn("₹349", alias.json()["stdout"])

        # SQL block comment + line comment together
        sql_cmt = self.client.post(
            "/api/run",
            json={"language": "sql", "code": "/* block */ -- line\nSELECT COUNT(*) AS total FROM students;"},
        )
        self.assertEqual(sql_cmt.status_code, 200)
        self.assertTrue(sql_cmt.json()["success"], sql_cmt.json())
        self.assertEqual(sql_cmt.json()["table"]["rows"][0][0], 5)


if __name__ == "__main__":
    unittest.main(verbosity=2)
