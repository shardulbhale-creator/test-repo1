// Hardened Vercel Serverless Function — Authenticated Cloud Data Sync
// Route: /api/sync

import {
  applySecurityHeaders,
  checkRateLimit,
  requireAuth,
  sanitizeUser,
  sendError,
} from "./_lib/security.js";
import { getUserByEmail, PERSISTENCE_MODE, saveUser } from "./_lib/store.js";

export default async function handler(req, res) {
  applySecurityHeaders(req, res);

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method === "GET") {
    return res.status(200).json({
      status: "online",
      service: "Campus AI Cloud Sync Engine",
      persistence: PERSISTENCE_MODE,
      timestamp: new Date().toISOString(),
    });
  }
  if (req.method !== "POST") {
    return sendError(res, 405, "METHOD_NOT_ALLOWED", "Only POST is supported.");
  }

  // Strictly enforce verified JWT Bearer authentication
  const claims = requireAuth(req, res);
  if (!claims) return;

  if (!checkRateLimit(req, res, "sync", 120, 60_000, claims.email)) return;

  try {
    const { action, email, payload } = req.body || {};
    const authEmail = claims.email.toLowerCase();

    if (email && String(email).trim().toLowerCase() !== authEmail) {
      return sendError(res, 403, "FORBIDDEN", "Cannot access or modify another student's data.");
    }

    const user = await getUserByEmail(authEmail);
    if (!user) {
      return sendError(res, 404, "NOT_FOUND", "Account not found.");
    }

    const now = new Date().toISOString();

    if (action === "pull") {
      return res.status(200).json({
        status: "synced",
        persistence: PERSISTENCE_MODE,
        data: {
          student: sanitizeUser(user),
          notes: Array.isArray(user.notes) ? user.notes : [],
        },
        syncedAt: user.syncedAt || now,
      });
    }

    if (action === "push") {
      if (!payload || typeof payload !== "object") {
        return sendError(res, 400, "BAD_REQUEST", "Sync payload is required.");
      }

      const incomingStudent = payload.student || {};
      const incomingNotes = Array.isArray(payload.notes) ? payload.notes : null;
      const deletedNoteIds = Array.isArray(payload.deletedNoteIds) ? payload.deletedNoteIds : [];

      const deletedSet = new Set([
        ...(Array.isArray(user.deletedNoteIds) ? user.deletedNoteIds : []),
        ...deletedNoteIds.map((id) => String(id).trim()).filter(Boolean),
      ]);

      let mergedNotes = Array.isArray(user.notes) ? [...user.notes] : [];
      if (incomingNotes) {
        const byId = new Map(mergedNotes.map((n) => [String(n.id), n]));
        for (const n of incomingNotes.slice(0, 500)) {
          if (!n || !n.id) continue;
          const id = String(n.id).slice(0, 120);
          deletedSet.delete(id);
          byId.set(id, {
            id,
            title: String(n.title || "Untitled Note").slice(0, 240),
            subject: String(n.subject || "General").slice(0, 120),
            content: String(n.content || "").slice(0, 50000),
            pinned: Boolean(n.pinned),
            createdAt: n.createdAt || now,
            updatedAt: n.updatedAt || now,
          });
        }
        mergedNotes = Array.from(byId.values()).filter((n) => !deletedSet.has(String(n.id)));
      } else if (deletedNoteIds.length > 0) {
        mergedNotes = mergedNotes.filter((n) => !deletedSet.has(String(n.id)));
      }

      const updatedUser = {
        ...user,
        name: incomingStudent.name ? String(incomingStudent.name).trim().slice(0, 120) : user.name,
        bio: incomingStudent.bio !== undefined ? String(incomingStudent.bio).trim().slice(0, 280) : user.bio || "",
        dailyGoalMinutes:
          Number.isFinite(Number(incomingStudent.dailyGoalMinutes))
            ? Number(incomingStudent.dailyGoalMinutes)
            : user.dailyGoalMinutes || 90,
        degreeId: incomingStudent.degreeId ?? user.degreeId,
        degree: incomingStudent.degree ?? user.degree,
        careerPath: incomingStudent.careerPath ?? user.careerPath,
        gradYear: incomingStudent.gradYear ?? user.gradYear,
        avatar: incomingStudent.avatar ?? user.avatar,
        streakDays: Number.isFinite(incomingStudent.streakDays) ? incomingStudent.streakDays : user.streakDays,
        quizScore: Number.isFinite(incomingStudent.quizScore) ? incomingStudent.quizScore : user.quizScore,
        completedModules: Array.isArray(incomingStudent.completedModules)
          ? [...new Set(incomingStudent.completedModules.map((m) => String(m).trim()).filter(Boolean))]
          : user.completedModules,
        studyActivityLog:
          incomingStudent.studyActivityLog && typeof incomingStudent.studyActivityLog === "object"
            ? { ...(user.studyActivityLog || {}), ...incomingStudent.studyActivityLog }
            : user.studyActivityLog || {},
        notes: mergedNotes,
        deletedNoteIds: Array.from(deletedSet).slice(-500),
        syncedAt: now,
      };

      await saveUser(updatedUser);

      return res.status(200).json({
        success: true,
        message: "Academic progress and study notes synced securely.",
        persistence: PERSISTENCE_MODE,
        syncedAt: now,
        recordSummary: {
          degree: updatedUser.degree,
          quizScore: updatedUser.quizScore,
          streakDays: updatedUser.streakDays,
          completedModulesCount: updatedUser.completedModules.length,
          notesCount: updatedUser.notes.length,
        },
      });
    }

    return sendError(res, 400, "BAD_REQUEST", "Invalid sync action specified.");
  } catch (err) {
    console.error("Cloud Sync API Error:", err);
    return sendError(res, 500, "INTERNAL_ERROR", "Internal cloud sync server error.");
  }
}
