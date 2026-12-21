import json
import logging
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from ai_service import (
    analyze_code_snippet,
    generate_chat_answer,
    generate_quiz_questions,
    generate_study_plan_doc,
)
from code_runner import SUPPORTED_LANGUAGES, execute_code
from config import settings
from database import (
    check_db_health,
    get_completed_modules,
    get_db,
    get_study_activity_log,
    get_user_notes,
    init_db,
    log_audit_event,
    utc_now_iso,
)
from rate_limit import enforce_rate_limit, get_client_ip
from schemas import (
    AuthActionRequest,
    ChangePasswordRequest,
    ChatRequest,
    CodeRequest,
    CodeRunRequest,
    ConversationCreateRequest,
    DeleteAccountRequest,
    DemoLoginRequest,
    LoginRequest,
    ModuleToggleRequest,
    NoteCreateRequest,
    NoteUpdateRequest,
    ProfileUpdateRequest,
    QuizAttemptRequest,
    QuizRequest,
    RefreshTokenRequest,
    RegisterRequest,
    StudyPlanRequest,
    SyncActionRequest,
    normalize_email,
    serialize_note,
    serialize_user,
)
from security import (
    create_access_token,
    create_refresh_token,
    decode_access_token,
    extract_bearer_token,
    hash_password,
    hash_refresh_token,
    optional_auth_claims,
    require_auth_claims,
    verify_password,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger("campus_ai.api")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    logger.info("Campus AI API v%s started (env=%s, db=%s)", settings.APP_VERSION, settings.ENV, settings.DB_PATH)
    yield
    logger.info("Campus AI API shutting down")


app = FastAPI(
    title=settings.APP_NAME,
    description="Hardened multi-degree academic learning backend with scrypt auth, signed HS256 JWTs, refresh token rotation, normalized SQLite persistence, rate limiting, and Gemini AI services.",
    version=settings.APP_VERSION,
    lifespan=lifespan,
    docs_url="/docs" if not settings.IS_PROD else None,
    redoc_url="/redoc" if not settings.IS_PROD else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
)


# =============================================================================
# MIDDLEWARE: REQUEST ID, SECURITY HEADERS & ACCESS LOGGING
# =============================================================================
@app.middleware("http")
async def security_and_logging_middleware(request: Request, call_next):
    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
    request.state.request_id = request_id
    started = time.perf_counter()

    response: Response = await call_next(request)
    elapsed_ms = (time.perf_counter() - started) * 1000.0

    response.headers["X-Request-ID"] = request_id
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if settings.IS_PROD:
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"

    logger.info(
        "%s %s -> %d (%.1fms) rid=%s",
        request.method,
        request.url.path,
        response.status_code,
        elapsed_ms,
        request_id,
    )
    return response


# =============================================================================
# CONSISTENT ERROR HANDLERS
# =============================================================================
def _error_response(request: Request, status_code: int, code: str, message: str, headers: Optional[Dict[str, str]] = None):
    rid = getattr(request.state, "request_id", "unknown")
    return JSONResponse(
        status_code=status_code,
        content={"error": {"code": code, "message": message, "requestId": rid}},
        headers=headers,
    )


@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    code_map = {
        400: "BAD_REQUEST",
        401: "UNAUTHORIZED",
        403: "FORBIDDEN",
        404: "NOT_FOUND",
        409: "CONFLICT",
        422: "VALIDATION_ERROR",
        429: "RATE_LIMITED",
        503: "SERVICE_UNAVAILABLE",
    }
    return _error_response(
        request,
        exc.status_code,
        code_map.get(exc.status_code, "HTTP_ERROR"),
        str(exc.detail),
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    loc = ".".join(str(x) for x in first.get("loc", []) if x != "body")
    msg = first.get("msg", "Invalid request payload.")
    detail = f"{loc}: {msg}" if loc else msg
    return _error_response(request, 422, "VALIDATION_ERROR", detail)


@app.exception_handler(Exception)
async def unhandled_exception_handler(request: Request, exc: Exception):
    logger.exception("Unhandled error rid=%s: %s", getattr(request.state, "request_id", "unknown"), exc)
    return _error_response(
        request,
        status.HTTP_500_INTERNAL_SERVER_ERROR,
        "INTERNAL_ERROR",
        "An unexpected server error occurred. Please try again later.",
    )


# =============================================================================
# AUTH HELPERS
# =============================================================================
def _issue_session_bundle(conn, user_row, request: Request) -> Dict[str, Any]:
    now = utc_now_iso()
    email = user_row["email"]
    user_id = user_row["id"]
    role = user_row["role"] if "role" in user_row.keys() else "student"

    access_token = create_access_token(user_id=user_id, email=email, role=role)
    raw_refresh = create_refresh_token()
    refresh_hash = hash_refresh_token(raw_refresh)
    expires_at = datetime.now(timezone.utc).timestamp() + settings.REFRESH_TOKEN_TTL_SECONDS

    conn.execute(
        """
        INSERT INTO refresh_tokens (token_hash, user_id, expires_at, revoked_at, user_agent, created_at)
        VALUES (?, ?, ?, NULL, ?, ?)
        """,
        (refresh_hash, user_id, expires_at, request.headers.get("user-agent", "")[:250], now),
    )
    conn.execute("UPDATE users SET last_login_at = ? WHERE id = ?", (now, user_id))

    completed = get_completed_modules(conn, email)
    activity_log = get_study_activity_log(conn, email)
    notes = [serialize_note(n) for n in get_user_notes(conn, email)]

    return {
        "success": True,
        "token": access_token,
        "accessToken": access_token,
        "refreshToken": raw_refresh,
        "tokenType": "bearer",
        "expiresIn": settings.ACCESS_TOKEN_TTL_SECONDS,
        "user": serialize_user(user_row, completed, activity_log),
        "notes": notes,
        "syncedAt": now,
    }


def _register_user(conn, payload: RegisterRequest, request: Request) -> Dict[str, Any]:
    existing = conn.execute("SELECT id FROM users WHERE email = ?", (payload.email,)).fetchone()
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    now = utc_now_iso()
    user_id = f"user-{uuid.uuid4().hex[:12]}"
    pw_hash = hash_password(payload.password)

    conn.execute(
        """
        INSERT INTO users (
            id, email, password_hash, name, degree_id, degree, career_path,
            grad_year, avatar, streak_days, quiz_score, role, is_active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 150, 'student', 1, ?, ?)
        """,
        (
            user_id,
            payload.email,
            pw_hash,
            payload.name,
            payload.degreeId,
            payload.degree,
            payload.careerPath,
            payload.gradYear,
            payload.avatar,
            now,
            now,
        ),
    )
    conn.execute(
        "INSERT INTO progress (user_email, completed_modules, quiz_answers, last_synced_at) VALUES (?, '[]', '{}', ?)",
        (payload.email, now),
    )
    conn.execute(
        """
        INSERT INTO notes (id, user_email, title, subject, content, pinned, deleted_at, created_at, updated_at)
        VALUES (?, ?, ?, 'Orientation', ?, 1, NULL, ?, ?)
        """,
        (
            f"note-{uuid.uuid4().hex[:12]}",
            payload.email,
            f"Welcome to Campus AI — {payload.degree}",
            f"Welcome **{payload.name}**!\n\nYour cloud academic profile is secured with hashed credentials and signed JWT sessions.\n- Degree: {payload.degree}\n- Career Track: {payload.careerPath}",
            now,
            now,
        ),
    )

    user_row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    log_audit_event(
        conn,
        "register",
        user_email=payload.email,
        ip_address=get_client_ip(request),
        request_id=getattr(request.state, "request_id", ""),
        metadata={"degreeId": payload.degreeId},
    )
    bundle = _issue_session_bundle(conn, user_row, request)
    bundle["message"] = f"Account successfully created for {payload.name}!"
    return bundle


def _login_user(conn, email: str, password: str, request: Request) -> Dict[str, Any]:
    enforce_rate_limit(request, "login-account", 10, 60, subject_key=f"{get_client_ip(request)}:{email}")
    user_row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
    if not user_row or not user_row["is_active"]:
        log_audit_event(
            conn,
            "login_failed",
            user_email=email,
            ip_address=get_client_ip(request),
            request_id=getattr(request.state, "request_id", ""),
            metadata={"reason": "not_found_or_inactive"},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    if not verify_password(password, user_row["password_hash"]):
        log_audit_event(
            conn,
            "login_failed",
            user_email=email,
            ip_address=get_client_ip(request),
            request_id=getattr(request.state, "request_id", ""),
            metadata={"reason": "bad_password"},
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    log_audit_event(
        conn,
        "login",
        user_email=email,
        ip_address=get_client_ip(request),
        request_id=getattr(request.state, "request_id", ""),
    )
    bundle = _issue_session_bundle(conn, user_row, request)
    bundle["message"] = f"Welcome back, {user_row['name']}!"
    return bundle


def _demo_login(conn, scholar_key: str, request: Request) -> Dict[str, Any]:
    if not settings.ALLOW_DEMO_USERS:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Demo accounts are disabled on this server.",
        )

    user_row = conn.execute(
        "SELECT * FROM users WHERE email = ? AND is_active = 1", (scholar_key,)
    ).fetchone()
    if not user_row:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Demo scholar not found.")

    bundle = _issue_session_bundle(conn, user_row, request)
    bundle["message"] = f"Welcome back, {user_row['name']}!"
    return bundle


def _rotate_refresh_token(conn, raw_refresh: str, request: Request) -> Dict[str, Any]:
    now_ts = datetime.now(timezone.utc).timestamp()
    now = utc_now_iso()
    token_hash = hash_refresh_token(raw_refresh)

    row = conn.execute("SELECT * FROM refresh_tokens WHERE token_hash = ?", (token_hash,)).fetchone()
    if not row or row["revoked_at"] is not None or row["expires_at"] <= now_ts:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token is invalid, revoked, or expired.",
        )

    user_row = conn.execute(
        "SELECT * FROM users WHERE id = ? AND is_active = 1", (row["user_id"],)
    ).fetchone()
    if not user_row:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Account no longer active.")

    # Revoke old refresh token (one-time rotation)
    conn.execute("UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ?", (now, token_hash))
    return _issue_session_bundle(conn, user_row, request)


# =============================================================================
# HEALTH & READINESS
# =============================================================================
@app.get("/")
def home():
    return {
        "status": "online",
        "service": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "persistence": "sqlite-wal",
        "aiConfigured": bool(settings.GEMINI_API_KEY),
    }


@app.get("/health")
@app.get("/api/health")
def health():
    db_ok = check_db_health()
    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "unreachable",
        "persistence": "sqlite-wal",
        "aiConfigured": bool(settings.GEMINI_API_KEY),
        "version": settings.APP_VERSION,
        "timestamp": utc_now_iso(),
    }


@app.get("/ready")
@app.get("/api/ready")
def ready():
    if not check_db_health():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is not ready.",
        )
    return {"ready": True, "timestamp": utc_now_iso()}


# =============================================================================
# MODERN REST AUTH ENDPOINTS (/api/auth/*)
# =============================================================================
@app.post("/api/auth/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, request: Request):
    enforce_rate_limit(request, "auth", settings.RATE_LIMIT_AUTH_MAX, settings.RATE_LIMIT_AUTH_WINDOW)
    with get_db() as conn:
        return _register_user(conn, payload, request)


@app.post("/api/auth/login")
def login(payload: LoginRequest, request: Request):
    enforce_rate_limit(request, "auth", settings.RATE_LIMIT_AUTH_MAX, settings.RATE_LIMIT_AUTH_WINDOW)
    with get_db() as conn:
        return _login_user(conn, payload.email, payload.password, request)


@app.post("/api/auth/demo")
def demo_login(payload: DemoLoginRequest, request: Request):
    enforce_rate_limit(request, "auth", settings.RATE_LIMIT_AUTH_MAX, settings.RATE_LIMIT_AUTH_WINDOW)
    with get_db() as conn:
        return _demo_login(conn, payload.scholarKey, request)


@app.post("/api/auth/refresh")
def refresh_session(payload: RefreshTokenRequest, request: Request):
    enforce_rate_limit(request, "auth", settings.RATE_LIMIT_AUTH_MAX, settings.RATE_LIMIT_AUTH_WINDOW)
    with get_db() as conn:
        return _rotate_refresh_token(conn, payload.refreshToken, request)


@app.post("/api/auth/logout")
def logout(payload: Optional[RefreshTokenRequest] = None, claims: Optional[Dict[str, Any]] = Depends(optional_auth_claims)):
    now = utc_now_iso()
    with get_db() as conn:
        if payload and payload.refreshToken:
            conn.execute(
                "UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ?",
                (now, hash_refresh_token(payload.refreshToken)),
            )
        elif claims:
            conn.execute(
                "UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL",
                (now, claims["sub"]),
            )
    return {"success": True, "message": "Signed out and session revoked."}


@app.get("/api/auth/me")
def get_me(claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        user_row = conn.execute("SELECT * FROM users WHERE id = ?", (claims["sub"],)).fetchone()
        if not user_row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
        return {
            "user": serialize_user(
                user_row,
                get_completed_modules(conn, user_row["email"]),
                get_study_activity_log(conn, user_row["email"]),
            ),
            "notesCount": conn.execute(
                "SELECT COUNT(*) AS c FROM notes WHERE user_email = ? AND deleted_at IS NULL",
                (user_row["email"],),
            ).fetchone()["c"],
        }


@app.patch("/api/auth/me")
def update_me(payload: ProfileUpdateRequest, request: Request, claims: Dict[str, Any] = Depends(require_auth_claims)):
    updates = {
        "name": payload.name.strip() if payload.name else None,
        "degree_id": payload.degreeId,
        "degree": payload.degree,
        "career_path": payload.careerPath,
        "grad_year": payload.gradYear,
        "avatar": payload.avatar,
        "bio": payload.bio.strip() if payload.bio is not None else None,
        "daily_goal_minutes": payload.dailyGoalMinutes,
    }
    fields = {k: v for k, v in updates.items() if v is not None}
    if not fields:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No profile fields provided.")

    fields["updated_at"] = utc_now_iso()
    set_clause = ", ".join(f"{col} = ?" for col in fields)
    values = list(fields.values()) + [claims["sub"]]

    with get_db() as conn:
        conn.execute(f"UPDATE users SET {set_clause} WHERE id = ?", values)
        user_row = conn.execute("SELECT * FROM users WHERE id = ?", (claims["sub"],)).fetchone()
        if not user_row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")
        log_audit_event(
            conn,
            "profile_updated",
            user_email=user_row["email"],
            ip_address=get_client_ip(request),
            request_id=getattr(request.state, "request_id", ""),
            metadata={"fields": list(fields.keys())},
        )
        return {
            "success": True,
            "user": serialize_user(
                user_row,
                get_completed_modules(conn, user_row["email"]),
                get_study_activity_log(conn, user_row["email"]),
            ),
        }


@app.post("/api/auth/change-password")
def change_password(payload: ChangePasswordRequest, request: Request, claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        user_row = conn.execute("SELECT * FROM users WHERE id = ?", (claims["sub"],)).fetchone()
        if not user_row or not verify_password(payload.currentPassword, user_row["password_hash"]):
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Current password is incorrect.")

        now = utc_now_iso()
        conn.execute(
            "UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
            (hash_password(payload.newPassword), now, claims["sub"]),
        )
        # Revoke all existing refresh sessions on password change
        conn.execute(
            "UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL",
            (now, claims["sub"]),
        )
        log_audit_event(
            conn,
            "password_changed",
            user_email=user_row["email"],
            ip_address=get_client_ip(request),
            request_id=getattr(request.state, "request_id", ""),
        )
        return {"success": True, "message": "Password updated. Please sign in again on other devices."}


# =============================================================================
# SERVER-COMPUTED ANALYTICS, GDPR EXPORT & ACCOUNT DELETION
# =============================================================================
@app.get("/api/stats")
def get_account_stats(claims: Dict[str, Any] = Depends(require_auth_claims)):
    email = claims["email"]
    with get_db() as conn:
        user_row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if not user_row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

        completed = get_completed_modules(conn, email)
        activity_log = get_study_activity_log(conn, email)
        notes_count = conn.execute(
            "SELECT COUNT(*) AS c FROM notes WHERE user_email = ? AND deleted_at IS NULL", (email,)
        ).fetchone()["c"]
        quiz_rows = conn.execute(
            "SELECT is_correct, xp_awarded FROM quiz_attempts WHERE user_email = ?", (email,)
        ).fetchall()
        total_attempts = len(quiz_rows)
        correct_attempts = sum(1 for r in quiz_rows if r["is_correct"])
        active_days_count = sum(
            1
            for entry in activity_log.values()
            if isinstance(entry, dict) and ((entry.get("actions") or 0) > 0 or (entry.get("xp") or 0) > 0)
        )
        conv_count = conn.execute(
            "SELECT COUNT(*) AS c FROM ai_conversations WHERE user_email = ?", (email,)
        ).fetchone()["c"]
        plans_count = conn.execute(
            "SELECT COUNT(*) AS c FROM study_plans WHERE user_email = ?", (email,)
        ).fetchone()["c"]

        return {
            "email": email,
            "degreeId": user_row["degree_id"],
            "quizScore": user_row["quiz_score"],
            "streakDays": user_row["streak_days"],
            "completedModulesCount": len(completed),
            "notesCount": notes_count,
            "activeStudyDays": active_days_count,
            "quizAttemptsTotal": total_attempts,
            "quizAttemptsCorrect": correct_attempts,
            "quizAccuracyPct": round((correct_attempts / total_attempts) * 100, 1) if total_attempts else 0.0,
            "conversationsCount": conv_count,
            "studyPlansCount": plans_count,
            "studyActivityLog": activity_log,
        }


@app.get("/api/account/export")
def export_account_data(request: Request, claims: Dict[str, Any] = Depends(require_auth_claims)):
    email = claims["email"]
    with get_db() as conn:
        user_row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if not user_row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")
        completed = get_completed_modules(conn, email)
        activity_log = get_study_activity_log(conn, email)
        notes = [serialize_note(n) for n in get_user_notes(conn, email)]
        attempts = [
            dict(r)
            for r in conn.execute("SELECT * FROM quiz_attempts WHERE user_email = ?", (email,)).fetchall()
        ]
        conversations = [
            dict(r)
            for r in conn.execute("SELECT * FROM ai_conversations WHERE user_email = ?", (email,)).fetchall()
        ]
        plans = [
            dict(r)
            for r in conn.execute("SELECT * FROM study_plans WHERE user_email = ?", (email,)).fetchall()
        ]
        log_audit_event(
            conn,
            "account_exported",
            user_email=email,
            ip_address=get_client_ip(request),
            request_id=getattr(request.state, "request_id", ""),
        )
        return {
            "appName": settings.APP_NAME,
            "exportedAt": utc_now_iso(),
            "user": serialize_user(user_row, completed, activity_log),
            "notes": notes,
            "quizAttempts": attempts,
            "conversations": conversations,
            "studyPlans": plans,
        }


@app.delete("/api/account")
def delete_account(payload: DeleteAccountRequest, request: Request, claims: Dict[str, Any] = Depends(require_auth_claims)):
    email = claims["email"]
    with get_db() as conn:
        user_row = conn.execute("SELECT * FROM users WHERE id = ?", (claims["sub"],)).fetchone()
        if not user_row or not verify_password(payload.password, user_row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Password confirmation failed.",
            )

        # Cascade wipe user-owned rows across all tables
        conn.execute("DELETE FROM ai_messages WHERE user_email = ?", (email,))
        conn.execute("DELETE FROM ai_conversations WHERE user_email = ?", (email,))
        conn.execute("DELETE FROM study_plans WHERE user_email = ?", (email,))
        conn.execute("DELETE FROM quiz_attempts WHERE user_email = ?", (email,))
        conn.execute("DELETE FROM module_progress WHERE user_email = ?", (email,))
        conn.execute("DELETE FROM progress WHERE user_email = ?", (email,))
        conn.execute("DELETE FROM notes WHERE user_email = ?", (email,))
        conn.execute("DELETE FROM refresh_tokens WHERE user_id = ?", (claims["sub"],))
        conn.execute("DELETE FROM users WHERE id = ?", (claims["sub"],))
        log_audit_event(
            conn,
            "account_deleted",
            user_email=email,
            ip_address=get_client_ip(request),
            request_id=getattr(request.state, "request_id", ""),
        )
        return {"success": True, "message": "Account and all associated data permanently deleted."}


@app.get("/api/account/audit-logs")
def get_my_audit_logs(claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, event, ip_address, request_id, metadata, created_at FROM audit_logs WHERE user_email = ? ORDER BY created_at DESC LIMIT 50",
            (claims["email"],),
        ).fetchall()
        return {"logs": [dict(r) for r in rows]}


# =============================================================================
# BACKWARDS-COMPATIBLE /auth & /api/auth ACTION ROUTER (HARDENED)
# =============================================================================
@app.post("/auth")
@app.post("/api/auth")
def auth_action(payload: AuthActionRequest, request: Request):
    enforce_rate_limit(request, "auth", settings.RATE_LIMIT_AUTH_MAX, settings.RATE_LIMIT_AUTH_WINDOW)
    action = payload.action

    with get_db() as conn:
        if action == "demo-login":
            key = payload.scholarKey or payload.email or ""
            if not key:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="scholarKey is required.")
            return _demo_login(conn, normalize_email(key), request)

        if action == "login":
            if not payload.email or not payload.password:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email and password are required.")
            return _login_user(conn, normalize_email(payload.email), payload.password, request)

        if action == "register":
            prof = payload.profile
            if not payload.email or not payload.password or not prof or not prof.name:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Full name, email, and password (min 8 chars) are required.",
                )
            reg = RegisterRequest(
                name=prof.name,
                email=payload.email,
                password=payload.password,
                degreeId=prof.degreeId or "mbbs",
                degree=prof.degree or "MBBS (Medicine & Surgery)",
                careerPath=prof.careerPath or "clinical-cardiothoracic",
                gradYear=prof.gradYear or "2027",
                avatar=prof.avatar or "🎓",
            )
            return JSONResponse(status_code=status.HTTP_201_CREATED, content=_register_user(conn, reg, request))

        if action == "refresh":
            if not payload.refreshToken:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="refreshToken is required.")
            return _rotate_refresh_token(conn, payload.refreshToken, request)

        if action == "logout":
            if payload.refreshToken:
                conn.execute(
                    "UPDATE refresh_tokens SET revoked_at = ? WHERE token_hash = ?",
                    (utc_now_iso(), hash_refresh_token(payload.refreshToken)),
                )
            return {"success": True, "message": "Signed out."}

        if action == "verify":
            token = extract_bearer_token(request.headers.get("authorization")) or payload.token
            if not token:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="No token provided.")
            try:
                claims = decode_access_token(token)
            except ValueError as exc:
                raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=f"Invalid token: {exc}") from exc
            return {"valid": True, "email": claims["email"], "id": claims["sub"], "role": claims.get("role", "student")}

    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported action.")


# =============================================================================
# NOTES REST CRUD (/api/notes) — AUTHENTICATED & OWNERSHIP-SCOPED
# =============================================================================
@app.get("/api/notes")
def list_notes(claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        rows = get_user_notes(conn, claims["email"])
        return {"notes": [serialize_note(r) for r in rows], "count": len(rows)}


@app.post("/api/notes", status_code=status.HTTP_201_CREATED)
def create_note(payload: NoteCreateRequest, claims: Dict[str, Any] = Depends(require_auth_claims)):
    now = utc_now_iso()
    note_id = payload.id or f"note-{uuid.uuid4().hex[:12]}"
    with get_db() as conn:
        existing = conn.execute("SELECT user_email FROM notes WHERE id = ?", (note_id,)).fetchone()
        if existing and existing["user_email"] != claims["email"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot overwrite another user's note.")

        conn.execute(
            """
            INSERT INTO notes (id, user_email, title, subject, content, pinned, deleted_at, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                title = excluded.title,
                subject = excluded.subject,
                content = excluded.content,
                pinned = excluded.pinned,
                deleted_at = NULL,
                updated_at = excluded.updated_at
            """,
            (
                note_id,
                claims["email"],
                payload.title.strip(),
                payload.subject.strip(),
                payload.content,
                1 if payload.pinned else 0,
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
        return {"note": serialize_note(row)}


@app.patch("/api/notes/{note_id}")
def update_note(note_id: str, payload: NoteUpdateRequest, claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        row = conn.execute("SELECT * FROM notes WHERE id = ? AND deleted_at IS NULL", (note_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found.")
        if row["user_email"] != claims["email"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

        fields: Dict[str, Any] = {}
        if payload.title is not None:
            fields["title"] = payload.title.strip()
        if payload.subject is not None:
            fields["subject"] = payload.subject.strip()
        if payload.content is not None:
            fields["content"] = payload.content
        if payload.pinned is not None:
            fields["pinned"] = 1 if payload.pinned else 0
        if not fields:
            return {"note": serialize_note(row)}

        fields["updated_at"] = utc_now_iso()
        set_clause = ", ".join(f"{k} = ?" for k in fields)
        conn.execute(f"UPDATE notes SET {set_clause} WHERE id = ?", list(fields.values()) + [note_id])
        updated = conn.execute("SELECT * FROM notes WHERE id = ?", (note_id,)).fetchone()
        return {"note": serialize_note(updated)}


@app.delete("/api/notes/{note_id}")
def delete_note(note_id: str, claims: Dict[str, Any] = Depends(require_auth_claims)):
    now = utc_now_iso()
    with get_db() as conn:
        row = conn.execute("SELECT user_email FROM notes WHERE id = ? AND deleted_at IS NULL", (note_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found.")
        if row["user_email"] != claims["email"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

        conn.execute("UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ?", (now, now, note_id))
        return {"success": True, "deletedId": note_id, "deletedAt": now}


# =============================================================================
# PROGRESS & QUIZ ATTEMPTS (/api/progress, /api/quiz-attempts)
# =============================================================================
@app.get("/api/progress")
def get_progress(claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        email = claims["email"]
        user_row = conn.execute("SELECT quiz_score, streak_days FROM users WHERE email = ?", (email,)).fetchone()
        completed = get_completed_modules(conn, email)
        attempts = conn.execute(
            "SELECT question_key, selected_index, correct_index, is_correct, xp_awarded FROM quiz_attempts WHERE user_email = ?",
            (email,),
        ).fetchall()
        return {
            "completedModules": completed,
            "quizScore": user_row["quiz_score"] if user_row else 0,
            "streakDays": user_row["streak_days"] if user_row else 1,
            "quizAttempts": [dict(a) for a in attempts],
        }


@app.put("/api/progress/modules/{module_id}")
def set_module_progress(
    module_id: str,
    payload: ModuleToggleRequest,
    claims: Dict[str, Any] = Depends(require_auth_claims),
):
    now = utc_now_iso()
    email = claims["email"]
    clean_id = module_id.strip()
    if not clean_id or len(clean_id) > 80:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid module id.")

    with get_db() as conn:
        exists = conn.execute(
            "SELECT 1 FROM module_progress WHERE user_email = ? AND module_id = ?",
            (email, clean_id),
        ).fetchone()

        xp_delta = 0
        if payload.completed and not exists:
            conn.execute(
                "INSERT INTO module_progress (user_email, module_id, completed_at) VALUES (?, ?, ?)",
                (email, clean_id, now),
            )
            xp_delta = 25
        elif not payload.completed and exists:
            conn.execute(
                "DELETE FROM module_progress WHERE user_email = ? AND module_id = ?",
                (email, clean_id),
            )
            xp_delta = -25

        if xp_delta:
            conn.execute(
                "UPDATE users SET quiz_score = MAX(0, quiz_score + ?), updated_at = ? WHERE email = ?",
                (xp_delta, now, email),
            )

        completed = get_completed_modules(conn, email)
        conn.execute(
            """
            INSERT INTO progress (user_email, completed_modules, quiz_answers, last_synced_at)
            VALUES (?, ?, '{}', ?)
            ON CONFLICT(user_email) DO UPDATE SET
                completed_modules = excluded.completed_modules,
                last_synced_at = excluded.last_synced_at
            """,
            (email, json.dumps(completed), now),
        )
        score = conn.execute("SELECT quiz_score FROM users WHERE email = ?", (email,)).fetchone()["quiz_score"]
        return {"completedModules": completed, "quizScore": score, "xpDelta": xp_delta}


@app.post("/api/quiz-attempts")
def record_quiz_attempt(payload: QuizAttemptRequest, claims: Dict[str, Any] = Depends(require_auth_claims)):
    now = utc_now_iso()
    email = claims["email"]
    is_correct = payload.selectedIndex == payload.correctIndex
    xp = 50 if is_correct else 0

    with get_db() as conn:
        existing = conn.execute(
            "SELECT id, xp_awarded, is_correct FROM quiz_attempts WHERE user_email = ? AND question_key = ?",
            (email, payload.questionKey),
        ).fetchone()
        if existing:
            score = conn.execute("SELECT quiz_score FROM users WHERE email = ?", (email,)).fetchone()["quiz_score"]
            return {
                "recorded": False,
                "duplicate": True,
                "isCorrect": bool(existing["is_correct"]),
                "xpAwarded": 0,
                "quizScore": score,
            }

        conn.execute(
            """
            INSERT INTO quiz_attempts (
                id, user_email, subject_id, question_key, topic, question,
                selected_index, correct_index, is_correct, xp_awarded, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                f"qa-{uuid.uuid4().hex[:12]}",
                email,
                payload.subjectId,
                payload.questionKey,
                payload.topic,
                payload.question,
                payload.selectedIndex,
                payload.correctIndex,
                1 if is_correct else 0,
                xp,
                now,
            ),
        )
        if xp:
            conn.execute(
                "UPDATE users SET quiz_score = quiz_score + ?, updated_at = ? WHERE email = ?",
                (xp, now, email),
            )
        score = conn.execute("SELECT quiz_score FROM users WHERE email = ?", (email,)).fetchone()["quiz_score"]
        return {"recorded": True, "duplicate": False, "isCorrect": is_correct, "xpAwarded": xp, "quizScore": score}


@app.get("/api/quiz-attempts")
def list_quiz_attempts(claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM quiz_attempts WHERE user_email = ? ORDER BY created_at DESC LIMIT 100",
            (claims["email"],),
        ).fetchall()
        total = len(rows)
        correct = sum(1 for r in rows if r["is_correct"])
        return {
            "attempts": [dict(r) for r in rows],
            "stats": {
                "total": total,
                "correct": correct,
                "accuracy": round((correct / total) * 100, 1) if total else 0.0,
            },
        }


# =============================================================================
# AUTHENTICATED CLOUD SYNC (/sync & /api/sync) — WITH TOMBSTONE DELETES
# =============================================================================
@app.post("/sync")
@app.post("/api/sync")
def sync(
    request_body: SyncActionRequest,
    request: Request,
    claims: Dict[str, Any] = Depends(require_auth_claims),
):
    enforce_rate_limit(request, "sync", settings.RATE_LIMIT_GENERAL_MAX, settings.RATE_LIMIT_GENERAL_WINDOW, claims["email"])

    auth_email = claims["email"].lower()
    if request_body.email and request_body.email.strip().lower() != auth_email:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot sync data belonging to another account.",
        )

    now = utc_now_iso()
    with get_db() as conn:
        if request_body.action == "pull":
            user_row = conn.execute("SELECT * FROM users WHERE email = ?", (auth_email,)).fetchone()
            if not user_row:
                raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")
            completed = get_completed_modules(conn, auth_email)
            activity_log = get_study_activity_log(conn, auth_email)
            notes = [serialize_note(n) for n in get_user_notes(conn, auth_email)]
            return {
                "status": "synced",
                "syncedAt": now,
                "data": {
                    "student": serialize_user(user_row, completed, activity_log),
                    "notes": notes,
                },
            }

        # PUSH
        payload = request_body.payload or {}
        student = payload.get("student") or {}
        notes = payload.get("notes") or []
        deleted_note_ids: List[str] = payload.get("deletedNoteIds") or []

        if isinstance(student, dict) and student:
            conn.execute(
                """
                UPDATE users
                SET name = COALESCE(?, name),
                    degree_id = COALESCE(?, degree_id),
                    degree = COALESCE(?, degree),
                    career_path = COALESCE(?, career_path),
                    grad_year = COALESCE(?, grad_year),
                    avatar = COALESCE(?, avatar),
                    bio = COALESCE(?, bio),
                    daily_goal_minutes = COALESCE(?, daily_goal_minutes),
                    streak_days = COALESCE(?, streak_days),
                    quiz_score = COALESCE(?, quiz_score),
                    updated_at = ?
                WHERE email = ?
                """,
                (
                    student.get("name"),
                    student.get("degreeId"),
                    student.get("degree"),
                    student.get("careerPath"),
                    student.get("gradYear"),
                    student.get("avatar"),
                    student.get("bio"),
                    student.get("dailyGoalMinutes"),
                    student.get("streakDays"),
                    student.get("quizScore"),
                    now,
                    auth_email,
                ),
            )

            if isinstance(student.get("studyActivityLog"), dict):
                activity_json = json.dumps(student["studyActivityLog"])
                conn.execute(
                    """
                    INSERT INTO progress (user_email, completed_modules, quiz_answers, study_activity_log, last_synced_at)
                    VALUES (?, '[]', '{}', ?, ?)
                    ON CONFLICT(user_email) DO UPDATE SET
                        study_activity_log = excluded.study_activity_log,
                        last_synced_at = excluded.last_synced_at
                    """,
                    (auth_email, activity_json, now),
                )

            if isinstance(student.get("completedModules"), list):
                clean_mods = sorted({str(m).strip() for m in student["completedModules"] if str(m).strip()})
                conn.execute("DELETE FROM module_progress WHERE user_email = ?", (auth_email,))
                for mod_id in clean_mods:
                    conn.execute(
                        "INSERT OR IGNORE INTO module_progress (user_email, module_id, completed_at) VALUES (?, ?, ?)",
                        (auth_email, mod_id, now),
                    )
                conn.execute(
                    """
                    INSERT INTO progress (user_email, completed_modules, quiz_answers, last_synced_at)
                    VALUES (?, ?, '{}', ?)
                    ON CONFLICT(user_email) DO UPDATE SET
                        completed_modules = excluded.completed_modules,
                        last_synced_at = excluded.last_synced_at
                    """,
                    (auth_email, json.dumps(clean_mods), now),
                )

        # Tombstone deletes (only for notes owned by authenticated user)
        for nid in deleted_note_ids:
            if isinstance(nid, str) and nid.strip():
                conn.execute(
                    "UPDATE notes SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_email = ?",
                    (now, now, nid.strip(), auth_email),
                )

        # Upsert notes (refuse overwriting another user's note ID)
        if isinstance(notes, list):
            for n in notes[:500]:
                if not isinstance(n, dict) or not n.get("id"):
                    continue
                nid = str(n["id"])[:120]
                owner = conn.execute("SELECT user_email FROM notes WHERE id = ?", (nid,)).fetchone()
                if owner and owner["user_email"] != auth_email:
                    continue
                conn.execute(
                    """
                    INSERT INTO notes (id, user_email, title, subject, content, pinned, deleted_at, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
                    ON CONFLICT(id) DO UPDATE SET
                        title = excluded.title,
                        subject = excluded.subject,
                        content = excluded.content,
                        pinned = excluded.pinned,
                        deleted_at = NULL,
                        updated_at = excluded.updated_at
                    """,
                    (
                        nid,
                        auth_email,
                        str(n.get("title", "Untitled Note"))[:240],
                        str(n.get("subject", "General"))[:120],
                        str(n.get("content", ""))[:50000],
                        1 if n.get("pinned") else 0,
                        str(n.get("createdAt") or now),
                        str(n.get("updatedAt") or now),
                    ),
                )

        return {
            "success": True,
            "message": "Progress and notes securely synced to database.",
            "syncedAt": now,
        }


# =============================================================================
# AI CONVERSATION HISTORY & STUDY PLANS
# =============================================================================
@app.get("/api/conversations")
def list_conversations(claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM ai_conversations WHERE user_email = ? ORDER BY updated_at DESC LIMIT 50",
            (claims["email"],),
        ).fetchall()
        return {"conversations": [dict(r) for r in rows]}


@app.post("/api/conversations", status_code=status.HTTP_201_CREATED)
def create_conversation(payload: ConversationCreateRequest, claims: Dict[str, Any] = Depends(require_auth_claims)):
    now = utc_now_iso()
    cid = f"conv-{uuid.uuid4().hex[:12]}"
    with get_db() as conn:
        conn.execute(
            "INSERT INTO ai_conversations (id, user_email, degree_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (cid, claims["email"], payload.degreeId or "btech-cs", payload.title or "New Study Session", now, now),
        )
        row = conn.execute("SELECT * FROM ai_conversations WHERE id = ?", (cid,)).fetchone()
        return {"conversation": dict(row)}


@app.get("/api/conversations/{conversation_id}/messages")
def get_conversation_messages(conversation_id: str, claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        conv = conn.execute("SELECT * FROM ai_conversations WHERE id = ?", (conversation_id,)).fetchone()
        if not conv:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
        if conv["user_email"] != claims["email"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
        msgs = conn.execute(
            "SELECT id, role, content, model, created_at FROM ai_messages WHERE conversation_id = ? ORDER BY created_at ASC",
            (conversation_id,),
        ).fetchall()
        return {"conversation": dict(conv), "messages": [dict(m) for m in msgs]}


@app.delete("/api/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        conv = conn.execute("SELECT user_email FROM ai_conversations WHERE id = ?", (conversation_id,)).fetchone()
        if not conv:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conversation not found.")
        if conv["user_email"] != claims["email"]:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")
        conn.execute("DELETE FROM ai_conversations WHERE id = ?", (conversation_id,))
        return {"success": True, "deletedId": conversation_id}


@app.get("/api/study-plans")
def list_study_plans(claims: Dict[str, Any] = Depends(require_auth_claims)):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM study_plans WHERE user_email = ? ORDER BY created_at DESC LIMIT 20",
            (claims["email"],),
        ).fetchall()
        return {"studyPlans": [dict(r) for r in rows]}


# =============================================================================
# AI ENDPOINTS (RATE-LIMITED, VALIDATED, OPTIONAL HISTORY PERSISTENCE)
# =============================================================================
@app.post("/chat")
@app.post("/api/chat")
def chat(
    payload: ChatRequest,
    request: Request,
    claims: Optional[Dict[str, Any]] = Depends(optional_auth_claims),
):
    enforce_rate_limit(
        request,
        "ai-chat",
        settings.RATE_LIMIT_AI_MAX,
        settings.RATE_LIMIT_AI_WINDOW,
        claims["email"] if claims else "",
    )
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please enter a question.")

    result = generate_chat_answer(
        question=question,
        degree=payload.degree or "Higher Education Degree",
        degree_id=payload.degreeId or "btech-cs",
        career=payload.career or "Academic Study",
        discipline=payload.discipline,
    )

    if claims:
        now = utc_now_iso()
        with get_db() as conn:
            conv_id = payload.conversationId
            if conv_id:
                conv = conn.execute("SELECT user_email FROM ai_conversations WHERE id = ?", (conv_id,)).fetchone()
                if not conv or conv["user_email"] != claims["email"]:
                    conv_id = None
            if not conv_id:
                conv_id = f"conv-{uuid.uuid4().hex[:12]}"
                title = question[:70] + ("..." if len(question) > 70 else "")
                conn.execute(
                    "INSERT INTO ai_conversations (id, user_email, degree_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
                    (conv_id, claims["email"], payload.degreeId or "btech-cs", title, now, now),
                )
            conn.execute(
                "INSERT INTO ai_messages (id, conversation_id, user_email, role, content, model, created_at) VALUES (?, ?, ?, 'user', ?, NULL, ?)",
                (f"msg-{uuid.uuid4().hex[:12]}", conv_id, claims["email"], question, now),
            )
            conn.execute(
                "INSERT INTO ai_messages (id, conversation_id, user_email, role, content, model, created_at) VALUES (?, ?, ?, 'assistant', ?, ?, ?)",
                (f"msg-{uuid.uuid4().hex[:12]}", conv_id, claims["email"], result["answer"], result["model"], now),
            )
            conn.execute("UPDATE ai_conversations SET updated_at = ? WHERE id = ?", (now, conv_id))
            result["conversationId"] = conv_id

    return result


@app.post("/quiz")
@app.post("/api/quiz")
def quiz(
    payload: QuizRequest,
    request: Request,
    claims: Optional[Dict[str, Any]] = Depends(optional_auth_claims),
):
    enforce_rate_limit(
        request,
        "ai-quiz",
        settings.RATE_LIMIT_AI_MAX,
        settings.RATE_LIMIT_AI_WINDOW,
        claims["email"] if claims else "",
    )
    return generate_quiz_questions(
        topic=payload.topic.strip(),
        degree=payload.degree or "Higher Education Degree",
        degree_id=payload.degreeId or "btech-cs",
        count=payload.count,
        difficulty=payload.difficulty,
    )


@app.get("/api/run")
def run_code_info():
    return {
        "status": "online",
        "supportedLanguages": ["web", *SUPPORTED_LANGUAGES.keys()],
    }


@app.post("/run")
@app.post("/api/run")
def run_code_endpoint(
    payload: CodeRunRequest,
    request: Request,
    claims: Optional[Dict[str, Any]] = Depends(optional_auth_claims),
):
    enforce_rate_limit(
        request,
        "code-run",
        25,
        60,
        claims["email"] if claims else "",
    )
    return execute_code(
        language=payload.language,
        code=payload.code,
        stdin_data=payload.stdin or "",
    )


@app.post("/code")
@app.post("/api/code")
def code_review(
    payload: CodeRequest,
    request: Request,
    claims: Optional[Dict[str, Any]] = Depends(optional_auth_claims),
):
    enforce_rate_limit(
        request,
        "ai-code",
        settings.RATE_LIMIT_AI_MAX,
        settings.RATE_LIMIT_AI_WINDOW,
        claims["email"] if claims else "",
    )
    return analyze_code_snippet(
        code=payload.code,
        language=payload.language,
        context=payload.context or "",
        action=payload.action,
    )


@app.post("/studyplan")
@app.post("/api/studyplan")
def study_plan(
    payload: StudyPlanRequest,
    request: Request,
    claims: Optional[Dict[str, Any]] = Depends(optional_auth_claims),
):
    enforce_rate_limit(
        request,
        "ai-plan",
        settings.RATE_LIMIT_AI_MAX,
        settings.RATE_LIMIT_AI_WINDOW,
        claims["email"] if claims else "",
    )
    result = generate_study_plan_doc(
        degree=payload.degree,
        days=payload.days,
        hours_per_day=payload.hoursPerDay,
        focus_topic=payload.focusTopic or "",
    )
    if claims:
        with get_db() as conn:
            plan_id = f"plan-{uuid.uuid4().hex[:12]}"
            conn.execute(
                """
                INSERT INTO study_plans (id, user_email, degree, days, hours_per_day, focus_topic, plan_markdown, model, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    plan_id,
                    claims["email"],
                    payload.degree,
                    payload.days,
                    payload.hoursPerDay,
                    payload.focusTopic or "",
                    result["plan"],
                    result["model"],
                    utc_now_iso(),
                ),
            )
            result["id"] = plan_id
    return result
