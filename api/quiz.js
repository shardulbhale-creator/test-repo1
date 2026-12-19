// Hardened Vercel Serverless Function — Dynamic AI Quiz Generator
// Route: /api/quiz

/* global process */
import { applySecurityHeaders, checkRateLimit, sendError } from "./_lib/security.js";

const API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const MODEL = (process.env.GEMINI_MODEL || "gemini-2.5-flash-lite").trim();

function validateQuestions(parsed) {
  const list = Array.isArray(parsed?.questions) ? parsed.questions : [];
  return list
    .filter(
      (q) =>
        q &&
        typeof q.question === "string" &&
        Array.isArray(q.options) &&
        q.options.length === 4 &&
        Number.isInteger(q.correctIndex) &&
        q.correctIndex >= 0 &&
        q.correctIndex <= 3
    )
    .map((q) => ({
      question: q.question.trim(),
      options: q.options.map((o) => String(o).trim()),
      correctIndex: q.correctIndex,
      explanation: String(q.explanation || "Review the corresponding module for full reasoning.").trim(),
    }));
}

function getFallbackQuestions(topic, degreeId, count) {
  const bank = [
    {
      question:
        degreeId === "btech-cs"
          ? `In ${topic}, what is the fundamental trade-off when optimizing data structures?`
          : `Which strategy produces the strongest long-term exam recall for ${topic}?`,
      options:
        degreeId === "btech-cs"
          ? ["Time Complexity vs Space Complexity", "Monitor Refresh vs CPU Clock", "Disk RPM vs RAM", "CSS Grid vs DNS"]
          : ["First-principles reasoning with active recall", "Passive rereading only", "Skipping prerequisites", "Memorizing without context"],
      correctIndex: 0,
      explanation:
        degreeId === "btech-cs"
          ? "Most optimizations trade auxiliary memory to reduce asymptotic runtime."
          : "Active retrieval practice grounded in causal understanding outperforms passive rereading.",
    },
  ];
  return bank.slice(0, Math.max(1, Math.min(count, bank.length)));
}

export default async function handler(req, res) {
  applySecurityHeaders(req, res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(200).json({ status: "online" });
  if (!checkRateLimit(req, res, "ai-quiz", 20, 60_000)) return;

  try {
    const { topic, degree, degreeId, count = 3, difficulty = "Intermediate" } = req.body || {};
    const cleanTopic = String(topic || "General Academic Foundations").trim().slice(0, 200);
    const cleanDegree = String(degree || "Higher Education Degree").slice(0, 140);
    const safeCount = Math.max(1, Math.min(10, Number(count) || 3));

    if (API_KEY) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25_000);
      try {
        const prompt = `Generate exactly ${safeCount} high-yield academic MCQs for ${cleanDegree} (${degreeId || "general"}) on "${cleanTopic}" (Difficulty: ${difficulty}). Return ONLY JSON: {"topic":"${cleanTopic}","questions":[{"question":"...","options":["A","B","C","D"],"correctIndex":0,"explanation":"..."}]}`;
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.7, maxOutputTokens: 1600, responseMimeType: "application/json" },
            }),
          }
        );
        clearTimeout(timer);
        if (resp.ok) {
          const data = await resp.json();
          const raw = data.candidates?.[0]?.content?.parts?.[0]?.text;
          const validated = validateQuestions(JSON.parse(raw));
          if (validated.length > 0) {
            return res.status(200).json({ topic: cleanTopic, questions: validated, model: MODEL, source: "live" });
          }
        }
      } catch {
        clearTimeout(timer);
      }
    }

    return res.status(200).json({
      topic: cleanTopic,
      questions: getFallbackQuestions(cleanTopic, degreeId, safeCount),
      model: "offline-fallback",
      source: "fallback",
    });
  } catch (error) {
    console.error("Quiz API error:", error);
    return sendError(res, 500, "INTERNAL_ERROR", "Failed to generate quiz.");
  }
}
