import json
import logging
import time
from typing import Any, Dict, List, Optional

from google import genai
from google.genai import types

from config import settings

logger = logging.getLogger("campus_ai.ai")

_client: Optional[genai.Client] = None


def _get_client() -> Optional[genai.Client]:
    global _client
    if not settings.GEMINI_API_KEY:
        return None
    if _client is None:
        _client = genai.Client(
            api_key=settings.GEMINI_API_KEY,
            http_options=types.HttpOptions(timeout=settings.GEMINI_TIMEOUT_MS),
        )
    return _client


def _generate_with_retry(
    prompt: str,
    max_output_tokens: int = 1024,
    response_mime_type: Optional[str] = None,
) -> tuple[str, str]:
    """Call Gemini with retry + fallback model. Raises RuntimeError if unavailable."""
    client = _get_client()
    if client is None:
        raise RuntimeError("GEMINI_API_KEY is not configured on the server.")

    models = [settings.GEMINI_MODEL]
    if settings.GEMINI_FALLBACK_MODEL and settings.GEMINI_FALLBACK_MODEL != settings.GEMINI_MODEL:
        models.append(settings.GEMINI_FALLBACK_MODEL)

    config: Dict[str, Any] = {"max_output_tokens": max_output_tokens}
    if response_mime_type:
        config["response_mime_type"] = response_mime_type

    last_error: Optional[Exception] = None
    for model_name in models:
        for attempt in range(2):
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=config,
                )
                text = (response.text or "").strip()
                if text:
                    return text, model_name
            except Exception as exc:
                last_error = exc
                logger.warning("Gemini call failed (model=%s, attempt=%d): %s", model_name, attempt + 1, exc)
                if attempt == 0:
                    time.sleep(0.4)

    raise RuntimeError(f"AI service unavailable: {last_error or 'empty response'}")


def _build_persona(degree: str, degree_id: str) -> str:
    base = "You are Campus AI, an expert university professor and private academic study tutor."
    deg_l = (degree or "").lower()
    if degree_id == "btech-cs" or "btech" in deg_l or "computer" in deg_l:
        return base + " Specialize in Computer Science, DSA, system architecture, and AI/ML with clean code and Big-O analysis."
    if degree_id == "mbbs" or "mbbs" in deg_l or "medicine" in deg_l:
        return base + " Specialize in Clinical Medicine & Surgery with pathophysiology, anatomical landmarks, and diagnostic algorithms."
    if degree_id == "llb" or "law" in deg_l:
        return base + " Specialize in Law & Jurisprudence using statutory provisions, landmark cases, and the IRAC method."
    if degree_id == "mba" or "mba" in deg_l or "business" in deg_l:
        return base + " Specialize in Finance, DCF/WACC valuation, corporate strategy, and executive frameworks."
    if degree_id == "psychology" or "psych" in deg_l:
        return base + " Specialize in cognitive neuroscience, DSM-5 diagnostic criteria, and evidence-based therapies."
    return base


def _fallback_chat(question: str, career: str, discipline: str) -> str:
    return (
        f"### Campus AI Study Brief ({career})\n\n"
        f"**Question:** {question}\n"
        f"**Domain:** {discipline or 'General Curriculum'}\n\n"
        "1. **First Principles:** Break the concept into core definitions, mechanisms, and constraints.\n"
        "2. **Exam & Practical Focus:** Connect theory with clinical, coding, legal, or financial scenarios.\n"
        "3. **Next Step:** Practice with a quiz or save key takeaways to My Notes.\n\n"
        "_Note: Running in offline fallback mode because the live AI key is not configured or temporarily unreachable._"
    )


def generate_chat_answer(
    question: str,
    degree: str,
    degree_id: str,
    career: str,
    discipline: Optional[str] = None,
) -> Dict[str, Any]:
    persona = _build_persona(degree, degree_id)
    prompt = (
        f"{persona}\n\n"
        f"Student Program: {degree} ({career} - {discipline or degree_id})\n"
        f"Question: {question}\n\n"
        "Provide a structured, high-yield academic response with markdown headings and clear bullet points."
    )
    try:
        answer, model = _generate_with_retry(prompt, max_output_tokens=1024)
        return {"answer": answer, "model": model, "source": "live", "degree": degree}
    except RuntimeError as exc:
        logger.info("Using chat fallback: %s", exc)
        return {
            "answer": _fallback_chat(question, career, discipline or degree),
            "model": "offline-fallback",
            "source": "fallback",
            "degree": degree,
        }


def _fallback_quiz(topic: str, degree_id: str, count: int) -> List[Dict[str, Any]]:
    bank = [
        {
            "question": f"In {topic}, what is the highest-yield strategy for mastering complex mechanisms?",
            "options": [
                "First-principles causal reasoning with active recall",
                "Passive highlighting without self-testing",
                "Memorizing isolated terms without context",
                "Skipping prerequisite foundations",
            ],
            "correctIndex": 0,
            "explanation": "Active retrieval practice grounded in causal understanding consistently outperforms passive review.",
        },
        {
            "question": (
                f"When optimizing an algorithm related to {topic}, what is the classic trade-off?"
                if degree_id == "btech-cs"
                else f"When evaluating a real-world case in {topic}, what comes first?"
            ),
            "options": [
                "Time complexity vs. space complexity"
                if degree_id == "btech-cs"
                else "Rule out critical edge cases and establish baseline criteria",
                "Ignoring boundary conditions",
                "Relying on unverified assumptions",
                "Optimizing before measuring or diagnosing",
            ],
            "correctIndex": 0,
            "explanation": (
                "Algorithmic engineering balances runtime against auxiliary memory."
                if degree_id == "btech-cs"
                else "Structured assessment establishes baseline evidence and rules out high-risk pitfalls first."
            ),
        },
    ]
    return bank[: max(1, min(count, len(bank)))]


def _validate_quiz_payload(parsed: Any) -> List[Dict[str, Any]]:
    raw_questions = parsed.get("questions") if isinstance(parsed, dict) else None
    if not isinstance(raw_questions, list):
        return []
    validated = []
    for item in raw_questions:
        if not isinstance(item, dict):
            continue
        q = str(item.get("question", "")).strip()
        opts = item.get("options")
        idx = item.get("correctIndex")
        exp = str(item.get("explanation", "")).strip()
        if (
            q
            and isinstance(opts, list)
            and len(opts) == 4
            and all(isinstance(o, str) and o.strip() for o in opts)
            and isinstance(idx, int)
            and 0 <= idx <= 3
        ):
            validated.append(
                {
                    "question": q,
                    "options": [o.strip() for o in opts],
                    "correctIndex": idx,
                    "explanation": exp or "Review the corresponding module for full reasoning.",
                }
            )
    return validated


def generate_quiz_questions(
    topic: str,
    degree: str,
    degree_id: str,
    count: int,
    difficulty: str,
) -> Dict[str, Any]:
    prompt = (
        f"You are Campus AI, a university professor writing exam MCQs.\n"
        f"Generate exactly {count} high-yield multiple-choice questions for:\n"
        f"Program: {degree} (ID: {degree_id})\n"
        f'Topic: "{topic}"\n'
        f"Difficulty: {difficulty}\n\n"
        "Return ONLY valid JSON with this schema:\n"
        '{"topic":"...","questions":[{"question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"..."}]}'
    )
    try:
        raw_text, model = _generate_with_retry(
            prompt, max_output_tokens=1600, response_mime_type="application/json"
        )
        parsed = json.loads(raw_text)
        questions = _validate_quiz_payload(parsed)
        if not questions:
            raise RuntimeError("AI returned invalid quiz structure")
        return {"topic": topic, "questions": questions, "model": model, "source": "live"}
    except Exception as exc:
        logger.info("Using quiz fallback: %s", exc)
        return {
            "topic": topic,
            "questions": _fallback_quiz(topic, degree_id, count),
            "model": "offline-fallback",
            "source": "fallback",
        }


def analyze_code_snippet(code: str, language: str, context: str, action: str) -> Dict[str, Any]:
    prompt = (
        "You are Campus AI, a Senior CS Professor and Principal Engineer.\n"
        f"Analyze this {language} code snippet:\n\n```{language}\n{code.strip()}\n```\n"
        f"{f'Context: {context}' if context else ''}\n"
        f"Task: {action} (explain, debug, or optimize).\n"
        "Structure with Markdown sections:\n"
        "1. Executive Logic Analysis\n"
        "2. Big-O Time & Space Complexity\n"
        "3. Bugs, Pitfalls & Edge Cases\n"
        "4. Clean Production-Ready Refactored Code\n"
        "5. Engineering Takeaways"
    )
    try:
        analysis, model = _generate_with_retry(prompt, max_output_tokens=1500)
        return {"analysis": analysis, "language": language, "action": action, "model": model, "source": "live"}
    except RuntimeError as exc:
        logger.info("Using code fallback: %s", exc)
        return {
            "analysis": (
                f"### Code Review ({language.upper()} · {action})\n\n"
                "- **Complexity Check:** Inspect nested loops (`O(n^2)`) and replace repeated lookups with hash sets/maps (`O(n)`).\n"
                "- **Edge Cases:** Validate empty inputs, nulls, duplicates, and integer boundaries.\n\n"
                "_Live AI key not configured or unreachable — showing offline guidance._"
            ),
            "language": language,
            "action": action,
            "model": "offline-fallback",
            "source": "fallback",
        }


def generate_study_plan_doc(degree: str, days: int, hours_per_day: int, focus_topic: str) -> Dict[str, Any]:
    prompt = (
        "You are Campus AI, an expert academic advisor.\n"
        f"Create a structured {days}-Day Study Timetable for {degree}.\n"
        f"Target: {hours_per_day} hours/day. Focus: {focus_topic or 'Comprehensive syllabus mastery'}.\n"
        "Include: 1. Sprint Strategy, 2. Daily Breakdown (Morning/Afternoon/Evening), "
        "3. Active Recall Checkpoints, 4. Exam Day Checklist."
    )
    try:
        plan, model = _generate_with_retry(prompt, max_output_tokens=1600)
        return {"plan": plan, "degree": degree, "days": days, "model": model, "source": "live"}
    except RuntimeError as exc:
        logger.info("Using study plan fallback: %s", exc)
        return {
            "plan": (
                f"### {days}-Day Study Plan — {degree}\n\n"
                f"**Target:** {hours_per_day} hrs/day | **Focus:** {focus_topic or 'Core Curriculum'}\n\n"
                "- **Days 1-2:** Core foundations, concept mapping & summary notes.\n"
                f"- **Days 3-{max(3, days - 1)}:** Deliberate practice, lab exercises & targeted quiz drills.\n"
                f"- **Day {days}:** Timed mock exam, error log review & rapid revision.\n\n"
                "_Live AI key not configured or unreachable — showing structured template._"
            ),
            "degree": degree,
            "days": days,
            "model": "offline-fallback",
            "source": "fallback",
        }
