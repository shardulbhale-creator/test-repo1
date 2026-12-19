import { useState } from "react";
import {
  calculateRealStreak,
  formatReadableToday,
  getCurrentCalendarWeek,
  getTodayStats,
} from "../../services/studyActivityService";

// High-yield, domain-exclusive daily pearls (strictly isolated to the active course)
const DAILY_PEARLS_BY_DEGREE = {
  mbbs: [
    {
      tag: "GROSS ANATOMY · V.A.N. TRIAD",
      title: "Clavicle Midshaft Fracture Danger Zone",
      body: "80% of clavicle fractures occur at the junction of the medial 2/3 and lateral 1/3 — directly over the Subclavian Artery/Vein and Brachial Plexus trunks. SCM pulls the medial fragment up; arm weight & Pectoralis Major pull the lateral fragment down.",
      actionLabel: "Explore in 3D Anatomy Lab",
      actionType: "lab",
    },
    {
      tag: "ORTHOPEDICS · HIGH-YIELD RULE",
      title: "Nutrient Foramen Direction Mnemonic",
      body: "\"To the elbow I go, from the knee I flee.\" Upper limb canals point toward the elbow (down in humerus, up in radius/ulna); lower limb canals point away from the knee (up in femur, down in tibia/fibula).",
      actionLabel: "Practice Anatomy Quiz",
      actionType: "quiz",
    },
    {
      tag: "NEUROANATOMY · HUMERUS RELATIONS",
      title: "Mnemonic A·R·M·U for Humeral Fractures",
      body: "Surgical neck → Axillary nerve (deltoid palsy). Midshaft spiral groove → Radial nerve (wrist drop). Supracondylar → Median nerve & Brachial artery (Volkmann contracture). Medial epicondyle → Ulnar nerve (claw hand).",
      actionLabel: "Ask AI Tutor Clinical Case",
      actionType: "ai",
    },
    {
      tag: "CARDIOLOGY · CLINICAL PEARL",
      title: "Beck's Triad in Cardiac Tamponade",
      body: "Hypotension, muffled heart sounds, and elevated JVP (distended neck veins). Think pulsus paradoxus (>10 mmHg inspiratory SBP drop) and emergent pericardiocentesis.",
      actionLabel: "Save Pearl to Notes",
      actionType: "save",
    },
  ],
  "btech-cs": [
    {
      tag: "ALGORITHMS · BIG-O MASTERY",
      title: "Hash Maps Trade Space for Linear Time",
      body: "Converting nested O(n²) scans into single-pass O(n) hash lookups is the single highest-leverage pattern in technical interviews (Two Sum, Subarray Sum Equals K, Duplicate Detection).",
      actionLabel: "Open Code Studio",
      actionType: "lab",
    },
    {
      tag: "SYSTEM DESIGN · SCALABILITY",
      title: "Cache-Aside & Thundering Herd Protection",
      body: "When a hot cache key expires, thousands of requests can stampede the database. Mitigate with request coalescing (singleflight), jittered TTLs, and read-through locks.",
      actionLabel: "Ask AI Architecture Review",
      actionType: "ai",
    },
    {
      tag: "GEN AI · TRANSFORMERS",
      title: "Why KV Caching Accelerates LLM Decoding",
      body: "Self-attention is O(N²) during prefill, but caching past Key & Value projections turns each autoregressive token decode step into O(N) instead of recomputing the entire prompt.",
      actionLabel: "Take CS Quiz",
      actionType: "quiz",
    },
  ],
  llb: [
    {
      tag: "CONSTITUTIONAL LAW · LANDMARK",
      title: "Basic Structure Doctrine (Kesavananda Bharati, 1973)",
      body: "Parliament retains wide amending power under Article 368, but cannot alter or destroy core constitutional pillars: Rule of Law, Judicial Review, Federalism, Secularism, and Separation of Powers.",
      actionLabel: "Enter Moot Court Arena",
      actionType: "lab",
    },
    {
      tag: "LEGAL METHOD · ADVOCACY",
      title: "Structure Every Brief With IRAC",
      body: "State the threshold Issue, cite the binding statutory/precedential Rule, rigorously Apply facts against competing interpretations, and deliver a decisive Conclusion.",
      actionLabel: "Ask AI Case Analysis",
      actionType: "ai",
    },
    {
      tag: "LAW OF TORTS · NEGLIGENCE",
      title: "Neighbour Principle (Donoghue v. Stevenson)",
      body: "Duty of care extends to persons so closely and directly affected by your act that you ought reasonably to have them in contemplation when acting or omitting.",
      actionLabel: "Take Law Quiz",
      actionType: "quiz",
    },
  ],
  mba: [
    {
      tag: "CORPORATE FINANCE · VALUATION",
      title: "WACC Sensitivity Dominates DCF Outputs",
      body: "A 1% shift in WACC or terminal growth rate can swing Enterprise Value by 15–30%. Always stress-test valuations with a 5×5 sensitivity matrix before pitching.",
      actionLabel: "Open Finance & DCF Lab",
      actionType: "lab",
    },
    {
      tag: "STRATEGY · UNIT ECONOMICS",
      title: "Healthy SaaS Benchmark: LTV : CAC ≥ 3×",
      body: "Pair LTV:CAC with CAC Payback Period (<12 months for strong cash efficiency) and Net Revenue Retention (>110% signals durable product-led moats).",
      actionLabel: "Ask AI Strategy Brief",
      actionType: "ai",
    },
    {
      tag: "ACCOUNTING · DIAGNOSTICS",
      title: "Follow Cash Flow, Not Just Net Income",
      body: "Positive earnings with shrinking Operating Cash Flow often warns of aggressive revenue recognition, ballooning receivables, or inventory buildup.",
      actionLabel: "Take Finance Quiz",
      actionType: "quiz",
    },
  ],
  psychology: [
    {
      tag: "CLINICAL PSYCHOLOGY · DSM-5",
      title: "Rule Out Medical & Substance Causes First",
      body: "Differential diagnosis always checks physiological conditions (e.g., hypothyroidism, vitamin B12 deficiency) and substance effects before confirming a primary psychiatric disorder.",
      actionLabel: "Open DSM-5 Case Lab",
      actionType: "lab",
    },
    {
      tag: "THERAPY · CBT FRAMEWORK",
      title: "Cognitive Restructuring: ABCDE Model",
      body: "Map Activating Event → Belief → Consequence, then Dispute automatic cognitive distortions (catastrophizing, all-or-nothing) to build an Effective new belief.",
      actionLabel: "Ask AI Case Formulation",
      actionType: "ai",
    },
    {
      tag: "NEUROSCIENCE · MEMORY",
      title: "Spacing Effect Beats Cramming by 2×+",
      body: "Long-term potentiation consolidates far more durably across spaced retrieval intervals than massed single-session rereading.",
      actionLabel: "Take Psychology Quiz",
      actionType: "quiz",
    },
  ],
};

function getDayOfYearIndex(total) {
  const now = new Date();
  const start = new Date(now.getFullYear(), 0, 0);
  const diff = now - start;
  const dayNum = Math.floor(diff / 86400000);
  return dayNum % Math.max(1, total);
}

export default function DailyFocusBanner({
  currentDegreeProgram,
  activeLabConfig,
  student,
  degreeSubjects,
  degreeProgress,
  degreeCompletedCount,
  totalModules,
  onOpenLab,
  onOpenSubject,
  onOpenQuiz,
  onOpenNewNote,
  onAskAI,
  onSavePearl,
  onOpenSettings,
}) {
  const pearls = DAILY_PEARLS_BY_DEGREE[currentDegreeProgram.id] || DAILY_PEARLS_BY_DEGREE.mbbs;

  // Offset starts on today's real calendar day pearl
  const [pearlOffset, setPearlOffset] = useState(0);
  const activeIdx = (getDayOfYearIndex(pearls.length) + pearlOffset) % pearls.length;
  const activePearl = pearls[activeIdx];

  // Real calendar week & live study activity log (zero hardcoded fake streaks!)
  const activityLog = student.studyActivityLog || {};
  const weekDays = getCurrentCalendarWeek(activityLog);
  const realStreak = calculateRealStreak(activityLog);
  const todayStats = getTodayStats(activityLog);
  const todayReadable = formatReadableToday();

  const [selectedDayKey, setSelectedDayKey] = useState(null);
  const inspectedDay =
    weekDays.find((d) => d.key === selectedDayKey) ||
    weekDays.find((d) => d.isToday) ||
    weekDays[weekDays.length - 1];

  // Pick next uncompleted module strictly within the active degree
  const completedModules = student.completedModules || [];
  let nextModuleInfo = null;
  for (const subject of degreeSubjects) {
    const mod = subject.modules.find((m) => !completedModules.includes(m.id));
    if (mod) {
      const subjectDone = subject.modules.filter((m) => completedModules.includes(m.id)).length;
      nextModuleInfo = { subject, module: mod, subjectDone, subjectTotal: subject.modules.length };
      break;
    }
  }
  if (!nextModuleInfo && degreeSubjects.length > 0 && degreeSubjects[0].modules.length > 0) {
    const first = degreeSubjects[0];
    nextModuleInfo = {
      subject: first,
      module: first.modules[0],
      subjectDone: first.modules.length,
      subjectTotal: first.modules.length,
      allDone: true,
    };
  }

  // Real XP & Level computation
  const totalXp = Number(student.quizScore) || 0;
  const level = Math.max(1, Math.floor(totalXp / 250) + 1);
  const xpIntoLevel = totalXp % 250;
  const levelPct = Math.round((xpIntoLevel / 250) * 100);

  // Daily goal progress (based on real daily XP vs configured goal)
  const dailyXpTarget = Math.max(50, Math.round(((student.dailyGoalMinutes || 90) / 30) * 50));
  const dailyGoalPct = Math.min(100, Math.round((todayStats.xp / dailyXpTarget) * 100));

  function handlePearlAction() {
    if (activePearl.actionType === "lab") onOpenLab();
    else if (activePearl.actionType === "quiz") onOpenQuiz();
    else if (activePearl.actionType === "save") onSavePearl(activePearl.title, activePearl.body, activePearl.tag);
    else onAskAI(`Teach me in depth about "${activePearl.title}" in the context of ${currentDegreeProgram.title}.`);
  }

  return (
    <section className={`daily-focus-shell theme-${currentDegreeProgram.id}`}>
      {/* LEFT: INTERACTIVE DAILY FOCUS & HIGH-YIELD PEARL */}
      <div className="daily-focus-main">
        <div className="focus-top-row">
          <span className="focus-eyebrow">
            <span className="focus-live-dot" />
            {currentDegreeProgram.icon} {currentDegreeProgram.shortName.toUpperCase()} · {todayReadable.toUpperCase()}
          </span>

          <button
            type="button"
            className="focus-settings-chip"
            onClick={() => onOpenSettings("course")}
            title="Change degree or customize profile in Settings"
          >
            ⚙️ Program Settings
          </button>
        </div>

        <h1 className="focus-greeting">
          Ready to master <span>{currentDegreeProgram.shortName}</span>, {student.name.split(" ")[0]}.
        </h1>

        {/* HIGH-YIELD PEARL OF THE DAY CARD */}
        <div className="focus-pearl-card">
          <div className="pearl-header">
            <span className="pearl-tag">✨ {activePearl.tag}</span>
            <div className="pearl-controls">
              <button
                type="button"
                className="pearl-mini-btn"
                onClick={() => onSavePearl(activePearl.title, activePearl.body, currentDegreeProgram.shortName)}
                title="Save this high-yield insight to My Notes (+10 XP)"
              >
                + Save Note
              </button>
              <button
                type="button"
                className="pearl-mini-btn"
                onClick={() => setPearlOffset((prev) => prev + 1)}
                title="Show next high-yield pearl"
              >
                ↻ Next Insight
              </button>
            </div>
          </div>

          <h3 className="pearl-title">{activePearl.title}</h3>
          <p className="pearl-body">{activePearl.body}</p>

          <div className="pearl-footer">
            <button type="button" className="pearl-cta-btn" onClick={handlePearlAction}>
              {activePearl.actionLabel} ↗
            </button>
            <span className="pearl-counter">
              Today&apos;s Insight · {activeIdx + 1} / {pearls.length}
            </span>
          </div>
        </div>

        {/* QUICK WORKSPACE ACTIONS (STRICTLY ACTIVE COURSE) */}
        <div className="focus-quick-actions">
          <button type="button" className="focus-quick-btn primary" onClick={onOpenLab}>
            <span>{activeLabConfig.icon}</span>
            <span>{activeLabConfig.navName}</span>
          </button>
          <button type="button" className="focus-quick-btn" onClick={onOpenQuiz}>
            <span>◎</span>
            <span>Practice Quiz</span>
          </button>
          <button type="button" className="focus-quick-btn" onClick={onOpenNewNote}>
            <span>✎</span>
            <span>New Study Note</span>
          </button>
          <button
            type="button"
            className="focus-quick-btn"
            onClick={() => onAskAI(`Create a quick high-yield self-study checklist for ${currentDegreeProgram.shortName}.`)}
          >
            <span>✨</span>
            <span>Ask AI Tutor</span>
          </button>
        </div>
      </div>

      {/* RIGHT: REAL MOMENTUM, REAL CALENDAR WEEK & UP-NEXT MODULE */}
      <aside className="daily-focus-side">
        {/* Scholar Level & Real Calendar Streak Card */}
        <div className="focus-momentum-card">
          <div className="momentum-head">
            <div className="momentum-avatar-ring">
              <span>{student.avatar || currentDegreeProgram.icon}</span>
            </div>
            <div className="momentum-user-info">
              <div className="momentum-level-pill">LVL {level} SCHOLAR</div>
              <strong>{student.name}</strong>
              <span>Today: {todayStats.xp} / {dailyXpTarget} XP · {dailyGoalPct}% daily goal</span>
            </div>
          </div>

          <div className="momentum-xp-block">
            <div className="momentum-xp-row">
              <span>{totalXp} XP Total</span>
              <strong>{250 - xpIntoLevel} XP to Lvl {level + 1}</strong>
            </div>
            <div className="momentum-progress-track">
              <div className="momentum-progress-fill" style={{ width: `${levelPct}%` }} />
            </div>
          </div>

          {/* REAL CALENDAR-SYNCED MON -> SUN STREAK */}
          <div className="momentum-streak-block">
            <div className="momentum-streak-label">
              <span>
                {realStreak > 0
                  ? `🔥 ${realStreak} Day Study Streak`
                  : "🔥 Start Today's Streak"}
              </span>
              <strong>{degreeProgress}% Syllabus</strong>
            </div>

            <div className="streak-days-grid">
              {weekDays.map((day) => {
                const isSelected = inspectedDay && inspectedDay.key === day.key;
                return (
                  <button
                    key={day.key}
                    type="button"
                    className={`streak-day-dot ${day.isActive ? "lit" : ""} ${day.isToday ? "is-today" : ""} ${day.isFuture ? "is-future" : ""} ${isSelected ? "is-selected" : ""}`}
                    onClick={() => setSelectedDayKey(day.key)}
                    title={`${day.formattedDate}: ${day.isActive ? `${day.xp} XP · ${day.actions} study actions` : "No study activity yet"}`}
                  >
                    <span className="sd-letter">{day.shortLabel}</span>
                    <span className="sd-date">{day.dateNumber}</span>
                  </button>
                );
              })}
            </div>

            {/* Live Breakdown for Selected Real Calendar Day */}
            {inspectedDay && (
              <div className="streak-day-detail">
                <strong>
                  {inspectedDay.isToday ? `Today (${inspectedDay.formattedDate})` : inspectedDay.formattedDate}:
                </strong>{" "}
                {inspectedDay.isActive ? (
                  <span>
                    {inspectedDay.xp} XP · {inspectedDay.actions} action{inspectedDay.actions === 1 ? "" : "s"}
                    {inspectedDay.modules > 0 ? ` · ${inspectedDay.modules} mod` : ""}
                    {inspectedDay.quizzes > 0 ? ` · ${inspectedDay.quizzes} quiz` : ""}
                    {inspectedDay.notes > 0 ? ` · ${inspectedDay.notes} note` : ""}
                    {inspectedDay.labs > 0 ? ` · ${inspectedDay.labs} lab` : ""}
                    {inspectedDay.ai > 0 ? ` · ${inspectedDay.ai} AI` : ""}
                  </span>
                ) : inspectedDay.isFuture ? (
                  <span>Upcoming day</span>
                ) : (
                  <span>No activity yet — complete a module, quiz, note, or lab!</span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Up Next Recommended Module */}
        {nextModuleInfo && (
          <button
            type="button"
            className="focus-upnext-card"
            onClick={() => onOpenSubject(nextModuleInfo.subject.id)}
          >
            <div className="upnext-top">
              <span className="upnext-tag">
                {nextModuleInfo.allDone ? "✓ ALL MASTERED · REVIEW" : "▶ UP NEXT IN SYLLABUS"}
              </span>
              <span className="upnext-dur">⏱ {nextModuleInfo.module.duration}</span>
            </div>
            <h4>{nextModuleInfo.module.title}</h4>
            <p>
              {nextModuleInfo.subject.icon} {nextModuleInfo.subject.title} ·{" "}
              {nextModuleInfo.subjectDone}/{nextModuleInfo.subjectTotal} in subject ({degreeCompletedCount}/{totalModules} total)
            </p>
            <span className="upnext-cta">Resume Study Material ↗</span>
          </button>
        )}
      </aside>
    </section>
  );
}
