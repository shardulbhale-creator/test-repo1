// Client-side Cloud Sync & Auth Service
// Connects to /api/auth, /api/sync, and /api/health with real Bearer JWT auth,
// refresh token rotation, tombstone delete sync, and graceful offline localStorage fallback.

const AUTH_API_URL = "/api/auth";
const SYNC_API_URL = "/api/sync";
const HEALTH_API_URL = "/api/health";

export const DEMO_SCHOLAR_KEYS = [
  {
    key: "mbbs-scholar@campus.edu",
    name: "Dr. Shardul Bhale",
    degreeId: "mbbs",
    degree: "MBBS (Medicine & Surgery)",
    career: "Clinical Cardiothoracic Specialist",
    avatar: "🩺",
    color: "#ff2a5f",
    stats: "15 Modules · 520 XP · 6d Streak",
  },
  {
    key: "btech-engineer@campus.edu",
    name: "Aarav Sharma",
    degreeId: "btech-cs",
    degree: "BTech / BS (Computer Science & AI)",
    career: "AI Systems & Full-Stack Architect",
    avatar: "👨‍💻",
    color: "#00f0ff",
    stats: "12 Modules · 450 XP · 12d Streak",
  },
  {
    key: "llb-jurist@campus.edu",
    name: "Adv. Ananya Iyer",
    degreeId: "llb",
    degree: "LLB (Law & Jurisprudence)",
    career: "Constitutional & Corporate Counsel",
    avatar: "⚖️",
    color: "#a855f7",
    stats: "8 Modules · 320 XP · 4d Streak",
  },
  {
    key: "mba-analyst@campus.edu",
    name: "Rohan Mehta",
    degreeId: "mba",
    degree: "MBA / BBA (Business & Finance)",
    career: "Equity Research & Financial Modeling",
    avatar: "💼",
    color: "#eab308",
    stats: "6 Modules · 240 XP · 5d Streak",
  },
];

function extractErrorMessage(data, fallback) {
  if (!data) return fallback;
  if (typeof data.error === "string") return data.error;
  if (data.error && typeof data.error.message === "string") return data.error.message;
  if (typeof data.detail === "string") return data.detail;
  return fallback;
}

export function getAuthToken() {
  try {
    return localStorage.getItem("campus-ai-token") || "";
  } catch {
    return "";
  }
}

export function getRefreshToken() {
  try {
    return localStorage.getItem("campus-ai-refresh-token") || "";
  } catch {
    return "";
  }
}

export function saveSessionTokens(data) {
  try {
    const access = data?.accessToken || data?.token;
    if (access) {
      localStorage.setItem("campus-ai-token", access);
    }
    if (data?.refreshToken) {
      localStorage.setItem("campus-ai-refresh-token", data.refreshToken);
    }
    if (data?.syncedAt) {
      localStorage.setItem("campus-ai-last-sync", data.syncedAt);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearSessionTokens() {
  try {
    localStorage.removeItem("campus-ai-token");
    localStorage.removeItem("campus-ai-refresh-token");
  } catch {
    // ignore
  }
}

export function getAuthHeaders(extra = {}) {
  const token = getAuthToken();
  return {
    "Content-Type": "application/json",
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export async function refreshSessionToken() {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  try {
    const res = await fetch(AUTH_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "refresh", refreshToken }),
    });
    if (!res.ok) {
      clearSessionTokens();
      return false;
    }
    const data = await res.json();
    saveSessionTokens(data);
    return true;
  } catch {
    return false;
  }
}

export async function authorizedFetch(url, options = {}) {
  const doFetch = () =>
    fetch(url, {
      ...options,
      headers: {
        ...getAuthHeaders(),
        ...(options.headers || {}),
      },
    });

  let res = await doFetch();
  if (res.status === 401 && getRefreshToken()) {
    const refreshed = await refreshSessionToken();
    if (refreshed) {
      res = await doFetch();
    }
  }
  return res;
}

export async function checkBackendHealth() {
  try {
    const res = await fetch(HEALTH_API_URL);
    if (!res.ok) return { online: false };
    const data = await res.json();
    return { online: true, ...data };
  } catch {
    return { online: false };
  }
}

export async function loginWithCredentials(email, password, profileFallback) {
  try {
    const res = await fetch(AUTH_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "login",
        email,
        password,
        profile: profileFallback,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data.user) {
      saveSessionTokens(data);
      return data;
    }

    // Do NOT silently fake-login when the server explicitly rejects credentials!
    return {
      success: false,
      error: extractErrorMessage(data, "Invalid email or password."),
      status: res.status,
    };
  } catch (err) {
    console.warn("Auth endpoint unreachable; using offline fallback:", err);
    return {
      success: false,
      error: "Unable to reach authentication server. Please verify backend connectivity.",
      isOffline: true,
    };
  }
}

export async function registerNewStudent(fullName, email, password, degreeInfo) {
  if (!password || password.length < 8) {
    return {
      success: false,
      error: "Password must be at least 8 characters long.",
    };
  }

  try {
    const res = await fetch(AUTH_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "register",
        email,
        password,
        profile: {
          name: fullName,
          degreeId: degreeInfo.degreeId,
          degree: degreeInfo.degree,
          careerPath: degreeInfo.careerPath,
          gradYear: degreeInfo.gradYear,
          avatar: degreeInfo.avatar || "🎓",
        },
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data.user) {
      saveSessionTokens(data);
      return data;
    }

    return {
      success: false,
      error: extractErrorMessage(data, "Registration failed. Please check your details."),
      status: res.status,
    };
  } catch (err) {
    console.warn("Register endpoint unreachable:", err);
    return {
      success: false,
      error: "Unable to reach authentication server. Please try again when online.",
      isOffline: true,
    };
  }
}

export async function loginDemoScholar(scholarKey) {
  try {
    const res = await fetch(AUTH_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "demo-login",
        scholarKey,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data.user) {
      saveSessionTokens(data);
      return data;
    }

    return {
      success: false,
      error: extractErrorMessage(data, "Demo login failed."),
    };
  } catch (err) {
    console.warn("Demo login endpoint offline; using built-in presets:", err);
  }

  // Offline-only demo preset fallback when server is unreachable
  const preset = DEMO_SCHOLAR_KEYS.find((s) => s.key === scholarKey) || DEMO_SCHOLAR_KEYS[0];
  return {
    success: true,
    user: {
      id: `demo-${preset.degreeId}`,
      name: preset.name,
      email: preset.key,
      degreeId: preset.degreeId,
      degree: preset.degree,
      careerPath: preset.degreeId === "btech-cs" ? "ai-engineer" : "clinical-cardiothoracic",
      gradYear: "2027",
      avatar: preset.avatar,
      streakDays: preset.degreeId === "btech-cs" ? 12 : 6,
      quizScore: preset.degreeId === "btech-cs" ? 450 : 520,
      completedModules: preset.degreeId === "btech-cs" ? ["py-1", "dsa-1"] : ["ana-1", "ana-2"],
    },
    notes: [],
    syncedAt: new Date().toISOString(),
    isOffline: true,
  };
}

export async function signOutSession() {
  const refreshToken = getRefreshToken();
  try {
    await fetch(AUTH_API_URL, {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify({ action: "logout", refreshToken }),
    });
  } catch {
    // ignore network failure during logout
  }
  clearSessionTokens();
}

export async function pullCloudData(email) {
  if (!email || !getAuthToken()) return { success: false, reason: "Not authenticated" };
  try {
    const res = await authorizedFetch(SYNC_API_URL, {
      method: "POST",
      body: JSON.stringify({ action: "pull", email }),
    });
    if (res.ok) {
      return await res.json();
    }
    return { success: false, status: res.status };
  } catch {
    return { success: false, reason: "Offline" };
  }
}

const PENDING_DELETES_KEY = "campus-ai-pending-deletes";

export function getPendingDeletedNoteIds() {
  try {
    const raw = JSON.parse(localStorage.getItem(PENDING_DELETES_KEY) || "[]");
    return Array.isArray(raw) ? raw.filter(Boolean) : [];
  } catch {
    return [];
  }
}

function queueDeletedNoteIds(ids = []) {
  if (!Array.isArray(ids) || ids.length === 0) return getPendingDeletedNoteIds();
  const merged = [...new Set([...getPendingDeletedNoteIds(), ...ids.map(String).filter(Boolean)])];
  try {
    localStorage.setItem(PENDING_DELETES_KEY, JSON.stringify(merged.slice(-500)));
  } catch {
    // ignore storage errors
  }
  return merged;
}

function clearPendingDeletedNoteIds() {
  try {
    localStorage.removeItem(PENDING_DELETES_KEY);
  } catch {
    // ignore
  }
}

export async function pushCloudData(email, student, notes, deletedNoteIds = []) {
  if (!email) return { success: false, reason: "No email" };

  // Persist deletes in offline queue BEFORE attempting network call
  const allDeletedIds = queueDeletedNoteIds(deletedNoteIds);

  if (!getAuthToken()) {
    const now = new Date().toISOString();
    localStorage.setItem("campus-ai-last-sync", now);
    return { success: true, syncedAt: now, cloud: false, reason: "local-only-no-session" };
  }

  try {
    const res = await authorizedFetch(SYNC_API_URL, {
      method: "POST",
      body: JSON.stringify({
        action: "push",
        email,
        payload: {
          student,
          notes,
          deletedNoteIds: allDeletedIds,
        },
      }),
    });

    if (res.ok) {
      const data = await res.json();
      clearPendingDeletedNoteIds();
      localStorage.setItem("campus-ai-last-sync", data.syncedAt || new Date().toISOString());
      return {
        success: true,
        syncedAt: data.syncedAt,
        cloud: true,
        persistence: data.persistence,
      };
    }

    const errData = await res.json().catch(() => ({}));
    return {
      success: false,
      cloud: false,
      status: res.status,
      error: extractErrorMessage(errData, "Cloud sync rejected."),
    };
  } catch (err) {
    console.warn("Cloud push sync failed; queued locally for next reconnect:", err);
  }

  const now = new Date().toISOString();
  localStorage.setItem("campus-ai-last-sync", now);
  return { success: true, syncedAt: now, cloud: false, queuedOffline: true };
}

export async function changeAccountPassword(currentPassword, newPassword) {
  try {
    const res = await authorizedFetch(AUTH_API_URL, {
      method: "POST",
      body: JSON.stringify({ action: "change-password", currentPassword, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { success: true, message: data.message || "Password updated." };
    return { success: false, error: extractErrorMessage(data, "Password change failed.") };
  } catch {
    return { success: false, error: "Server unreachable." };
  }
}

export async function deleteAccountFromCloud(password) {
  try {
    const res = await authorizedFetch(AUTH_API_URL, {
      method: "POST",
      body: JSON.stringify({ action: "delete-account", password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      clearSessionTokens();
      clearPendingDeletedNoteIds();
      return { success: true, message: data.message || "Account deleted." };
    }
    return { success: false, error: extractErrorMessage(data, "Account deletion failed.") };
  } catch {
    return { success: false, error: "Server unreachable." };
  }
}

export function exportUserDataJson(student, notes) {
  const exportBlob = new Blob(
    [
      JSON.stringify(
        {
          appName: "Campus AI Academic Learning Platform",
          exportedAt: new Date().toISOString(),
          student,
          notes,
        },
        null,
        2
      ),
    ],
    { type: "application/json" }
  );
  const downloadUrl = URL.createObjectURL(exportBlob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = `campus-ai-backup-${student.name.replace(/\s+/g, "_")}-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(downloadUrl);
}

export function exportNotesMarkdown(student, notes) {
  let md = `# Campus AI — Study Notes Archive\n`;
  md += `**Student**: ${student.name} (${student.email})\n`;
  md += `**Degree**: ${student.degree} | **XP**: ${student.quizScore} | **Streak**: ${student.streakDays} Days\n`;
  md += `**Exported**: ${new Date().toLocaleString()}\n\n---\n\n`;

  notes.forEach((note, index) => {
    md += `## ${index + 1}. ${note.title}\n`;
    md += `*Subject*: ${note.subject} | *Last Updated*: ${new Date(note.updatedAt || Date.now()).toLocaleDateString()}\n\n`;
    md += `${note.content}\n\n---\n\n`;
  });

  const exportBlob = new Blob([md], { type: "text/markdown;charset=utf-8" });
  const downloadUrl = URL.createObjectURL(exportBlob);
  const link = document.createElement("a");
  link.href = downloadUrl;
  link.download = `study-notes-${student.name.replace(/\s+/g, "_")}.md`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(downloadUrl);
}
