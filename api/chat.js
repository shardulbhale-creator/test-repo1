// Hardened Vercel Serverless Function — Campus AI Chat Assistant
// Route: /api/chat

/* global process */
import { applySecurityHeaders, checkRateLimit, sendError } from "./_lib/security.js";

const API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const PRIMARY_MODEL = (process.env.GEMINI_MODEL || "gemini-2.5-flash-lite").trim();
const FALLBACK_MODEL = (process.env.GEMINI_FALLBACK_MODEL || "gemini-2.5-flash").trim();

async function callGemini(prompt, maxOutputTokens = 1024) {
  const models = [PRIMARY_MODEL];
  if (FALLBACK_MODEL && FALLBACK_MODEL !== PRIMARY_MODEL) models.push(FALLBACK_MODEL);

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 25_000);
    try {
      const resp = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${API_KEY}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.7, maxOutputTokens },
          }),
        }
      );
      clearTimeout(timer);
      if (!resp.ok) continue;
      const data = await resp.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) return { text, model };
    } catch {
      clearTimeout(timer);
    }
  }
  return null;
}

export default async function handler(req, res) {
  applySecurityHeaders(req, res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(200).json({ status: "online", aiConfigured: Boolean(API_KEY) });
  }
  if (!checkRateLimit(req, res, "ai-chat", 30, 60_000)) return;

  try {
    const { question, degree, degreeId, career, discipline } = req.body || {};
    if (!question || typeof question !== "string" || !question.trim()) {
      return sendError(res, 400, "BAD_REQUEST", "Please provide a valid question.");
    }
    if (question.length > 4000) {
      return sendError(res, 400, "PAYLOAD_TOO_LARGE", "Question exceeds maximum length of 4000 characters.");
    }

    const activeDegree = String(degree || "Higher Education Degree").slice(0, 140);
    const activeCareer = String(career || "Academic Study").slice(0, 120);
    const activeDiscipline = String(discipline || "").slice(0, 120);

    let roleInstructions = "You are Campus AI, an expert university academic professor and private study tutor.";
    if (degreeId === "btech-cs" || activeDegree.toLowerCase().includes("btech")) {
      roleInstructions += " Specialize in algorithms, DSA, system architecture, and AI/ML with clean code and Big-O analysis.";
    } else if (degreeId === "mbbs" || activeDegree.toLowerCase().includes("mbbs")) {
      roleInstructions += " Specialize in clinical pathology, anatomical landmarks, pharmacology, and diagnostic algorithms.";
    } else if (degreeId === "llb" || activeDegree.toLowerCase().includes("law")) {
      roleInstructions += " Specialize in legal doctrines, statutory interpretation, landmark cases, and the IRAC method.";
    } else if (degreeId === "mba" || activeDegree.toLowerCase().includes("mba")) {
      roleInstructions += " Specialize in financial valuation (DCF, WACC), corporate strategy, and executive frameworks.";
    } else if (degreeId === "psychology" || activeDegree.toLowerCase().includes("psychology")) {
      roleInstructions += " Specialize in cognitive neuroscience, DSM-5 criteria, and evidence-based therapies.";
    }

    const prompt = `${roleInstructions}\n\nStudent Program: ${activeDegree} (${activeCareer} - ${activeDiscipline})\nStudent Question: "${question.trim()}"\n\nProvide a structured, high-yield academic response with Markdown headings and bullet points.`;

    if (API_KEY) {
      const result = await callGemini(prompt, 1024);
      if (result) {
        return res.status(200).json({
          answer: result.text,
          model: result.model,
          source: "live",
          program: activeDegree,
        });
      }
    }

    return res.status(200).json({
      answer: `### Campus AI Study Brief (${activeCareer})\n\n**Question:** "${question.trim()}"\n\n1. **First Principles:** Deconstruct foundational definitions, mechanisms, and constraints.\n2. **Practical Application:** Link theory to exam cases, code, or clinical scenarios.\n3. **Next Step:** Practice with a quiz or save key takeaways to My Notes.`,
      model: "offline-fallback",
      source: "fallback",
      program: activeDegree,
    });
  } catch (error) {
    console.error("Chat API error:", error);
    return sendError(res, 500, "INTERNAL_ERROR", "AI assistant request failed.");
  }
}
