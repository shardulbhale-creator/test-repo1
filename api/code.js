// Hardened Vercel Serverless Function — Code Explainer & Debugger
// Route: /api/code

/* global process */
import { applySecurityHeaders, checkRateLimit, sendError } from "./_lib/security.js";

const API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const MODEL = (process.env.GEMINI_MODEL || "gemini-2.5-flash-lite").trim();

export default async function handler(req, res) {
  applySecurityHeaders(req, res);
  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(200).json({ status: "online" });
  if (!checkRateLimit(req, res, "ai-code", 25, 60_000)) return;

  try {
    const { code, language = "python", context = "", action = "explain" } = req.body || {};
    if (!code || typeof code !== "string" || !code.trim()) {
      return sendError(res, 400, "BAD_REQUEST", "Please provide code to analyze.");
    }
    if (code.length > 15_000) {
      return sendError(res, 400, "PAYLOAD_TOO_LARGE", "Code snippet exceeds 15,000 characters.");
    }

    const safeLang = String(language).slice(0, 40);
    const safeAction = ["explain", "debug", "optimize"].includes(action) ? action : "explain";

    if (API_KEY) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 25_000);
      try {
        const prompt = `You are a Senior CS Professor. Analyze this ${safeLang} code:\n\`\`\`${safeLang}\n${code.trim()}\n\`\`\`\nContext: ${String(context).slice(0, 1000)}\nTask: ${safeAction}. Provide Markdown sections: Executive Analysis, Big-O Complexity, Bugs & Edge Cases, Refactored Code, Takeaways.`;
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${API_KEY}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            signal: controller.signal,
            body: JSON.stringify({
              contents: [{ parts: [{ text: prompt }] }],
              generationConfig: { temperature: 0.6, maxOutputTokens: 1500 },
            }),
          }
        );
        clearTimeout(timer);
        if (resp.ok) {
          const data = await resp.json();
          const analysis = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (analysis) {
            return res.status(200).json({ analysis, language: safeLang, action: safeAction, model: MODEL, source: "live" });
          }
        }
      } catch {
        clearTimeout(timer);
      }
    }

    return res.status(200).json({
      analysis: `### Code Review (${safeLang.toUpperCase()} · ${safeAction})\n\n- Check nested loops for $O(n^2)$ bottlenecks.\n- Validate empty inputs, nulls, and boundary cases.`,
      language: safeLang,
      action: safeAction,
      model: "offline-fallback",
      source: "fallback",
    });
  } catch (error) {
    console.error("Code API error:", error);
    return sendError(res, 500, "INTERNAL_ERROR", "Code analysis failed.");
  }
}
