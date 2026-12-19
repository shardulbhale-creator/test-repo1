// Real Calendar-Synced Study Activity & Streak Engine
// All dates use the student's LOCAL timezone (YYYY-MM-DD) so Indian/local days never shift off by UTC!

export function toLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayKey() {
  return toLocalDateKey(new Date());
}

/**
 * Adds a real study event to the student's activity log for TODAY (local date),
 * recalculates the true consecutive-day streak, and returns the updated student object.
 */
export function recordStudyEvent(student, eventType, xpDelta = 0) {
  const prevLog =
    student && student.studyActivityLog && typeof student.studyActivityLog === "object"
      ? student.studyActivityLog
      : {};

  const todayKey = getTodayKey();
  const currentDay = prevLog[todayKey] || {
    xp: 0,
    actions: 0,
    modules: 0,
    quizzes: 0,
    notes: 0,
    labs: 0,
    ai: 0,
  };

  const nextDay = {
    xp: Math.max(0, (Number(currentDay.xp) || 0) + (xpDelta > 0 ? xpDelta : 0)),
    actions: (Number(currentDay.actions) || 0) + 1,
    modules: (Number(currentDay.modules) || 0) + (eventType === "module" ? 1 : 0),
    quizzes: (Number(currentDay.quizzes) || 0) + (eventType === "quiz" ? 1 : 0),
    notes: (Number(currentDay.notes) || 0) + (eventType === "note" ? 1 : 0),
    labs: (Number(currentDay.labs) || 0) + (eventType === "lab" ? 1 : 0),
    ai: (Number(currentDay.ai) || 0) + (eventType === "ai" ? 1 : 0),
    lastUpdated: new Date().toISOString(),
  };

  const nextLog = {
    ...prevLog,
    [todayKey]: nextDay,
  };

  // Retain last 120 days to keep localStorage & sync payloads compact
  const sortedKeys = Object.keys(nextLog).sort();
  if (sortedKeys.length > 120) {
    const trimCount = sortedKeys.length - 120;
    for (let i = 0; i < trimCount; i += 1) {
      delete nextLog[sortedKeys[i]];
    }
  }

  const nextStreak = calculateRealStreak(nextLog);
  const nextXp = Math.max(0, (Number(student.quizScore) || 0) + xpDelta);

  return {
    ...student,
    quizScore: nextXp,
    streakDays: nextStreak,
    studyActivityLog: nextLog,
    lastStudyDate: todayKey,
  };
}

/**
 * Checks whether a date key has meaningful recorded study activity.
 */
export function hasActivityOnDate(log, dateKey) {
  if (!log || typeof log !== "object") return false;
  const entry = log[dateKey];
  if (!entry) return false;
  if (typeof entry === "number") return entry > 0;
  return (Number(entry.actions) || 0) > 0 || (Number(entry.xp) || 0) > 0;
}

/**
 * Calculates consecutive real calendar days with recorded study activity.
 * Allows continuing yesterday's streak even if today hasn't had an action yet.
 */
export function calculateRealStreak(log) {
  if (!log || typeof log !== "object") return 0;

  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0); // noon avoids DST edge shifts

  const todayKey = toLocalDateKey(cursor);
  if (!hasActivityOnDate(log, todayKey)) {
    cursor.setDate(cursor.getDate() - 1);
    if (!hasActivityOnDate(log, toLocalDateKey(cursor))) {
      return 0;
    }
  }

  let streak = 0;
  while (hasActivityOnDate(log, toLocalDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
    if (streak > 3650) break;
  }
  return streak;
}

/**
 * Builds the REAL current Monday -> Sunday week array synced to the device clock.
 */
export function getCurrentCalendarWeek(log) {
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  const todayKey = toLocalDateKey(now);

  // Convert JS getDay() (Sun=0..Sat=6) to Monday-first index (Mon=0..Sun=6)
  const mondayOffset = (now.getDay() + 6) % 7;
  const monday = new Date(now);
  monday.setDate(now.getDate() - mondayOffset);

  const SHORT_LABELS = ["M", "T", "W", "T", "F", "S", "S"];
  const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  return SHORT_LABELS.map((shortLabel, idx) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + idx);
    const key = toLocalDateKey(d);
    const rawEntry = log && typeof log === "object" ? log[key] : null;
    const entry =
      rawEntry && typeof rawEntry === "object"
        ? {
            xp: Number(rawEntry.xp) || 0,
            actions: Number(rawEntry.actions) || 0,
            modules: Number(rawEntry.modules) || 0,
            quizzes: Number(rawEntry.quizzes) || 0,
            notes: Number(rawEntry.notes) || 0,
            labs: Number(rawEntry.labs) || 0,
            ai: Number(rawEntry.ai) || 0,
          }
        : { xp: 0, actions: 0, modules: 0, quizzes: 0, notes: 0, labs: 0, ai: 0 };

    return {
      key,
      shortLabel,
      dayName: DAY_NAMES[idx],
      dateNumber: d.getDate(),
      monthLabel: MONTH_NAMES[d.getMonth()],
      formattedDate: `${DAY_NAMES[idx]}, ${d.getDate()} ${MONTH_NAMES[d.getMonth()]}`,
      isToday: key === todayKey,
      isFuture: key > todayKey,
      isActive: hasActivityOnDate(log, key),
      ...entry,
    };
  });
}

export function getTodayStats(log) {
  const todayKey = getTodayKey();
  const entry = log && typeof log === "object" ? log[todayKey] : null;
  if (!entry || typeof entry !== "object") {
    return { key: todayKey, xp: 0, actions: 0, modules: 0, quizzes: 0, notes: 0, labs: 0, ai: 0 };
  }
  return {
    key: todayKey,
    xp: Number(entry.xp) || 0,
    actions: Number(entry.actions) || 0,
    modules: Number(entry.modules) || 0,
    quizzes: Number(entry.quizzes) || 0,
    notes: Number(entry.notes) || 0,
    labs: Number(entry.labs) || 0,
    ai: Number(entry.ai) || 0,
  };
}

export function formatReadableToday() {
  const now = new Date();
  return now.toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "short",
  });
}
