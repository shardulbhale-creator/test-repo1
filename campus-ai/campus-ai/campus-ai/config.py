import os
import secrets
from pathlib import Path
from typing import List

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")


def _load_or_create_jwt_secret() -> str:
    env_secret = os.getenv("JWT_SECRET", "").strip()
    if env_secret:
        if len(env_secret) < 32:
            raise RuntimeError("JWT_SECRET must be at least 32 characters long.")
        return env_secret

    # Persist a strong random secret for local development so restarts keep sessions valid.
    secret_file = BASE_DIR / ".jwt_secret"
    if secret_file.exists():
        stored = secret_file.read_text(encoding="utf-8").strip()
        if len(stored) >= 32:
            return stored

    generated = secrets.token_urlsafe(48)
    try:
        secret_file.write_text(generated, encoding="utf-8")
        try:
            os.chmod(secret_file, 0o600)
        except OSError:
            pass
    except OSError:
        # Read-only filesystem fallback (still cryptographically strong for process lifetime)
        pass
    return generated


def _parse_origins(raw: str) -> List[str]:
    origins = [item.strip().rstrip("/") for item in raw.split(",") if item.strip()]
    return origins or [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]


class Settings:
    APP_NAME: str = "Campus AI API"
    APP_VERSION: str = "3.0.0"
    ENV: str = os.getenv("APP_ENV", "development").lower()
    IS_PROD: bool = ENV == "production"

    # Security
    JWT_SECRET: str = _load_or_create_jwt_secret()
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_TTL_SECONDS: int = int(os.getenv("ACCESS_TOKEN_TTL_SECONDS", str(3600 * 6)))  # 6 hours
    REFRESH_TOKEN_TTL_SECONDS: int = int(os.getenv("REFRESH_TOKEN_TTL_SECONDS", str(86400 * 14)))  # 14 days
    ALLOW_DEMO_USERS: bool = os.getenv("ALLOW_DEMO_USERS", "true").lower() == "true"

    # CORS (never combine wildcard "*" with allow_credentials=True)
    CORS_ORIGINS: List[str] = _parse_origins(
        os.getenv(
            "CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173,https://test-repo1-xie7.vercel.app",
        )
    )

    # Database
    DB_PATH: str = os.getenv("DATABASE_PATH", str(BASE_DIR / "campus_ai.db"))

    # Rate Limiting (requests per window seconds)
    RATE_LIMIT_AUTH_MAX: int = int(os.getenv("RATE_LIMIT_AUTH_MAX", "20"))
    RATE_LIMIT_AUTH_WINDOW: int = int(os.getenv("RATE_LIMIT_AUTH_WINDOW", "60"))
    RATE_LIMIT_AI_MAX: int = int(os.getenv("RATE_LIMIT_AI_MAX", "30"))
    RATE_LIMIT_AI_WINDOW: int = int(os.getenv("RATE_LIMIT_AI_WINDOW", "60"))
    RATE_LIMIT_GENERAL_MAX: int = int(os.getenv("RATE_LIMIT_GENERAL_MAX", "120"))
    RATE_LIMIT_GENERAL_WINDOW: int = int(os.getenv("RATE_LIMIT_GENERAL_WINDOW", "60"))

    # AI (Google Gemini)
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "").strip()
    GEMINI_MODEL: str = os.getenv("GEMINI_MODEL", "gemini-2.5-flash-lite").strip()
    GEMINI_FALLBACK_MODEL: str = os.getenv("GEMINI_FALLBACK_MODEL", "gemini-2.5-flash").strip()
    GEMINI_TIMEOUT_MS: int = int(os.getenv("GEMINI_TIMEOUT_MS", "30000"))


settings = Settings()
