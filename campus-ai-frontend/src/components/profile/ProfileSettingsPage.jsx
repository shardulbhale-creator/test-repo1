import { useState, useMemo } from "react";
import {
  exportNotesMarkdown,
  exportUserDataJson,
  pushCloudData,
  signOutSession,
} from "../../services/cloudSyncService";
import { calculateRealStreak } from "../../services/studyActivityService";

const AVATAR_OPTIONS = ["🩺", "🧬", "👨‍💻", "⚖️", "💼", "🧠", "🎓", "🚀", "🔬", "📚", "⚡", "✨"];

export default function ProfileSettingsPage({
  student,
  notes,
  degreePrograms,
  careerPaths,
  currentDegreeProgram,
  currentCareer,
  degreeProgress,
  degreeCompletedCount,
  totalModules,
  syncStatus,
  lastSyncedAt,
  initialTab = "profile",
  onSaveProfile,
  onSelectDegree,
  onSelectCareer,
  onOpenAuthModal,
  onAccountUpdate,
  onShowToast,
}) {
  const [activeTab, setActiveTab] = useState(initialTab); // 'profile' | 'course' | 'account'
  const [name, setName] = useState(student.name || "");
  const [gradYear, setGradYear] = useState(student.gradYear || "2027");
  const [avatar, setAvatar] = useState(student.avatar || currentDegreeProgram.icon);
  const [bio, setBio] = useState(
    student.bio || `Focused on mastering ${currentDegreeProgram.shortName} with deliberate daily practice.`
  );
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(student.dailyGoalMinutes || 90);
  const [isSyncing, setIsSyncing] = useState(false);

  const level = Math.max(1, Math.floor((student.quizScore || 0) / 250) + 1);
  const xpIntoLevel = (student.quizScore || 0) % 250;
  const levelPct = Math.round((xpIntoLevel / 250) * 100);
  const realStreak = calculateRealStreak(student.studyActivityLog);

  const programCareers = useMemo(
    () => careerPaths.filter((cp) => cp.degreeId === currentDegreeProgram.id),
    [careerPaths, currentDegreeProgram.id]
  );

  function handleSaveDetails(e) {
    e.preventDefault();
    const cleanedName = name.trim();
    if (!cleanedName) {
      onShowToast("error", "Name Required", "Please enter your display name.");
      return;
    }
    onSaveProfile({
      ...student,
      name: cleanedName,
      gradYear: gradYear.trim() || "2027",
      avatar,
      bio: bio.trim(),
      dailyGoalMinutes: Number(dailyGoalMinutes) || 90,
    });
    onShowToast("success", "Profile Updated", "Your aesthetic student profile has been saved.");
  }

  async function handleForceSync() {
    setIsSyncing(true);
    try {
      const res = await pushCloudData(student.email, student, notes);
      if (res && res.cloud) {
        onAccountUpdate(student, notes, res.syncedAt);
        onShowToast("success", "Cloud Synced", "Notes and progress backed up securely.");
      } else {
        onShowToast("info", "Saved Locally", "Sign in under Account to enable cloud backup.");
      }
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleLogout() {
    if (!window.confirm("Sign out of your account? Local backup remains safe.")) return;
    await signOutSession();
    onAccountUpdate(
      {
        name: "Guest Student",
        email: "guest@campus.edu",
        careerPath: currentCareer.id,
        degree: currentDegreeProgram.title,
        degreeId: currentDegreeProgram.id,
        gradYear: "2027",
        completedModules: [],
        quizScore: 0,
        streakDays: 1,
        avatar: currentDegreeProgram.icon,
      },
      []
    );
    onShowToast("info", "Signed Out", "Your session has been revoked safely.");
  }

  return (
    <div className="page-container profile-settings-page">
      {/* =====================================================================
          1. AESTHETIC HERO PROFILE CARD WITH DEGREE-COLORED AMBIENT GLOW
          ===================================================================== */}
      <section className={`aesthetic-profile-hero theme-${currentDegreeProgram.id}`}>
        <div className="profile-hero-cover">
          <div className="profile-cover-grid-bg" />
          <div className="profile-cover-badges">
            <span className="profile-cover-pill">
              <span className={`sync-status-dot ${syncStatus}`} />
              {syncStatus === "syncing" ? "Syncing..." : syncStatus === "offline" ? "Local Mode" : "Cloud Synced"}
            </span>
            <span className="profile-cover-pill level">
              ✦ LVL {level} · SCHOLAR
            </span>
          </div>
        </div>

        <div className="profile-hero-body">
          <div className="profile-avatar-halo">
            <div className="profile-avatar-circle">{avatar || student.avatar}</div>
            <span className="profile-avatar-online" title="Active Session" />
          </div>

          <div className="profile-hero-identity">
            <div className="profile-identity-top">
              <h1>{student.name}</h1>
              <span className="profile-degree-chip">
                {currentDegreeProgram.icon} {currentDegreeProgram.shortName}
              </span>
            </div>
            <p className="profile-bio-line">
              {student.bio || `Dedicated ${currentDegreeProgram.shortName} scholar · ${currentCareer.title}`}
            </p>
            <div className="profile-meta-pills">
              <span>✉️ {student.email}</span>
              <span>🎓 Class of {student.gradYear || "2027"}</span>
              <span>🧭 {currentCareer.title}</span>
              <span>⏱ Goal: {student.dailyGoalMinutes || 90} min/day</span>
            </div>
          </div>

          <div className="profile-hero-actions">
            <button
              type="button"
              className="profile-action-primary"
              onClick={() => setActiveTab("course")}
            >
              🎓 Change Course
            </button>
            <button
              type="button"
              className="profile-action-ghost"
              onClick={() => onOpenAuthModal("sync")}
            >
              ☁️ Auth &amp; Sync
            </button>
          </div>
        </div>

        {/* 4 AESTHETIC STAT STRIP */}
        <div className="profile-stats-strip">
          <div className="pstat-card">
            <span className="pstat-label">Knowledge XP</span>
            <strong className="pstat-val">{student.quizScore} XP</strong>
            <div className="pstat-bar">
              <div className="pstat-bar-fill" style={{ width: `${levelPct}%` }} />
            </div>
            <span className="pstat-sub">{250 - xpIntoLevel} XP to Level {level + 1}</span>
          </div>

          <div className="pstat-card">
            <span className="pstat-label">Daily Streak</span>
            <strong className="pstat-val">🔥 {realStreak} Day{realStreak === 1 ? "" : "s"}</strong>
            <span className="pstat-sub">
              {realStreak > 0 ? "Synced to real calendar days" : "Complete a study action today!"}
            </span>
          </div>

          <div className="pstat-card">
            <span className="pstat-label">Syllabus Mastery</span>
            <strong className="pstat-val">{degreeProgress}%</strong>
            <div className="pstat-bar">
              <div className="pstat-bar-fill" style={{ width: `${degreeProgress}%` }} />
            </div>
            <span className="pstat-sub">{degreeCompletedCount} / {totalModules} modules completed</span>
          </div>

          <div className="pstat-card">
            <span className="pstat-label">Saved Study Notes</span>
            <strong className="pstat-val">📝 {notes.length}</strong>
            <span className="pstat-sub">
              Last sync: {lastSyncedAt ? new Date(lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "Ready"}
            </span>
          </div>
        </div>
      </section>

      {/* =====================================================================
          2. CLEAN SETTINGS NAVIGATION TABS
          ===================================================================== */}
      <div className="settings-tabs-bar">
        <button
          type="button"
          className={`settings-tab-btn ${activeTab === "profile" ? "active" : ""}`}
          onClick={() => setActiveTab("profile")}
        >
          <span>✨</span> Profile &amp; Identity
        </button>
        <button
          type="button"
          className={`settings-tab-btn ${activeTab === "course" ? "active" : ""}`}
          onClick={() => setActiveTab("course")}
        >
          <span>🎓</span> Academic Course &amp; Track
        </button>
        <button
          type="button"
          className={`settings-tab-btn ${activeTab === "account" ? "active" : ""}`}
          onClick={() => setActiveTab("account")}
        >
          <span>☁️</span> Cloud Sync &amp; Data
        </button>
      </div>

      {/* =====================================================================
          TAB 1: PROFILE & IDENTITY EDITOR
          ===================================================================== */}
      {activeTab === "profile" && (
        <form className="settings-panel-card" onSubmit={handleSaveDetails}>
          <div className="settings-panel-head">
            <div>
              <h2>Customize Your Profile</h2>
              <p>Personalize your avatar, bio, and daily academic targets.</p>
            </div>
            <button type="submit" className="profile-action-primary">
              Save Profile Changes
            </button>
          </div>

          <div className="settings-avatar-picker">
            <label>Choose Profile Avatar</label>
            <div className="avatar-picker-grid">
              {AVATAR_OPTIONS.map((em) => (
                <button
                  key={em}
                  type="button"
                  className={`avatar-pick-btn ${avatar === em ? "selected" : ""}`}
                  onClick={() => setAvatar(em)}
                >
                  {em}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-form-grid">
            <div className="settings-field">
              <label>Display Name</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dr. Shardul Bhale"
                maxLength={80}
              />
            </div>

            <div className="settings-field">
              <label>Graduation Class Year</label>
              <input
                type="text"
                value={gradYear}
                onChange={(e) => setGradYear(e.target.value)}
                placeholder="2027"
                maxLength={10}
              />
            </div>

            <div className="settings-field">
              <label>Daily Study Goal (Minutes)</label>
              <select
                value={dailyGoalMinutes}
                onChange={(e) => setDailyGoalMinutes(Number(e.target.value))}
              >
                <option value={30}>30 min / day · Light Review</option>
                <option value={60}>60 min / day · Steady Pace</option>
                <option value={90}>90 min / day · Focused Scholar</option>
                <option value={120}>120 min / day · Exam Sprint</option>
                <option value={180}>180 min / day · Intensive Mastery</option>
              </select>
            </div>

            <div className="settings-field">
              <label>Registered Email</label>
              <input type="text" value={student.email} disabled />
            </div>
          </div>

          <div className="settings-field" style={{ marginTop: "16px" }}>
            <label>Short Bio / Study Motto</label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Write your academic focus, goal exam, or motto..."
              maxLength={240}
            />
          </div>
        </form>
      )}

      {/* =====================================================================
          TAB 2: ACADEMIC COURSE & TRACK SWITCHER (ONLY PLACE TO SWITCH COURSES!)
          ===================================================================== */}
      {activeTab === "course" && (
        <div className="settings-panel-card">
          <div className="settings-panel-head">
            <div>
              <h2>Select Your Enrolled Degree Program</h2>
              <p>
                Once selected, your Overview, Study Hub, Lab, and AI Tutor strictly show <strong>only</strong> that degree&apos;s content — keeping your workspace completely distraction-free.
              </p>
            </div>
          </div>

          <div className="settings-courses-grid">
            {degreePrograms.map((dp) => {
              const isSelected = dp.id === currentDegreeProgram.id;
              return (
                <button
                  key={dp.id}
                  type="button"
                  className={`settings-course-card theme-${dp.id} ${isSelected ? "active" : ""}`}
                  onClick={() => onSelectDegree(dp.id)}
                >
                  <div className="sc-top">
                    <span className="sc-icon">{dp.icon}</span>
                    {isSelected ? (
                      <span className="sc-active-badge">● Enrolled</span>
                    ) : (
                      <span className="sc-switch-hint">Switch →</span>
                    )}
                  </div>
                  <h3>{dp.shortName}</h3>
                  <p className="sc-full-title">{dp.title}</p>
                  <span className="sc-duration">⏱ {dp.years} Program</span>
                </button>
              );
            })}
          </div>

          {programCareers.length > 0 && (
            <div className="settings-career-box">
              <div className="settings-career-head">
                <h3>Specialization Track for {currentDegreeProgram.shortName}</h3>
                <span>Personalizes AI Tutor guidance</span>
              </div>
              <div className="settings-career-pills">
                {programCareers.map((cp) => (
                  <button
                    key={cp.id}
                    type="button"
                    className={`settings-career-pill ${cp.id === currentCareer.id ? "active" : ""}`}
                    onClick={() => {
                      onSelectCareer(cp);
                      onShowToast("info", "Track Updated", `Specialization set to ${cp.title}`);
                    }}
                  >
                    <span>{cp.icon}</span>
                    <span>{cp.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          TAB 3: CLOUD SYNC, SECURITY & DATA EXPORT
          ===================================================================== */}
      {activeTab === "account" && (
        <div className="settings-panel-card">
          <div className="settings-panel-head">
            <div>
              <h2>Account Security, Cloud Sync &amp; Backups</h2>
              <p>Manage authentication, switch scholar accounts, or export your entire learning archive.</p>
            </div>
          </div>

          <div className="settings-actions-grid">
            <button
              type="button"
              className="settings-action-tile"
              onClick={() => onOpenAuthModal("signin")}
            >
              <span className="sat-icon">🔐</span>
              <div>
                <strong>Sign In / Create Account</strong>
                <span>Authenticate with scrypt-hashed password &amp; signed JWT session</span>
              </div>
            </button>

            <button
              type="button"
              className="settings-action-tile"
              onClick={() => onOpenAuthModal("scholars")}
            >
              <span className="sat-icon">⚡</span>
              <div>
                <strong>Switch Demo Scholar</strong>
                <span>Load pre-seeded MBBS, B.Tech, LLB, or MBA scholar profiles</span>
              </div>
            </button>

            <button
              type="button"
              className="settings-action-tile"
              onClick={handleForceSync}
              disabled={isSyncing}
            >
              <span className="sat-icon">🔄</span>
              <div>
                <strong>{isSyncing ? "Syncing..." : "Force Cloud Sync"}</strong>
                <span>Push latest notes, XP &amp; completed modules to database</span>
              </div>
            </button>

            <button
              type="button"
              className="settings-action-tile"
              onClick={() => {
                exportNotesMarkdown(student, notes);
                onShowToast("success", "Notes Exported", "Markdown archive downloaded.");
              }}
            >
              <span className="sat-icon">📄</span>
              <div>
                <strong>Export Notes (Markdown)</strong>
                <span>Download all {notes.length} notes as a clean .md file</span>
              </div>
            </button>

            <button
              type="button"
              className="settings-action-tile"
              onClick={() => {
                exportUserDataJson(student, notes);
                onShowToast("success", "Backup Created", "Full JSON backup downloaded.");
              }}
            >
              <span className="sat-icon">💾</span>
              <div>
                <strong>Full Data Backup (JSON)</strong>
                <span>Export profile, XP, streak, progress &amp; notes</span>
              </div>
            </button>

            <button
              type="button"
              className="settings-action-tile danger"
              onClick={handleLogout}
            >
              <span className="sat-icon">🚪</span>
              <div>
                <strong>Sign Out</strong>
                <span>Revoke current session &amp; clear auth tokens</span>
              </div>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
