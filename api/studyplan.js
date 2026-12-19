// Hardened Vercel Serverless Function — Study Plan Generator
// Route: /api/studyplan

/* global process */
import { applySecurityHeaders, checkRateLimit, sendError } from "./_lib/security.js";

const API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const MODEL = (process.env.GEMINI_MODEL || "gemini-2.5-flash-lite").trim();

export default async function handler(req, res) {
  applySecurityHeaders(req, res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(200).json({ status: "online" });
  if (!checkRateLimit(req, res, "ai-plan", 20, 60_000)) return;

  try {
    const {
      degree = "BTech / BS (Computer Science & AI)",
      days = 7,
      hoursPerDay = 3,
      focusTopic = "",
    } = req.body || {};

    const safeDegree = String(degree).slice(0, 140);
    const safeDays = Math.max(1, Math.min(60, Number(days) || 7));
    const safeHours = Math.max(1, Math.min(16, Number(hoursPerDay) || 3));
    const safeFocus = String(focusTopic || "").slice(0, 300);

    if (API_KEY) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25_000);
      try {
        const prompt = `Create a structured ${safeDays}-Day Exam Study Timetable for ${safeDegree}. Target: ${safeHours} hrs/day. Focus: ${safeFocus || "Core Curriculum"}. Include Sprint Strategy, Daily Breakdown, Active Recall Checkpoints, and Exam Checklist.`;
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.7, maxOutputTokens: 1600 },
            }),
          }
        );
        clearTimeout(timer);
        if (resp.ok) {
          const data = await resp.json();
          const plan = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (plan) {
            return res.status(200).json({ plan, degree: safeDegree, days: safeDays, model: MODEL, source: "live" });
          }
        }
      } catch {
        clearTimeout(timer);
      }
    }

    return res.status(200).json({
      plan: `### ${safeDays}-Day Study Plan — ${safeDegree}\n\n**Target:** ${safeHours} hrs/day | **Focus:** ${safeFocus || "Core Curriculum"}\n\n- **Days 1-2:** Foundational concepts & summary notes.\n- **Days 3-${Math.max(3, safeDays - 1)}:** Practice sets, labs & targeted quiz drills.\n- **Day ${safeDays}:** Timed mock exam & revision.`,
      degree: safeDegree,
      days: safeDays,
      model: "offline-fallback",
      source: "fallback",
    });
  } catch (error) {
    console.error("StudyPlan API error:", error);
    return sendError(res, 500, "INTERNAL_ERROR", "Study plan generation failed.");
  }
}
