// Shared security, CORS, JWT (HS256), scrypt password hashing, and rate-limit helpers
// for Vercel Serverless Functions (zero external dependencies, uses node:crypto).

/* global process, Buffer */
import crypto from "node:crypto";

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;
const ACCESS_TOKEN_TTL_SECONDS = Number(process.env.ACCESS_TOKEN_TTL_SECONDS || 6 * 3600);
const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

// Process-scoped fallback secret only when JWT_SECRET env var is unset in dev.
// On Vercel production, ALWAYS set JWT_SECRET (>= 32 chars) in Project Environment Variables.
const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(48).toString("base64url");
function getJwtSecret() {
  const configured = (process.env.JWT_SECRET || "").trim();
  if (configured.length >= 32) return configured;
  return RUNTIME_FALLBACK_SECRET;
}

export function isJwtSecretConfigured() {
  return (process.env.JWT_SECRET || "").trim().length >= 32;
}

export function normalizeEmail(raw) {
  const email = String(raw || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return null;
  return email;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

export function verifyPassword(password, storedHash) {
  if (!password || typeof storedHash !== "string" || !storedHash.startsWith("scrypt$")) {
    return false;
  }
  const parts = storedHash.split("$");
  if (parts.length !== 6) return false;
  try {
    const [, nS, rS, pS, saltB64, hashB64] = parts;
    const salt = Buffer.from(saltB64, "base64url");
    const expected = Buffer.from(hashB64, "base64url");
    const derived = crypto.scryptSync(password, salt, expected.length, {
      N: Number(nS),
      r: Number(rS),
      p: Number(pS),
    });
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function b64urlJson(obj) {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
}

export function signAccessToken(userId, email, role = "student") {
  const now = Math.floor(Date.now() / 1000);
  const header = b64urlJson({ alg: "HS256", typ: "JWT" });
  const payload = b64urlJson({
    sub: userId,
    email,
    role,
    type: "access",
    iat: now,
    exp: now + ACCESS_TOKEN_TTL_SECONDS,
    jti: crypto.randomBytes(12).toString("hex"),
  });
  const sig = crypto
    .createHmac("sha256", getJwtSecret())
    .update(`${header}.${payload}`)
    .digest("base64url");
  return `${header}.${payload}.${sig}`;
}

export function verifyAccessToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  try {
    const expectedSig = crypto
      .createHmac("sha256", getJwtSecret())
      .update(`${headerB64}.${payloadB64}`)
      .digest();
    const actualSig = Buffer.from(sigB64, "base64url");
    if (expectedSig.length !== actualSig.length || !crypto.timingSafeEqual(expectedSig, actualSig)) {
      return null;
    }
    const header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
    if (header.alg !== "HS256" || payload.type !== "access") return null;
    if (!payload.sub || !payload.email) return null;
    if (Number(payload.exp || 0) <= Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

export function extractBearerToken(req) {
  const header = req.headers?.authorization || "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function requireAuth(req, res) {
  const token = extractBearerToken(req);
  const claims = verifyAccessToken(token);
  if (!claims) {
    sendError(res, 401, "UNAUTHORIZED", "Valid Bearer authentication token is required.");
    return null;
  }
  return claims;
}

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "https://test-repo1-xie7.vercel.app",
];

function getAllowedOrigins() {
  const raw = (process.env.CORS_ORIGINS || "").trim();
  if (!raw) return DEFAULT_ALLOWED_ORIGINS;
  return raw.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean);
}

export function applySecurityHeaders(req, res) {
  const origin = (req.headers?.origin || "").replace(/\/+$/, "");
  const allowed = getAllowedOrigins();
  if (origin && (allowed.includes(origin) || origin.endsWith(".vercel.app"))) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
  }
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, X-Request-ID");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Request-ID", req.headers?.["x-request-id"] || crypto.randomBytes(8).toString("hex"));
}

export function sendError(res, statusCode, code, message) {
  return res.status(statusCode).json({
    error: { code, message },
  });
}

// In-process sliding-window rate limiter (best-effort per serverless container)
const buckets = new Map();
export function checkRateLimit(req, res, scope, maxRequests = 30, windowMs = 60_000, subject = "") {
  const ip =
    (req.headers?.["x-forwarded-for"] || "").split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "unknown";
  const key = `${scope}:${subject || ip}`;
  const now = Date.now();
  const cutoff = now - windowMs;
  const arr = (buckets.get(key) || []).filter((ts) => ts > cutoff);
  if (arr.length >= maxRequests) {
    const retryAfter = Math.max(1, Math.ceil((windowMs - (now - arr[0])) / 1000));
    res.setHeader("Retry-After", String(retryAfter));
    sendError(res, 429, "RATE_LIMITED", `Rate limit exceeded. Retry in ${retryAfter}s.`);
    return false;
  }
  arr.push(now);
  buckets.set(key, arr);
  return true;
}

export function sanitizeUser(record) {
  if (!record) return null;
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    degreeId: record.degreeId,
    degree: record.degree,
    careerPath: record.careerPath,
    gradYear: record.gradYear,
    avatar: record.avatar,
    bio: record.bio || "",
    dailyGoalMinutes: Number.isFinite(record.dailyGoalMinutes) ? record.dailyGoalMinutes : 90,
    streakDays: record.streakDays ?? 0,
    quizScore: record.quizScore ?? 0,
    role: record.role || "student",
    completedModules: Array.isArray(record.completedModules) ? record.completedModules : [],
    studyActivityLog:
      record.studyActivityLog && typeof record.studyActivityLog === "object"
        ? record.studyActivityLog
        : {},
  };
}
