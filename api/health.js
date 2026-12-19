// Hardened Vercel Serverless Health Endpoint
// Route: /api/health

import { applySecurityHeaders, isJwtSecretConfigured } from "./_lib/security.js";
import { PERSISTENCE_MODE } from "./_lib/store.js";

/* global process */

export default async function handler(req, res) {
  applySecurityHeaders(req, res);
  if (req.method === "OPTIONS") return res.status(200).end();

  return res.status(200).json({
    status: "ok",
    persistence: PERSISTENCE_MODE,
    jwtSecretConfigured: isJwtSecretConfigured(),
    aiConfigured: Boolean((process.env.GEMINI_API_KEY || "").trim()),
    timestamp: new Date().toISOString(),
  });
}
