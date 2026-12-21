import re
from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

EMAIL_RE = re.compile(r"^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$")


def normalize_email(raw: str) -> str:
    email = (raw or "").strip().lower()
    if not EMAIL_RE.match(email):
        raise ValueError("Please provide a valid email address.")
    return email


# =============================================================================
# AUTH SCHEMAS
# =============================================================================
class ProfileInput(BaseModel):
    name: Optional[str] = Field(default=None, max_length=120)
    degreeId: Optional[str] = Field(default="mbbs", max_length=40)
    degree: Optional[str] = Field(default="MBBS (Medicine & Surgery)", max_length=140)
    careerPath: Optional[str] = Field(default="clinical-cardiothoracic", max_length=80)
    gradYear: Optional[str] = Field(default="2027", max_length=12)
    avatar: Optional[str] = Field(default="🎓", max_length=16)


class RegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., max_length=160)
    password: str = Field(..., min_length=8, max_length=128)
    degreeId: str = Field(default="mbbs", max_length=40)
    degree: str = Field(default="MBBS (Medicine & Surgery)", max_length=140)
    careerPath: str = Field(default="clinical-cardiothoracic", max_length=80)
    gradYear: str = Field(default="2027", max_length=12)
    avatar: str = Field(default="🎓", max_length=16)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return normalize_email(v)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("Name must be at least 2 characters.")
        return cleaned


class LoginRequest(BaseModel):
    email: str = Field(..., max_length=160)
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def check_email(cls, v: str) -> str:
        return normalize_email(v)


class DemoLoginRequest(BaseModel):
    scholarKey: str = Field(..., max_length=160)

    @field_validator("scholarKey")
    @classmethod
    def check_key(cls, v: str) -> str:
        return normalize_email(v)


class RefreshTokenRequest(BaseModel):
    refreshToken: str = Field(..., min_length=16, max_length=512)


class ProfileUpdateRequest(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    degreeId: Optional[str] = Field(default=None, max_length=40)
    degree: Optional[str] = Field(default=None, max_length=140)
    careerPath: Optional[str] = Field(default=None, max_length=80)
    gradYear: Optional[str] = Field(default=None, max_length=12)
    avatar: Optional[str] = Field(default=None, max_length=16)
    bio: Optional[str] = Field(default=None, max_length=280)
    dailyGoalMinutes: Optional[int] = Field(default=None, ge=15, le=720)


class DeleteAccountRequest(BaseModel):
    password: str = Field(..., min_length=1, max_length=128)


class ChangePasswordRequest(BaseModel):
    currentPassword: str = Field(..., min_length=1, max_length=128)
    newPassword: str = Field(..., min_length=8, max_length=128)


class AuthActionRequest(BaseModel):
    """Backwards-compatible /auth action schema (strictly validated & secured)."""
    action: Literal["login", "register", "demo-login", "verify", "refresh", "logout"]
    email: Optional[str] = Field(default=None, max_length=160)
    password: Optional[str] = Field(default=None, max_length=128)
    profile: Optional[ProfileInput] = None
    scholarKey: Optional[str] = Field(default=None, max_length=160)
    token: Optional[str] = Field(default=None, max_length=1024)
    refreshToken: Optional[str] = Field(default=None, max_length=512)


# =============================================================================
# NOTES, PROGRESS, QUIZ & SYNC SCHEMAS
# =============================================================================
class NoteCreateRequest(BaseModel):
    id: Optional[str] = Field(default=None, max_length=120)
    title: str = Field(..., min_length=1, max_length=240)
    subject: str = Field(default="General", max_length=120)
    content: str = Field(..., min_length=1, max_length=50000)
    pinned: bool = False


class NoteUpdateRequest(BaseModel):
    title: Optional[str] = Field(default=None, min_length=1, max_length=240)
    subject: Optional[str] = Field(default=None, max_length=120)
    content: Optional[str] = Field(default=None, min_length=1, max_length=50000)
    pinned: Optional[bool] = None


class ModuleToggleRequest(BaseModel):
    completed: bool


class QuizAttemptRequest(BaseModel):
    subjectId: Optional[str] = Field(default=None, max_length=80)
    questionKey: str = Field(..., min_length=1, max_length=160)
    topic: Optional[str] = Field(default=None, max_length=200)
    question: str = Field(..., min_length=1, max_length=1000)
    selectedIndex: int = Field(..., ge=0, le=3)
    correctIndex: int = Field(..., ge=0, le=3)


class SyncActionRequest(BaseModel):
    action: Literal["pull", "push"]
    email: Optional[str] = Field(default=None, max_length=160)
    payload: Optional[Dict[str, Any]] = None


# =============================================================================
# AI ENDPOINT SCHEMAS
# =============================================================================
class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=4000)
    degree: Optional[str] = Field(default="Higher Education Degree", max_length=140)
    degreeId: Optional[str] = Field(default="btech-cs", max_length=40)
    career: Optional[str] = Field(default="Academic Study", max_length=120)
    discipline: Optional[str] = Field(default=None, max_length=120)
    conversationId: Optional[str] = Field(default=None, max_length=120)


class QuizRequest(BaseModel):
    topic: str = Field(..., min_length=1, max_length=200)
    degree: Optional[str] = Field(default="Higher Education Degree", max_length=140)
    degreeId: Optional[str] = Field(default="btech-cs", max_length=40)
    count: int = Field(default=3, ge=1, le=10)
    difficulty: Literal["Beginner", "Intermediate", "Advanced", "Exam-Hard"] = "Intermediate"


class CodeRequest(BaseModel):
    code: str = Field(..., min_length=1, max_length=15000)
    language: str = Field(default="python", max_length=40)
    context: Optional[str] = Field(default="", max_length=1000)
    action: Literal["explain", "debug", "optimize"] = "explain"


class CodeRunRequest(BaseModel):
    language: Literal[
        "python310",
        "python39-ml",
        "javascript",
        "sql",
        "cpp",
        "c",
        "java",
        "python",
        "py",
        "js",
        "node",
        "c++",
        "gcc",
        "sqlite",
    ]
    code: str = Field(..., min_length=1, max_length=25000)
    stdin: Optional[str] = Field(default="", max_length=4000)


class StudyPlanRequest(BaseModel):
    degree: str = Field(default="BTech / BS (Computer Science & AI)", max_length=140)
    days: int = Field(default=7, ge=1, le=60)
    hoursPerDay: int = Field(default=3, ge=1, le=16)
    focusTopic: Optional[str] = Field(default="", max_length=300)


class ConversationCreateRequest(BaseModel):
    title: Optional[str] = Field(default="New Study Session", max_length=160)
    degreeId: Optional[str] = Field(default="btech-cs", max_length=40)


def serialize_user(row: Any, completed_modules: List[str], study_activity_log: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Never expose password_hash or internal fields."""
    keys = row.keys()
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "degreeId": row["degree_id"],
        "degree": row["degree"],
        "careerPath": row["career_path"],
        "gradYear": row["grad_year"],
        "avatar": row["avatar"],
        "bio": row["bio"] if "bio" in keys else "",
        "dailyGoalMinutes": row["daily_goal_minutes"] if "daily_goal_minutes" in keys else 90,
        "streakDays": row["streak_days"],
        "quizScore": row["quiz_score"],
        "role": row["role"] if "role" in keys else "student",
        "completedModules": completed_modules,
        "studyActivityLog": study_activity_log if isinstance(study_activity_log, dict) else {},
    }


def serialize_note(row: Any) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "subject": row["subject"],
        "content": row["content"],
        "pinned": bool(row["pinned"]),
        "createdAt": row["created_at"],
        "updatedAt": row["updated_at"],
    }
