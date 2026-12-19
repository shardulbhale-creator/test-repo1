// Pluggable storage layer for Vercel Serverless Functions.
// Uses Upstash Redis REST / Vercel KV automatically when UPSTASH_REDIS_REST_URL
// (or KV_REST_API_URL) and token env vars are configured.
// Falls back to globalThis in-memory Map ONLY if no cloud KV is configured (and reports it honestly).

/* global process, globalThis */
import { hashPassword } from "./security.js";

const REDIS_URL = (
  process.env.UPSTASH_REDIS_REST_URL ||
  process.env.KV_REST_API_URL ||
  ""
).replace(/\/+$/, "");

const REDIS_TOKEN =
  process.env.UPSTASH_REDIS_REST_TOKEN ||
  process.env.KV_REST_API_TOKEN ||
  "";

export const PERSISTENCE_MODE = REDIS_URL && REDIS_TOKEN ? "upstash-redis" : "ephemeral-memory";

function getMemoryStore() {
  if (!globalThis.__campusAiMemoryStore) {
    globalThis.__campusAiMemoryStore = new Map();
  }
  return globalThis.__campusAiMemoryStore;
}

async function redisCommand(commandArgs) {
  const resp = await fetch(`${REDIS_URL}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${REDIS_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commandArgs),
  });
  if (!resp.ok) {
    const txt = await resp.text();
    throw new Error(`KV error (${resp.status}): ${txt}`);
  }
  const data = await resp.json();
  return data.result;
}

async function kvGet(key) {
  if (PERSISTENCE_MODE === "upstash-redis") {
    const raw = await redisCommand(["GET", key]);
    return raw ? JSON.parse(raw) : null;
  }
  const raw = getMemoryStore().get(key);
  return raw ? JSON.parse(raw) : null;
}

async function kvSet(key, value) {
  const serialized = JSON.stringify(value);
  if (PERSISTENCE_MODE === "upstash-redis") {
    await redisCommand(["SET", key, serialized]);
    return;
  }
  getMemoryStore().set(key, serialized);
}

// Seeded demo scholar hashes (computed once per cold start; no plaintext stored!)
let demoCache = null;
function getDemoScholars() {
  if (demoCache) return demoCache;
  const demoHash = hashPassword("demo1234");
  const now = new Date().toISOString();
  demoCache = {
    "mbbs-scholar@campus.edu": {
      id: "user-mbbs-01",
      name: "Dr. Shardul Bhale",
      email: "mbbs-scholar@campus.edu",
      passwordHash: demoHash,
      degreeId: "mbbs",
      degree: "MBBS (Medicine & Surgery)",
      careerPath: "clinical-cardiothoracic",
      gradYear: "2027",
      avatar: "🩺",
      streakDays: 6,
      quizScore: 520,
      role: "student",
      completedModules: ["ana-1", "ana-2", "phy-1", "phar-1", "path-1"],
      notes: [
        {
          id: "note-mbbs-1",
          title: "Clavicle Fracture & Subclavian Neurovascular Danger Zone",
          subject: "Gross Anatomy",
          content:
            "# Right Clavicle Fracture Management\n\n- **Danger Zone**: Junction of medial 2/3 and lateral 1/3.\n- **Neurovascular Triad at Risk**: Subclavian Vein & Artery, Suprascapular Nerve & Artery, Brachial Plexus Trunks.",
          pinned: true,
          updatedAt: now,
        },
      ],
      deletedNoteIds: [],
      syncedAt: now,
    },
    "btech-engineer@campus.edu": {
      id: "user-btech-01",
      name: "Aarav Sharma",
      email: "btech-engineer@campus.edu",
      passwordHash: demoHash,
      degreeId: "btech-cs",
      degree: "BTech / BS (Computer Science & AI)",
      careerPath: "ai-engineer",
      gradYear: "2027",
      avatar: "👨‍💻",
      streakDays: 12,
      quizScore: 450,
      role: "student",
      completedModules: ["py-1", "dsa-1", "ml-1", "dl-1"],
      notes: [
        {
          id: "note-btech-1",
          title: "Self-Attention Mechanism & Transformer Complexity",
          subject: "Deep Learning & LLMs",
          content:
            "# Attention is All You Need\n\n- Time Complexity: $O(N^2 \\cdot d)$ without KV cache.\n- KV caching improves autoregressive decode to $O(N)$ per step.",
          pinned: true,
          updatedAt: now,
        },
      ],
      deletedNoteIds: [],
      syncedAt: now,
    },
    "llb-jurist@campus.edu": {
      id: "user-llb-01",
      name: "Adv. Ananya Iyer",
      email: "llb-jurist@campus.edu",
      passwordHash: demoHash,
      degreeId: "llb",
      degree: "LLB (Law & Jurisprudence)",
      careerPath: "corporate-counsel",
      gradYear: "2026",
      avatar: "⚖️",
      streakDays: 4,
      quizScore: 320,
      role: "student",
      completedModules: ["const-1", "cont-1", "tort-1"],
      notes: [
        {
          id: "note-llb-1",
          title: "Basic Structure Doctrine — Kesavananda Bharati Landmark",
          subject: "Constitutional Law",
          content: "# Kesavananda Bharati (1973)\n\nParliament cannot destroy the Basic Structure under Article 368.",
          pinned: true,
          updatedAt: now,
        },
      ],
      deletedNoteIds: [],
      syncedAt: now,
    },
    "mba-analyst@campus.edu": {
      id: "user-mba-01",
      name: "Rohan Mehta",
      email: "mba-analyst@campus.edu",
      passwordHash: demoHash,
      degreeId: "mba",
      degree: "MBA / BBA (Business & Finance)",
      careerPath: "equity-analyst",
      gradYear: "2026",
      avatar: "💼",
      streakDays: 5,
      quizScore: 240,
      role: "student",
      completedModules: ["acc-1", "econ-1", "corp-1"],
      notes: [
        {
          id: "note-mba-1",
          title: "DCF Valuation & WACC Formulation",
          subject: "Corporate Finance",
          content: "# Discounted Cash Flow\n\nEnterprise Value discounts projected FCFF at WACC plus Terminal Value.",
          pinned: true,
          updatedAt: now,
        },
      ],
      deletedNoteIds: [],
      syncedAt: now,
    },
  };
  return demoCache;
}

export function isDemoUsersAllowed() {
  return String(process.env.ALLOW_DEMO_USERS ?? "true").toLowerCase() === "true";
}

export async function getUserByEmail(email) {
  const existing = await kvGet(`user:${email}`);
  if (existing) return existing;
  if (isDemoUsersAllowed()) {
    const demo = getDemoScholars()[email];
    if (demo) {
      await kvSet(`user:${email}`, demo);
      return demo;
    }
  }
  return null;
}

export async function saveUser(record) {
  const updated = { ...record, updatedAt: new Date().toISOString() };
  await kvSet(`user:${record.email}`, updated);
  return updated;
}

export async function deleteUserByEmail(email) {
  const key = `user:${email}`;
  if (PERSISTENCE_MODE === "upstash-redis") {
    await redisCommand(["DEL", key]);
    return;
  }
  getMemoryStore().delete(key);
}

export async function getUserSyncData(email) {
  const user = await getUserByEmail(email);
  return user;
}
