// Hardened Vercel Serverless Function — Student Authentication Service
// Route: /api/auth

import crypto from "node:crypto";
import {
  applySecurityHeaders,
  checkRateLimit,
  extractBearerToken,
  hashPassword,
  normalizeEmail,
  sanitizeUser,
  sendError,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from "./_lib/security.js";
import {
  deleteUserByEmail,
  getUserByEmail,
  isDemoUsersAllowed,
  PERSISTENCE_MODE,
  saveUser,
} from "./_lib/store.js";

export default async function handler(req, res) {
  applySecurityHeaders(req, res);

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method === "GET") {
    return res.status(200).json({
      status: "online",
      service: "Campus AI Authentication Service",
      persistence: PERSISTENCE_MODE,
      timestamp: new Date().toISOString(),
    });
  }
  if (req.method !== "POST") {
    return sendError(res, 405, "METHOD_NOT_ALLOWED", "Only POST is supported.");
  }
  if (!checkRateLimit(req, res, "auth", 20, 60_000)) return;

  try {
    const { action, email, password, profile, scholarKey, token } = req.body || {};
    const now = new Date().toISOString();

    // 1. DEMO SCHOLAR QUICK LOGIN
    if (action === "demo-login") {
      if (!isDemoUsersAllowed()) {
        return sendError(res, 403, "DEMO_DISABLED", "Demo accounts are disabled on this server.");
      }
      const targetEmail = normalizeEmail(scholarKey || email);
      if (!targetEmail) {
        return sendError(res, 400, "INVALID_EMAIL", "Valid demo scholar email is required.");
      }
      const scholar = await getUserByEmail(targetEmail);
      if (!scholar) {
        return sendError(res, 404, "NOT_FOUND", "Requested demo scholar not found.");
      }
      const accessToken = signAccessToken(scholar.id, scholar.email, scholar.role || "student");
      return res.status(200).json({
        success: true,
        message: `Welcome back, ${scholar.name}!`,
        token: accessToken,
        accessToken,
        tokenType: "bearer",
        user: sanitizeUser(scholar),
        notes: Array.isArray(scholar.notes) ? scholar.notes : [],
        persistence: PERSISTENCE_MODE,
        syncedAt: now,
      });
    }

    // 2. STANDARD LOGIN (strict password verification + per-account throttle — NO auto-create!)
    if (action === "login") {
      const normalizedEmail = normalizeEmail(email);
      if (!normalizedEmail || !password || typeof password !== "string") {
        return sendError(res, 400, "BAD_REQUEST", "Valid email and password are required.");
      }
      if (!checkRateLimit(req, res, "login-account", 10, 60_000, normalizedEmail)) return;
      const user = await getUserByEmail(normalizedEmail);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendError(res, 401, "INVALID_CREDENTIALS", "Invalid email or password.");
      }
      const accessToken = signAccessToken(user.id, user.email, user.role || "student");
      return res.status(200).json({
        success: true,
        message: `Welcome back, ${user.name}!`,
        token: accessToken,
        accessToken,
        tokenType: "bearer",
        user: sanitizeUser(user),
        notes: Array.isArray(user.notes) ? user.notes : [],
        persistence: PERSISTENCE_MODE,
        syncedAt: now,
      });
    }

    // 3. REGISTER NEW STUDENT (scrypt hashed password, duplicate check 409)
    if (action === "register") {
      const normalizedEmail = normalizeEmail(email);
      const name = String(profile?.name || "").trim();
      if (!normalizedEmail || !name || name.length < 2) {
        return sendError(res, 400, "BAD_REQUEST", "Full name (min 2 chars) and valid email are required.");
      }
      if (!password || typeof password !== "string" || password.length < 8) {
        return sendError(res, 400, "WEAK_PASSWORD", "Password must be at least 8 characters long.");
      }
      const existing = await getUserByEmail(normalizedEmail);
      if (existing) {
        return sendError(res, 409, "CONFLICT", "An account with this email already exists.");
      }

      const newUser = {
        id: `user-${crypto.randomBytes(6).toString("hex")}`,
        name: name.slice(0, 120),
        email: normalizedEmail,
        passwordHash: hashPassword(password),
        degreeId: String(profile?.degreeId || "mbbs").slice(0, 40),
        degree: String(profile?.degree || "MBBS (Medicine & Surgery)").slice(0, 140),
        careerPath: String(profile?.careerPath || "clinical-cardiothoracic").slice(0, 80),
        gradYear: String(profile?.gradYear || "2027").slice(0, 12),
        avatar: String(profile?.avatar || "🎓").slice(0, 16),
        streakDays: 1,
        quizScore: 150,
        role: "student",
        completedModules: [],
        notes: [
          {
            id: `note-${crypto.randomBytes(6).toString("hex")}`,
            title: `Welcome to Campus AI — ${profile?.degree || "Academic Program"}`,
            subject: "Orientation",
            content: `Welcome **${name}**!\n\nYour Campus AI account is secured with scrypt hashing and signed JWT sessions.`,
            pinned: true,
            createdAt: now,
            updatedAt: now,
          },
        ],
        deletedNoteIds: [],
        createdAt: now,
        syncedAt: now,
      };

      await saveUser(newUser);
      const accessToken = signAccessToken(newUser.id, newUser.email, newUser.role);
      return res.status(201).json({
        success: true,
        message: `Account created successfully for ${newUser.name}.`,
        token: accessToken,
        accessToken,
        tokenType: "bearer",
        user: sanitizeUser(newUser),
        notes: newUser.notes,
        persistence: PERSISTENCE_MODE,
        syncedAt: now,
      });
    }

    // 4. VERIFY ACTIVE SESSION TOKEN
    if (action === "verify") {
      const candidate = extractBearerToken(req) || token;
      const claims = verifyAccessToken(candidate);
      if (!claims) {
        return sendError(res, 401, "UNAUTHORIZED", "Session token expired or invalid.");
      }
      return res.status(200).json({
        valid: true,
        id: claims.sub,
        email: claims.email,
        role: claims.role || "student",
      });
    }

    if (action === "logout") {
      return res.status(200).json({ success: true, message: "Signed out." });
    }

    // 5. UPDATE AUTHENTICATED PROFILE
    if (action === "update-profile") {
      const claims = verifyAccessToken(extractBearerToken(req) || token);
      if (!claims) {
        return sendError(res, 401, "UNAUTHORIZED", "Valid session token is required.");
      }
      const user = await getUserByEmail(claims.email);
      if (!user) return sendError(res, 404, "NOT_FOUND", "Account not found.");

      const updated = {
        ...user,
        name: profile?.name ? String(profile.name).trim().slice(0, 120) : user.name,
        bio: profile?.bio !== undefined ? String(profile.bio).trim().slice(0, 280) : user.bio || "",
        avatar: profile?.avatar ? String(profile.avatar).slice(0, 16) : user.avatar,
        gradYear: profile?.gradYear ? String(profile.gradYear).slice(0, 12) : user.gradYear,
        degreeId: profile?.degreeId ? String(profile.degreeId).slice(0, 40) : user.degreeId,
        degree: profile?.degree ? String(profile.degree).slice(0, 140) : user.degree,
        careerPath: profile?.careerPath ? String(profile.careerPath).slice(0, 80) : user.careerPath,
        dailyGoalMinutes:
          Number.isFinite(Number(profile?.dailyGoalMinutes)) &&
          Number(profile.dailyGoalMinutes) >= 15 &&
          Number(profile.dailyGoalMinutes) <= 720
            ? Number(profile.dailyGoalMinutes)
            : user.dailyGoalMinutes || 90,
      };
      await saveUser(updated);
      return res.status(200).json({
        success: true,
        user: sanitizeUser(updated),
        syncedAt: now,
      });
    }

    // 6. CHANGE PASSWORD (AUTHENTICATED)
    if (action === "change-password") {
      const claims = verifyAccessToken(extractBearerToken(req) || token);
      if (!claims) {
        return sendError(res, 401, "UNAUTHORIZED", "Valid session token is required.");
      }
      const { currentPassword, newPassword } = req.body || {};
      if (!currentPassword || !newPassword || String(newPassword).length < 8) {
        return sendError(res, 400, "BAD_REQUEST", "Current password and new password (min 8 chars) are required.");
      }
      const user = await getUserByEmail(claims.email);
      if (!user || !verifyPassword(String(currentPassword), user.passwordHash)) {
        return sendError(res, 401, "INVALID_CREDENTIALS", "Current password is incorrect.");
      }
      await saveUser({ ...user, passwordHash: hashPassword(String(newPassword)) });
      return res.status(200).json({ success: true, message: "Password updated successfully." });
    }

    // 7. DELETE ACCOUNT (REQUIRES PASSWORD CONFIRMATION)
    if (action === "delete-account") {
      const claims = verifyAccessToken(extractBearerToken(req) || token);
      if (!claims) {
        return sendError(res, 401, "UNAUTHORIZED", "Valid session token is required.");
      }
      const user = await getUserByEmail(claims.email);
      if (!user || !verifyPassword(String(password || ""), user.passwordHash)) {
        return sendError(res, 401, "INVALID_CREDENTIALS", "Password confirmation failed.");
      }
      await deleteUserByEmail(claims.email);
      return res.status(200).json({ success: true, message: "Account permanently deleted." });
    }

    return sendError(res, 400, "BAD_REQUEST", "Invalid auth action specified.");
  } catch (err) {
    console.error("Auth API Error:", err);
    return sendError(res, 500, "INTERNAL_ERROR", "Internal authentication server error.");
  }
}
