import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import "./App.css";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  DEGREE_PROGRAMS,
  CAREER_PATHS,
  SUBJECTS,
} from "./data/curriculum";
import CodeStudioLab from "./components/labs/CodeStudioLab";
import Anatomy3DLab from "./components/labs/Anatomy3DLab";
import AnatomyAtelierLab from "./components/labs/AnatomyAtelierLab";
import MootCourtLab from "./components/labs/MootCourtLab";
import FinanceLab from "./components/labs/FinanceLab";
import PsychologyLab from "./components/labs/PsychologyLab";
import AuthAccountModal from "./components/modals/AuthAccountModal";
import {
  pushCloudData,
  pullCloudData,
  getAuthHeaders,
  getAuthToken,
  getPendingDeletedNoteIds,
} from "./services/cloudSyncService";
import TopRightProfileMenu from "./components/navigation/TopRightProfileMenu";
import FloatingAIAssistant from "./components/assistant/FloatingAIAssistant";
import ToastContainer from "./components/common/ToastContainer";
import CommandPaletteModal from "./components/navigation/CommandPaletteModal";
import DailyFocusBanner from "./components/overview/DailyFocusBanner";
import ProfileSettingsPage from "./components/profile/ProfileSettingsPage";
import {
  calculateRealStreak,
  recordStudyEvent,
} from "./services/studyActivityService";

function App() {
  // Navigation State
  const [active, setActive] = useState("Overview");
  const [selectedSubjectId, setSelectedSubjectId] = useState(null);
  const [selectedStageFilter, setSelectedStageFilter] = useState("All Stages");
  const [subjectSearch, setSubjectSearch] = useState("");
  const [quizStageFilter, setQuizStageFilter] = useState("All Stages");
  const [settingsInitialTab, setSettingsInitialTab] = useState("profile");

  function openSettings(tab = "profile") {
    setSettingsInitialTab(tab);
    setActive("Settings");
    setSelectedSubjectId(null);
  }

  // Sidebar Collapse State (ChatGPT Style)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("campus-ai-sidebar-collapsed") === "true";
    } catch {
      return false;
    }
  });

  function toggleSidebar() {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("campus-ai-sidebar-collapsed", String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }

  // Toast Notification System
  const [toasts, setToasts] = useState([]);
  const toastIdRef = useRef(0);

  const showToast = useCallback((type, title, message, duration = 3800) => {
    toastIdRef.current += 1;
    const id = `toast-${toastIdRef.current}`;
    const newToast = { id, type, title, message };
    setToasts((prev) => [...prev, newToast]);

    if (duration > 0) {
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, duration);
    }
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Global Command Palette (Ctrl + K) State
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);

  // Global Keyboard Shortcuts (Ctrl+K / Cmd+K)
  useEffect(() => {
    function handleGlobalKeyDown(e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  // Active Selected Degree ID (Defaults to B.Tech)
  const [selectedDegreeId, setSelectedDegreeId] = useState(() => {
    try {
      const savedDegree = localStorage.getItem("campus-ai-selected-degree");
      if (savedDegree) return savedDegree;
      const saved = localStorage.getItem("campus-ai-student");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.degreeId) return parsed.degreeId;
        const match = DEGREE_PROGRAMS.find((dp) => dp.title === parsed.degree);
        if (match) return match.id;
      }
    } catch {
      // fallback
    }
    return "btech-cs";
  });

  // Dynamic AI Quiz State
  const [dynamicQuizzes, setDynamicQuizzes] = useState([]);
  const [quizCustomTopic, setQuizCustomTopic] = useState("");
  const [quizQuestionCount, setQuizQuestionCount] = useState(3);
  const [quizDifficulty, setQuizDifficulty] = useState("Intermediate");
  const [isGeneratingQuiz, setIsGeneratingQuiz] = useState(false);
  const [quizGenNotification, setQuizGenNotification] = useState("");

  // AI Assistant Multi-Mode State ('chat' | 'code' | 'plan')
  const [assistantMode, setAssistantMode] = useState("chat");

  // Code Explainer & Debugger State
  const [codeSnippet, setCodeSnippet] = useState(
    `def two_sum(nums, target):\n    for i in range(len(nums)):\n        for j in range(i + 1, len(nums)):\n            if nums[i] + nums[j] == target:\n                return [i, j]\n    return []`
  );
  const [codeLanguage, setCodeLanguage] = useState("python");
  const [codeAction, setCodeAction] = useState("explain");
  const [codeContext, setCodeContext] = useState("");
  const [codeAnalysisResult, setCodeAnalysisResult] = useState("");
  const [isAnalyzingCode, setIsAnalyzingCode] = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);

  // Exam Study Plan Generator State
  const [planDays, setPlanDays] = useState(7);
  const [planHoursPerDay, setPlanHoursPerDay] = useState(3);
  const [planFocusTopic, setPlanFocusTopic] = useState("");
  const [studyPlanResult, setStudyPlanResult] = useState("");
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);

  // Student Profile State (Persisted in localStorage)
  const [student, setStudent] = useState(() => {
    try {
      const saved = localStorage.getItem("campus-ai-student");
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return {
      name: "Shardul Bhale",
      email: "shardul@campus.edu",
      careerPath: "ai-engineer",
      degree: "BTech / BS (Computer Science & AI)",
      degreeId: "btech-cs",
      gradYear: "2027",
      completedModules: [],
      quizScore: 0,
      streakDays: 0,
      studyActivityLog: {},
      avatar: "👨‍💻",
    };
  });

  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [profileForm, setProfileForm] = useState(student);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isFloatingAssistantOpen, setIsFloatingAssistantOpen] = useState(false);
  const [syncStatus, setSyncStatus] = useState("synced"); // "synced" | "syncing" | "offline"
  const [lastSyncedAt, setLastSyncedAt] = useState(() => {
    try {
      return localStorage.getItem("campus-ai-last-sync") || new Date().toISOString();
    } catch {
      return new Date().toISOString();
    }
  });

  // Smart Notes State (Persisted in localStorage) — declared before sync helpers
  const [notes, setNotes] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("campus-ai-notes") || "[]");
    } catch {
      return [];
    }
  });

  function saveStudent(updated) {
    setStudent(updated);
    localStorage.setItem("campus-ai-student", JSON.stringify(updated));
  }

  function handleAccountUpdate(updatedStudent, updatedNotes, syncedTime) {
    if (updatedStudent) {
      saveStudent(updatedStudent);
      if (updatedStudent.degreeId) {
        setSelectedDegreeId(updatedStudent.degreeId);
        try {
          localStorage.setItem("campus-ai-selected-degree", updatedStudent.degreeId);
        } catch {
          // ignore
        }
      }
    }
    if (updatedNotes) {
      saveNotes(updatedNotes);
    }
    if (syncedTime) {
      setLastSyncedAt(syncedTime);
    }
    setSyncStatus("synced");
  }

  const triggerBackgroundSync = useCallback((studentToSync = student, notesToSync = notes, deletedNoteIds = []) => {
    setSyncStatus("syncing");
    pushCloudData(studentToSync.email, studentToSync, notesToSync, deletedNoteIds)
      .then((res) => {
        if (res && res.syncedAt) {
          setLastSyncedAt(res.syncedAt);
        }
        setSyncStatus(res && res.cloud ? "synced" : "offline");
      })
      .catch(() => {
        setSyncStatus("offline");
      });
  }, [student, notes]);

  // Restore latest cloud state once on mount when authenticated + auto-flush queued deletes on reconnect
  const didRestoreCloudRef = useRef(false);
  useEffect(() => {
    if (didRestoreCloudRef.current) return;
    didRestoreCloudRef.current = true;
    if (!getAuthToken() || !student.email) return;

    pullCloudData(student.email).then((res) => {
      if (res && res.status === "synced" && res.data?.student) {
        const remote = res.data.student;
        const mergedLog = {
          ...(remote.studyActivityLog || {}),
          ...(student.studyActivityLog || {}),
        };
        const mergedStudent = {
          ...student,
          ...remote,
          studyActivityLog: mergedLog,
          streakDays: calculateRealStreak(mergedLog),
        };
        setStudent(mergedStudent);
        try {
          localStorage.setItem("campus-ai-student", JSON.stringify(mergedStudent));
        } catch {
          // ignore
        }
        if (Array.isArray(res.data.notes) && getPendingDeletedNoteIds().length === 0 && res.data.notes.length >= notes.length) {
          setNotes(res.data.notes);
          try {
            localStorage.setItem("campus-ai-notes", JSON.stringify(res.data.notes));
          } catch {
            // ignore
          }
        }
        if (res.syncedAt) setLastSyncedAt(res.syncedAt);
        setSyncStatus("synced");
      }
    });
  }, [student, notes]);

  useEffect(() => {
    function handleOnline() {
      if (getAuthToken() && student.email) {
        triggerBackgroundSync(student, notes);
      }
    }
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [student, notes, triggerBackgroundSync]);

  // Active Degree Program Object (100% matched to selected degree)
  const currentDegreeProgram = useMemo(() => {
    return (
      DEGREE_PROGRAMS.find((dp) => dp.id === selectedDegreeId) ||
      DEGREE_PROGRAMS.find((dp) => dp.id === "btech-cs") ||
      DEGREE_PROGRAMS[0]
    );
  }, [selectedDegreeId]);

  // Active Career Path Object (constrained to active degree)
  const currentCareer = useMemo(() => {
    return (
      CAREER_PATHS.find(
        (cp) => cp.id === student.careerPath && cp.degreeId === currentDegreeProgram.id
      ) ||
      CAREER_PATHS.find((cp) => cp.degreeId === currentDegreeProgram.id) ||
      CAREER_PATHS[0]
    );
  }, [student.careerPath, currentDegreeProgram]);

  // Subjects belonging EXCLUSIVELY to the selected Degree
  const degreeSubjects = useMemo(() => {
    return SUBJECTS.filter((s) => s.degreeId === currentDegreeProgram.id);
  }, [currentDegreeProgram.id]);

  // All Module IDs in this Degree
  const degreeModuleIds = useMemo(() => {
    return degreeSubjects.flatMap((s) => s.modules.map((m) => m.id));
  }, [degreeSubjects]);

  // Completed Modules Count in this Degree
  const degreeCompletedCount = useMemo(() => {
    return degreeModuleIds.filter((id) =>
      student.completedModules.includes(id)
    ).length;
  }, [degreeModuleIds, student.completedModules]);

  // Overall Degree Progress Percentage
  const degreeProgress = useMemo(() => {
    if (degreeModuleIds.length === 0) return 0;
    return Math.round((degreeCompletedCount / degreeModuleIds.length) * 100);
  }, [degreeCompletedCount, degreeModuleIds]);

  // Overview Course & Study Material Explorer State
  const [overviewSubjectId, setOverviewSubjectId] = useState(null);
  const [overviewActiveTab, setOverviewActiveTab] = useState("modules");
  const [overviewStageFilter, setOverviewStageFilter] = useState("All Stages");

  const currentOverviewSubject = useMemo(() => {
    if (!overviewSubjectId) return null;
    return degreeSubjects.find((s) => s.id === overviewSubjectId) || null;
  }, [degreeSubjects, overviewSubjectId]);

  const overviewFilteredSubjects = useMemo(() => {
    return degreeSubjects.filter((s) => {
      if (overviewStageFilter && overviewStageFilter !== "All Stages") {
        return s.stage === overviewStageFilter;
      }
      return true;
    });
  }, [degreeSubjects, overviewStageFilter]);

  // Dynamic Specialized Experiential Lab Configuration matching active degree
  const activeLabConfig = useMemo(() => {
    switch (selectedDegreeId) {
      case "btech-cs":
        return {
          id: "Specialized Lab",
          navName: "Code Studio",
          icon: "💻",
          title: "B.Tech Algorithmic Code Studio",
          tagline: "Live Compiler, LeetCode Challenges & Interactive Algorithm Visualizer",
        };
      case "mbbs":
        return {
          id: "Specialized Lab",
          navName: "3D Anatomy Lab",
          icon: "🧬",
          title: "MBBS 3D Human Anatomy Atlas",
          tagline: "Interactive 3D Body Explorer with Bones, Muscles, Organs & USMLE Pathology",
        };
      case "llb":
        return {
          id: "Specialized Lab",
          navName: "Moot Court Arena",
          icon: "⚖️",
          title: "LLB Appellate Moot Court Arena",
          tagline: "Constitutional & Criminal Mock Trial Simulator with Socratic Bench Grilling",
        };
      case "mba":
        return {
          id: "Specialized Lab",
          navName: "Finance & DCF Lab",
          icon: "📈",
          title: "MBA Financial Valuation Simulator",
          tagline: "Interactive DCF Modeler, WACC Sensitivity & Executive Buy/Sell Engine",
        };
      case "psychology":
        return {
          id: "Specialized Lab",
          navName: "DSM-5 Case Lab",
          icon: "🧠",
          title: "Psychology Clinical Consultation Lab",
          tagline: "DSM-5 Differential Diagnosis & CBT Cognitive Restructuring Simulator",
        };
      default:
        return {
          id: "Specialized Lab",
          navName: "Specialized Lab",
          icon: "🔬",
          title: "Interactive Academic Simulator",
          tagline: "Experiential Discipline Lab",
        };
    }
  }, [selectedDegreeId]);

  // Switch Course/Degree Handler — Updates entire app instantly
  function handleSelectDegree(degreeId) {
    setSelectedDegreeId(degreeId);
    localStorage.setItem("campus-ai-selected-degree", degreeId);
    const prog = DEGREE_PROGRAMS.find((p) => p.id === degreeId);
    if (!prog) return;
    const defaultCareer =
      CAREER_PATHS.find((cp) => cp.id === prog.defaultCareer) ||
      CAREER_PATHS.find((cp) => cp.degreeId === degreeId) ||
      CAREER_PATHS[0];
    const updated = {
      ...student,
      degreeId: prog.id,
      degree: prog.title,
      careerPath: defaultCareer.id,
      avatar: prog.icon,
    };
    saveStudent(updated);
    setSelectedSubjectId(null);
    setOverviewSubjectId(null);
    setSelectedStageFilter("All Stages");
    setOverviewStageFilter("All Stages");
    setQuizStageFilter("All Stages");
    setSubjectSearch("");
    setDynamicQuizzes([]);
    showToast("info", "Curriculum Switched", `Active degree set to ${prog.shortName}`);
  }

  function selectCareerTrack(track) {
    const matchingProg = DEGREE_PROGRAMS.find((dp) => dp.id === track.degreeId);
    const updated = {
      ...student,
      careerPath: track.id,
      degreeId: matchingProg ? matchingProg.id : student.degreeId,
      degree: matchingProg ? matchingProg.title : student.degree,
      avatar: track.icon,
    };
    saveStudent(updated);
  }

  // Filtered Subjects for Study Hub — STRICTLY isolated to the active Degree
  const filteredSubjects = useMemo(() => {
    return degreeSubjects.filter((s) => {
      // 1. Stage Filter
      if (selectedStageFilter && selectedStageFilter !== "All Stages") {
        if (s.stage !== selectedStageFilter) {
          return false;
        }
      }

      // 2. Search Query
      if (subjectSearch.trim()) {
        const q = subjectSearch.toLowerCase().trim();
        const matchesTitle = s.title.toLowerCase().includes(q);
        const matchesDesc = s.description.toLowerCase().includes(q);
        const matchesCategory = s.category.toLowerCase().includes(q);
        const matchesStage = s.stage && s.stage.toLowerCase().includes(q);
        const matchesModules = s.modules.some(
          (m) =>
            m.title.toLowerCase().includes(q) ||
            m.summary.toLowerCase().includes(q) ||
            (m.keyConcepts && m.keyConcepts.some((kc) => kc.toLowerCase().includes(q)))
        );
        if (
          !matchesTitle &&
          !matchesDesc &&
          !matchesCategory &&
          !matchesStage &&
          !matchesModules
        ) {
          return false;
        }
      }

      return true;
    });
  }, [degreeSubjects, selectedStageFilter, subjectSearch]);

  // Filtered Quiz Questions for Quiz Lab — STRICTLY isolated to active Degree
  const filteredQuizQuestions = useMemo(() => {
    let list = degreeSubjects;
    if (quizStageFilter && quizStageFilter !== "All Stages") {
      list = degreeSubjects.filter((s) => s.stage === quizStageFilter);
    }
    return list.flatMap((s) =>
      s.quiz.map((q, idx) => ({
        ...q,
        subjectTitle: s.title,
        subjectCategory: s.category,
        subjectStage: s.stage,
        sId: s.id,
        qIdx: idx,
      }))
    );
  }, [degreeSubjects, quizStageFilter]);

  // Combined Quiz Questions in Quiz Lab: AI-generated questions prepended first
  const displayedQuizQuestions = useMemo(() => {
    return [...dynamicQuizzes, ...filteredQuizQuestions];
  }, [dynamicQuizzes, filteredQuizQuestions]);

  // Always derive displayed streak from the REAL calendar activity log
  const realStreakDays = calculateRealStreak(student.studyActivityLog);

  // Toggle Module Completion
  function toggleModuleCompletion(moduleId) {
    const isDone = student.completedModules.includes(moduleId);
    const updatedModules = isDone
      ? student.completedModules.filter((id) => id !== moduleId)
      : [...student.completedModules, moduleId];

    const updatedStudent = isDone
      ? {
          ...student,
          completedModules: updatedModules,
          quizScore: Math.max(0, (Number(student.quizScore) || 0) - 25),
          streakDays: calculateRealStreak(student.studyActivityLog),
        }
      : recordStudyEvent(
          { ...student, completedModules: updatedModules },
          "module",
          25
        );
    saveStudent(updatedStudent);
    triggerBackgroundSync(updatedStudent, notes);
    if (!isDone) {
      showToast("xp", "Module Completed (+25 XP)", "Today's streak & syllabus progress updated!");
    } else {
      showToast("info", "Module Incomplete", "Module marked as incomplete.");
    }
  }

  // Active Subject Object
  const currentSubject = useMemo(() => {
    return SUBJECTS.find((s) => s.id === selectedSubjectId) || null;
  }, [selectedSubjectId]);

  // Subject Tab within Detail View
  const [subjectActiveTab, setSubjectActiveTab] = useState("modules"); // 'modules' | 'quiz'

  // Quiz Answer Tracking State: { [questionId]: optionIndex }
  const [quizAnswers, setQuizAnswers] = useState({});

  function handleSelectQuizAnswer(qKey, chosenIndex, correctIndex) {
    if (quizAnswers[qKey] !== undefined) return; // already answered
    setQuizAnswers((prev) => ({ ...prev, [qKey]: chosenIndex }));

    const isCorrect = chosenIndex === correctIndex;
    const updated = recordStudyEvent(student, "quiz", isCorrect ? 50 : 0);
    saveStudent(updated);
    triggerBackgroundSync(updated, notes);
    if (isCorrect) {
      showToast("xp", "Correct (+50 XP)!", "Today's streak & XP updated live!");
    }
  }

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState("All Subjects");

  const [isNoteEditorOpen, setIsNoteEditorOpen] = useState(false);
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteSubject, setNoteSubject] = useState("Medicine & Surgery");
  const [noteContent, setNoteContent] = useState("");
  const [showMarkdownPreview, setShowMarkdownPreview] = useState(false);

  function saveNotes(updatedNotes) {
    setNotes(updatedNotes);
    localStorage.setItem("campus-ai-notes", JSON.stringify(updatedNotes));
  }

  function openNewNoteEditor(initialSubject = "Medicine & Surgery", initialTitle = "") {
    setEditingNoteId(null);
    setNoteTitle(initialTitle);
    setNoteSubject(initialSubject);
    setNoteContent("");
    setShowMarkdownPreview(false);
    setIsNoteEditorOpen(true);
  }

  function openEditNoteEditor(note) {
    setEditingNoteId(note.id);
    setNoteTitle(note.title);
    setNoteSubject(note.subject || "Other");
    setNoteContent(note.content);
    setShowMarkdownPreview(false);
    setIsNoteEditorOpen(true);
  }

  function handleSaveNote() {
    if (!noteTitle.trim() || !noteContent.trim()) {
      showToast("error", "Note Details Missing", "Please provide both a note title and content.");
      return;
    }

    const now = new Date().toISOString();
    let updatedNotes;

    if (editingNoteId !== null) {
      updatedNotes = notes.map((note) =>
        note.id === editingNoteId
          ? {
              ...note,
              title: noteTitle.trim(),
              subject: noteSubject,
              content: noteContent,
              updatedAt: now,
            }
          : note
      );
    } else {
      updatedNotes = [
        {
          id: `note-${now}`,
          title: noteTitle.trim(),
          subject: noteSubject,
          content: noteContent,
          pinned: false,
          createdAt: now,
          updatedAt: now,
        },
        ...notes,
      ];
    }

    saveNotes(updatedNotes);
    const updatedStudent = editingNoteId === null ? recordStudyEvent(student, "note", 10) : student;
    if (editingNoteId === null) saveStudent(updatedStudent);
    triggerBackgroundSync(updatedStudent, updatedNotes);
    setIsNoteEditorOpen(false);
    showToast(
      "success",
      editingNoteId !== null ? "Note Updated" : "Note Created (+10 XP)",
      `"${noteTitle.trim()}" saved & logged in today's study progress.`
    );
  }

  function togglePinNote(noteId) {
    const updated = notes.map((item) =>
      item.id === noteId ? { ...item, pinned: !item.pinned } : item
    );
    saveNotes(updated);
    triggerBackgroundSync(student, updated);
  }

  function handleDeleteNote(noteId) {
    if (!window.confirm("Delete this study note?")) return;
    const updated = notes.filter((item) => item.id !== noteId);
    saveNotes(updated);
    triggerBackgroundSync(student, updated, [noteId]);
  }

  const filteredNotes = notes
    .filter((note) => {
      const matchesSubject =
        selectedSubjectFilter === "All Subjects" ||
        note.subject === selectedSubjectFilter;
      const q = searchQuery.toLowerCase().trim();
      const matchesSearch =
        !q ||
        (note.title && note.title.toLowerCase().includes(q)) ||
        (note.content && note.content.toLowerCase().includes(q)) ||
        (note.subject && note.subject.toLowerCase().includes(q));
      return matchesSubject && matchesSearch;
    })
    .slice()
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));

  // AI Assistant Chat State
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: `Hello **${student.name}**! I am your dedicated **Campus AI Study Partner**. Whether you are studying for your **${currentCareer.title}**, mastering clinical medicine cases, dissecting constitutional statutes, analyzing corporate balance sheets, or architecting neural networks, I am ready to help. What concept are we tackling today?`,
    },
  ]);
  const [loading, setLoading] = useState(false);
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function sendMessage(text = question) {
    const userQuestion = text.trim();
    if (!userQuestion || loading) return;

    setIsFloatingAssistantOpen(true);
    setQuestion("");

    setMessages((prev) => [
      ...prev,
      { role: "user", text: userQuestion },
    ]);

    setLoading(true);

    try {
      let response;
      const payload = {
        question: userQuestion,
        degree: currentDegreeProgram.title,
        degreeId: currentDegreeProgram.id,
        career: currentCareer.title,
        discipline: currentCareer.discipline,
      };

      try {
        response = await fetch("/api/chat", {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify(payload),
        });
      } catch {
        // Fallback to /chat endpoint
        response = await fetch("/chat", {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify(payload),
        });
      }

      if (!response.ok) {
        throw new Error("HTTP error " + response.status);
      }

      const data = await response.json();
      if (data.error) throw new Error(data.error);

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.answer || "Here is what I found for you.",
        },
      ]);
      const updatedStudent = recordStudyEvent(student, "ai", 5);
      saveStudent(updatedStudent);
      triggerBackgroundSync(updatedStudent, notes);
    } catch {
      // Intelligent Contextual Academic Fallback for all disciplines
      const fallbackAnswer = generateStudyFallback(
        userQuestion,
        currentCareer.title,
        currentCareer.discipline
      );
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: fallbackAnswer,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function generateStudyFallback(q, careerName, discipline) {
    const qLower = q.toLowerCase();

    // Engineering & B.Tech CS Specific
    if (discipline.includes("Engineering") || discipline.includes("AI") || careerName.toLowerCase().includes("engineer")) {
      return `### 👨‍💻 High-Yield Computer Science & Engineering Analysis (${careerName})\n\nRegarding: **"${q}"**\n\n1. **Core Architectural Principles & Mechanisms**:\n   - Deconstruct the algorithmic primitives, data structures, and memory access patterns.\n   - Consider asymptotic trade-offs: Time Complexity vs Space Complexity (e.g., $O(1)$ auxiliary vs $O(N)$).\n2. **Engineering Best Practices & Scalability**:\n   - Handle edge cases, concurrency hazards, and distributed state.\n   - Apply clean modular separation of concerns and robust error handling.\n3. **Practical Exam & Technical Interview Tip**:\n   - Review the corresponding module in **Study Hub > B.Tech** and solidify your recall with an interactive practice quiz!`;
    }

    // Medicine / MBBS Specific
    if (discipline.includes("Medicine") || qLower.includes("ecg") || qLower.includes("cardiac") || qLower.includes("pharmacology") || qLower.includes("necrosis")) {
      return `### 🩺 High-Yield Clinical Analysis (${careerName})\n\nRegarding: **"${q}"**\n\n1. **Core Pathophysiology & Mechanisms**: \n   - Focus on anatomical landmarks, physiological autoregulation, and enzymatic pathways.\n   - Correlate diagnostic test indicators (e.g., elevated troponins, leukocytosis, anion gap deviations).\n2. **Differential Diagnosis & Clinical Presentation**:\n   - Rule out life-threatening presentations first.\n   - Analyze acute vs chronic symptom evolution and targeted pharmacotherapy.\n3. **Exam & Ward Rounds Tip**:\n   - Review the associated module under **Study Hub > Medicine** and test yourself with our clinical scenario quizzes!`;
    }

    // Law / LLB Specific
    if (discipline.includes("Law") || qLower.includes("court") || qLower.includes("contract") || qLower.includes("constitutional") || qLower.includes("writ")) {
      return `### ⚖️ Jurisprudential & Case Law Analysis (${careerName})\n\nRegarding: **"${q}"**\n\n1. **Statutory Framework & Legal Issues**:\n   - Identify the primary constitutional articles or legislative provisions governing this dispute.\n2. **IRAC Method (Issue, Rule, Application, Conclusion)**:\n   - **Issue**: What is the threshold legal conflict?\n   - **Rule**: Apply prevailing judicial precedents, ratio decidendi, and constitutional doctrines.\n   - **Application**: Balance competing equities, burden of proof standards, and procedural safeguards.\n3. **Advocacy Practice**:\n   - Save key case citations in **My Notes** under the Law domain for quick reference during mock trials and moot court preparation!`;
    }

    // Business / MBA Specific
    if (discipline.includes("Business") || qLower.includes("valuation") || qLower.includes("dcf") || qLower.includes("accounting") || qLower.includes("wacc")) {
      return `### 📈 Strategic & Financial Executive Briefing (${careerName})\n\nRegarding: **"${q}"**\n\n1. **Fundamental Valuation Framework**:\n   - Evaluate enterprise value, cash flow yield, cost of capital (WACC), and margin sensitivity.\n2. **Strategic Moats & Market Dynamics**:\n   - Assess competitive differentiation, pricing power, and customer retention unit economics (LTV:CAC).\n3. **Executive Action**:\n   - Link this concept with our **Business & Finance** modules in the Study Hub!`;
    }

    // Engineering & General Academic
    return `### 💡 Campus AI Academic Tutor (${careerName})\n\nRegarding **"${q}"**:\n\n- **First Principles**: Deconstruct the problem into fundamental definitions, core assumptions, and system constraints.\n- **Academic Mastery**: In **${careerName}**, examiners and technical interviewers look for structured reasoning, precise terminology, and practical real-world application.\n- **Recommended Next Step**: Head to **Study Hub** to check off this module and solidify your recall with an interactive quiz!`;
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    sendMessage();
  }

  function openPage(page, subjectId = null) {
    setActive(page);
    if (subjectId) {
      setSelectedSubjectId(subjectId);
      setSubjectActiveTab("modules");
    } else {
      setSelectedSubjectId(null);
    }
  }

  function openSubjectDetail(subjectId) {
    setSelectedSubjectId(subjectId);
    setSubjectActiveTab("modules");
    setActive("Study Hub");
  }

  // Contextual AI Prompt Suggestions based on Discipline
  const contextualPrompts = useMemo(() => {
    if (currentCareer.discipline.includes("Medicine")) {
      return [
        "Explain Wiggers Diagram and cardiac cycle pressures step by step",
        "Mechanism of action: ACE Inhibitors vs ARBs and dry cough",
        "Algorithmic approach to reading an emergency 12-lead ECG",
        "Differential diagnosis for high anion gap metabolic acidosis",
      ];
    }
    if (currentCareer.discipline.includes("Law")) {
      return [
        "Explain the Doctrine of Basic Structure with landmark precedents",
        "Compare the 5 Constitutional prerogative writs with legal scenarios",
        "Draft an ironclad Liquidated Damages clause for commercial contracts",
        "Distinguish between Mens Rea standards: Intention vs Recklessness",
      ];
    }
    if (currentCareer.discipline.includes("Business")) {
      return [
        "Walk me through DCF valuation and WACC computation step by step",
        "How a $10 increase in depreciation impacts the 3 financial statements",
        "Explain the 4 economic moats (Network effects, Switching costs, Scale, Brands)",
        "Key unit economics: LTV, CAC, payback period, and churn benchmarks",
      ];
    }
    if (currentCareer.discipline.includes("Psychology")) {
      return [
        "Explain Beck's Cognitive Triad and cognitive restructuring in CBT",
        "Cellular mechanism of Long-Term Potentiation (LTP) in memory encoding",
        "DSM-5 diagnostic criteria for Major Depressive Disorder vs Bipolar I/II",
        "Working memory limits: Baddeley's multi-component model",
      ];
    }
    return [
      `Give me a 30-day study plan for ${currentCareer.title}`,
      "Explain Python generators vs list comprehensions with memory benchmarks",
      "How does backpropagation work in deep neural networks?",
      "Explain the CAP theorem with distributed database tradeoffs",
    ];
  }, [currentCareer]);

  // Preset Templates for Code Explainer
  const CODE_TEMPLATES = [
    {
      label: "Two Sum (O(n²) Brute Force)",
      lang: "python",
      code: `def two_sum(nums, target):\n    for i in range(len(nums)):\n        for j in range(i + 1, len(nums)):\n            if nums[i] + nums[j] == target:\n                return [i, j]\n    return []`,
    },
    {
      label: "Binary Search Tree Search",
      lang: "python",
      code: `class TreeNode:\n    def __init__(self, val=0, left=None, right=None):\n        self.val = val\n        self.left = left\n        self.right = right\n\ndef search_bst(root, target):\n    if not root or root.val == target:\n        return root\n    if target < root.val:\n        return search_bst(root.left, target)\n    return search_bst(root.right, target)`,
    },
    {
      label: "LRU Cache (Dict + Doubly Linked List)",
      lang: "python",
      code: `class LRUCache:\n    def __init__(self, capacity: int):\n        self.cap = capacity\n        self.cache = {}\n\n    def get(self, key: int) -> int:\n        if key not in self.cache:\n            return -1\n        val = self.cache.pop(key)\n        self.cache[key] = val\n        return val\n\n    def put(self, key: int, value: int) -> None:\n        if key in self.cache:\n            self.cache.pop(key)\n        elif len(self.cache) >= self.cap:\n            del self.cache[next(iter(self.cache))]\n        self.cache[key] = value`,
    },
    {
      label: "SQL Recursive CTE (Org Hierarchy)",
      lang: "sql",
      code: `WITH RECURSIVE OrgHierarchy AS (\n    SELECT employee_id, manager_id, employee_name, 1 AS level\n    FROM employees\n    WHERE manager_id IS NULL\n    UNION ALL\n    SELECT e.employee_id, e.manager_id, e.employee_name, o.level + 1\n    FROM employees e\n    INNER JOIN OrgHierarchy o ON e.manager_id = o.employee_id\n)\nSELECT * FROM OrgHierarchy ORDER BY level;`,
    },
  ];

  // Course-specific Topic Chips for AI Quiz Generator
  const courseQuizChips = useMemo(() => {
    if (selectedDegreeId === "btech-cs") {
      return [
        "Data Structures & Algorithms",
        "Operating Systems & Concurrency",
        "Database Management & SQL",
        "Computer Networks (TCP/IP)",
        "Docker & Kubernetes",
        "React & Modern Web Architecture",
        "System Design & Scalability",
      ];
    }
    if (selectedDegreeId === "mbbs") {
      return [
        "Cardiovascular Pathophysiology",
        "Neuroanatomy & Cranial Nerves",
        "Pharmacology & Drug Receptors",
        "Emergency ECG Interpretation",
        "Renal Clearance & Acid-Base",
      ];
    }
    if (selectedDegreeId === "llb") {
      return [
        "Constitutional Law & Writs",
        "Criminal Law & Mens Rea",
        "Contract Law & Liquidated Damages",
        "Intellectual Property Rights",
      ];
    }
    if (selectedDegreeId === "mba") {
      return [
        "DCF & Enterprise Valuation",
        "Financial Statement Analysis",
        "Unit Economics (LTV:CAC)",
        "Supply Chain & Operations",
      ];
    }
    return [
      "Foundational Principles",
      "Core Case Studies",
      "Methodology & Research",
      "Advanced Practical Application",
    ];
  }, [selectedDegreeId]);

  // Handler: Analyze Code with Gemini 3.5 Endpoint
  async function handleAnalyzeCode() {
    if (!codeSnippet.trim() || isAnalyzingCode) return;
    setIsAnalyzingCode(true);
    setCodeAnalysisResult("");

    const payload = {
      code: codeSnippet,
      language: codeLanguage,
      action: codeAction,
      context: codeContext,
    };

    try {
      let response;
      try {
        response = await fetch("/api/code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch {
        response = await fetch("/code", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      if (!response.ok) throw new Error("HTTP error " + response.status);
      const data = await response.json();
      if (data.error) throw new Error(data.error);

      setCodeAnalysisResult(data.analysis || "Code analysis completed.");
    } catch {
      // Academic Fallback
      setCodeAnalysisResult(
        `### 🔍 Computer Science & B.Tech Code Analysis\n\n**Language**: \`${codeLanguage}\` | **Action**: \`${codeAction}\`\n\n#### ⏱ Asymptotic Complexity (Big-O)\n- **Time Complexity**: $\\mathcal{O}(n^2)$ worst-case brute-force pair iteration.\n- **Space Complexity**: $\\mathcal{O}(1)$ auxiliary memory.\n\n#### ⚠️ Critical Observations\n- The nested iteration checks redundant duplicate indices when $i = j$.\n- For large scale inputs ($n > 10^5$), an $\\mathcal{O}(n^2)$ algorithm will exceed the typical 1.0s CPU time limit.\n\n#### 🚀 Optimized Production Solution (Hash Map Approach)\n\`\`\`${codeLanguage}\n# Optimized Linear-Time Implementation O(n)\ndef two_sum_optimized(nums, target):\n    lookup = {}\n    for i, num in enumerate(nums):\n        diff = target - num\n        if diff in lookup:\n            return [lookup[diff], i]\n        lookup[num] = i\n    return []\n\`\`\`\n\n#### 💡 Engineering Takeaway\nTrading $\\mathcal{O}(n)$ auxiliary hash memory reduces runtime from quadratic $\\mathcal{O}(n^2)$ to linear $\\mathcal{O}(n)$.`
      );
    } finally {
      setIsAnalyzingCode(false);
    }
  }

  // Handler: Generate Exam Study Timetable
  async function handleGeneratePlan() {
    if (isGeneratingPlan) return;
    setIsGeneratingPlan(true);
    setStudyPlanResult("");

    const payload = {
      degree: currentDegreeProgram.title,
      days: planDays,
      hoursPerDay: planHoursPerDay,
      focusTopic: planFocusTopic || currentCareer.title,
    };

    try {
      let response;
      try {
        response = await fetch("/api/studyplan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch {
        response = await fetch("/studyplan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      if (!response.ok) throw new Error("HTTP error " + response.status);
      const data = await response.json();
      if (data.error) throw new Error(data.error);

      setStudyPlanResult(data.plan || "Study plan generated.");
    } catch {
      // Structured fallback plan
      setStudyPlanResult(
        `### 🎯 ${planDays}-Day Exam Sprint for ${currentDegreeProgram.shortName}\n\n**Focus Area**: ${planFocusTopic || currentCareer.title} | **Pacing**: ${planHoursPerDay} hrs/day\n\n---\n\n#### 📅 Daily Schedule\n- **Day 1: Core Fundamentals & Primitives**\n  - *Morning (1.5h)*: Mathematical proofs, formal definitions, and asymptotic constraints.\n  - *Afternoon (1.5h)*: Solve 3 foundational practice problems from Study Hub.\n  - *Evening Recall (30m)*: Active recall quiz & formula flashcards.\n- **Day 2: Data Structures & System Architecture**\n  - *Morning (1.5h)*: Memory layout, cache locality, and algorithmic tradeoffs.\n  - *Afternoon (1.5h)*: Implement baseline models and edge case benchmarks.\n- **Day 3-5: Deep Dive & Problem Sets**\n  - *Dedicated Focus*: Intensive problem solving under exam time constraints.\n- **Day 6-7: Mock Assessment & Spaced Repetition**\n  - *Simulation*: Take timed Quiz Lab assessments; review weak points.`
      );
    } finally {
      setIsGeneratingPlan(false);
    }
  }

  // Handler: Generate Dynamic AI Quiz
  async function handleGenerateQuiz(customTopicParam) {
    const topicToUse =
      (typeof customTopicParam === "string" ? customTopicParam : quizCustomTopic).trim() ||
      currentCareer.title;
    if (isGeneratingQuiz) return;
    setIsGeneratingQuiz(true);
    setQuizGenNotification("");

    const payload = {
      topic: topicToUse,
      degree: currentDegreeProgram.title,
      degreeId: currentDegreeProgram.id,
      count: quizQuestionCount,
      difficulty: quizDifficulty,
    };

    try {
      let response;
      try {
        response = await fetch("/api/quiz", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } catch {
        response = await fetch("/quiz", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      if (!response.ok) throw new Error("HTTP error " + response.status);
      const data = await response.json();
      const questions = data.questions || [];

      if (questions.length === 0) {
        throw new Error("No questions returned");
      }

      const formatted = questions.map((q, idx) => ({
        question: q.question,
        options: q.options,
        correctIndex: q.correctIndex,
        explanation: q.explanation,
        subjectTitle: `AI Assessment: ${topicToUse}`,
        subjectCategory: currentDegreeProgram.shortName,
        subjectStage: `AI Generated (${quizDifficulty})`,
        sId: `dynamic-${Date.now()}`,
        qIdx: idx,
        isDynamic: true,
      }));

      setDynamicQuizzes((prev) => [...formatted, ...prev]);
      setQuizGenNotification(`✨ Successfully generated ${formatted.length} questions on "${topicToUse}"!`);
      setTimeout(() => setQuizGenNotification(""), 4000);
    } catch {
      // Fallback questions
      const fallbackQuestions = [
        {
          question: `In ${currentDegreeProgram.shortName} covering "${topicToUse}", what is the primary architectural or theoretical principle governing optimal performance?`,
          options: [
            "Minimizing asymptotic complexity and eliminating redundant resource contention",
            "Increasing redundant memory allocations without profiling",
            "Disregarding edge case validation and boundary invariants",
            "Executing sequential linear scans when indexed structures are available",
          ],
          correctIndex: 0,
          explanation: `In ${currentDegreeProgram.shortName}, optimizing performance demands minimizing asymptotic complexity and eliminating contention. Redundant scans and memory leaks degrade system invariants.`,
          subjectTitle: `AI Assessment: ${topicToUse}`,
          subjectCategory: currentDegreeProgram.shortName,
          subjectStage: `AI Generated (${quizDifficulty})`,
          sId: `dynamic-${Date.now()}`,
          qIdx: 0,
          isDynamic: true,
        },
        {
          question: `When analyzing failure modes in "${topicToUse}", which diagnostic practice provides the most reliable verification?`,
          options: [
            "Comprehensive unit testing, boundary analysis, and structural invariant checks",
            "Suppressing stack traces and bypassing error handlers",
            "Assuming network and memory calls never timeout or throw exceptions",
            "Relying solely on console logs without automated assertions",
          ],
          correctIndex: 0,
          explanation: "Rigorous testing with boundary analysis and invariant validation is the gold standard in modern engineering and scientific curricula.",
          subjectTitle: `AI Assessment: ${topicToUse}`,
          subjectCategory: currentDegreeProgram.shortName,
          subjectStage: `AI Generated (${quizDifficulty})`,
          sId: `dynamic-${Date.now()}`,
          qIdx: 1,
          isDynamic: true,
        },
      ];
      setDynamicQuizzes((prev) => [...fallbackQuestions, ...prev]);
      setQuizGenNotification(`✨ Generated ${fallbackQuestions.length} practice questions on "${topicToUse}".`);
      setTimeout(() => setQuizGenNotification(""), 4000);
    } finally {
      setIsGeneratingQuiz(false);
    }
  }

  // Helper: Save Analysis / Timetable directly to My Notes
  function saveContentToNotes(title, content, subject = currentDegreeProgram.shortName) {
    const now = new Date().toISOString();
    const newNote = {
      id: `note-${now}`,
      title: title.trim(),
      subject: subject,
      content: content.trim(),
      pinned: true,
      createdAt: now,
      updatedAt: now,
    };
    const updatedNotes = [newNote, ...notes];
    saveNotes(updatedNotes);
    const updatedStudent = recordStudyEvent(student, "note", 10);
    saveStudent(updatedStudent);
    triggerBackgroundSync(updatedStudent, updatedNotes);
    showToast("success", "Saved to Notebook (+10 XP)", `"${title}" saved & logged in today's progress.`);
  }

  return (
    <div className={`app-shell ${isSidebarCollapsed ? "sidebar-collapsed" : ""}`}>
      {/* THIN EDGE STRIP (VISIBLE WHEN SIDEBAR IS COLLAPSED - EXACTLY LIKE CHATGPT) */}
      {isSidebarCollapsed && (
        <aside
          className="sidebar-edge-rail"
          onClick={toggleSidebar}
          title="Open Sidebar (Click to expand)"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === "Enter" && toggleSidebar()}
          aria-label="Expand Sidebar"
        >
          <div className="edge-rail-line" />
          <button
            type="button"
            className="edge-rail-toggle-btn"
            onClick={(e) => {
              e.stopPropagation();
              toggleSidebar();
            }}
            title="Open Sidebar"
            aria-label="Open Sidebar"
          >
            <span className="edge-chevron">›</span>
          </button>
          <div className="edge-rail-hover-pill">
            <span className="edge-pill-icon">◨</span>
            <span className="edge-pill-text">Open Sidebar</span>
          </div>
        </aside>
      )}

      {/* SIDEBAR NAVIGATION */}
      <aside className={`sidebar ${isSidebarCollapsed ? "collapsed" : ""}`}>
        <div className="brand">
          <div className="brand-symbol">c.</div>
          <div className="brand-title-wrap">
            <h2>
              campus<span>ai</span>
            </h2>
            <p>ACADEMIC LEARNING PLATFORM</p>
          </div>
          {/* Collapse Button inside Sidebar Header (Like ChatGPT) */}
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={toggleSidebar}
            title="Close sidebar"
            aria-label="Close sidebar"
          >
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
              <line x1="9" y1="3" x2="9" y2="21" />
              <path d="m15 9-3 3 3 3" />
            </svg>
          </button>
        </div>

        <p className="workspace-label">ACADEMIC WORKSPACE</p>

        <nav className="nav-list">
          {[
            { name: "Overview", icon: "⌂" },
            { name: "Career Paths", icon: "🧭" },
            { name: "Study Hub", icon: "📚" },
            {
              name: activeLabConfig.navName,
              icon: activeLabConfig.icon,
              page: "Specialized Lab",
            },
            ...(selectedDegreeId === "mbbs"
              ? [{ name: "Anatomy Atelier", icon: "🫀" }]
              : []),
            { name: "My Notes", icon: "▤" },
            { name: "Quiz Lab", icon: "◎" },
            { name: "Settings", icon: "⚙️", action: () => openSettings("profile") },
          ].map((item) => {
            const isItemActive =
              active === item.name || (item.page && active === item.page);
            return (
              <button
                key={item.name}
                className={`nav-item ${isItemActive ? "active" : ""}`}
                onClick={() => {
                  if (item.action) {
                    item.action();
                  } else {
                    openPage(item.page || item.name);
                  }
                }}
              >
                <span className="nav-icon">{item.icon}</span>
                {item.name}
                {isItemActive && <span className="active-dot" />}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          {/* Active Degree Card (Clicking opens Settings -> Academic Course tab) */}
          <div
            className="sidebar-course-card"
            onClick={() => openSettings("course")}
            title="Manage your enrolled course in Settings"
          >
            <div className="sidebar-course-header">
              <span className="sidebar-course-icon">{currentDegreeProgram.icon}</span>
              <div className="sidebar-course-info">
                <div className="sidebar-course-tag">ENROLLED COURSE</div>
                <div className="sidebar-course-title">{currentDegreeProgram.shortName}</div>
              </div>
            </div>
            <div className="sidebar-course-progress-bar">
              <div
                className="sidebar-course-progress-fill"
                style={{ width: `${degreeProgress}%` }}
              />
            </div>
            <div className="sidebar-course-stats">
              <span>{degreeCompletedCount}/{degreeModuleIds.length} Modules</span>
              <strong>{degreeProgress}%</strong>
            </div>
          </div>
        </div>
      </aside>

      {/* MAIN VIEWPORT */}
      <main className="main-content">
        {/* TOPBAR */}
        <header className="topbar">
          <div className="topbar-left">
            {/* Topbar Sidebar Toggle Button (Always accessible, highlighted when collapsed) */}
            <button
              type="button"
              className={`topbar-sidebar-toggle-btn ${isSidebarCollapsed ? "is-collapsed" : ""}`}
              onClick={toggleSidebar}
              title={isSidebarCollapsed ? "Open sidebar" : "Close sidebar"}
              aria-label={isSidebarCollapsed ? "Open sidebar" : "Close sidebar"}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                <line x1="9" y1="3" x2="9" y2="21" />
                {isSidebarCollapsed ? (
                  <path d="m13 15 3-3-3-3" />
                ) : (
                  <path d="m15 9-3 3 3 3" />
                )}
              </svg>
            </button>

            <div className="breadcrumb" title={`${active}${selectedSubjectId && currentSubject ? ` / ${currentSubject.title}` : ""}`}>
              <span className="breadcrumb-root">Workspace</span>
              <span className="breadcrumb-sep">/</span>
              <span className="breadcrumb-current">
                {selectedSubjectId && currentSubject
                  ? currentSubject.title
                  : active}
              </span>
            </div>
          </div>

          {/* UNIVERSAL SPOTLIGHT SEARCH TRIGGER (CTRL + K / CMD + K) */}
          <button
            type="button"
            className="topbar-search-trigger"
            onClick={() => setIsCommandPaletteOpen(true)}
            title="Global Search & Quick Actions (Press Ctrl + K)"
            aria-label="Open Command Palette"
          >
            <span className="search-trigger-icon">
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.35-4.35" />
              </svg>
            </span>
            <span className="search-trigger-text">Search topics, anatomy...</span>
            <span className="search-trigger-kbd">
              <kbd>Ctrl</kbd>
              <kbd>K</kbd>
            </span>
          </button>

          <div className="topbar-actions">
            <div className="streak-badge" title={realStreakDays > 0 ? `${realStreakDays} Consecutive Day Study Streak` : "Complete a module, quiz, note, or lab today to start your streak"}>
              🔥 {realStreakDays}<span className="pill-unit-full"> Day Streak</span><span className="pill-unit-short">d</span>
            </div>
            <div className="xp-badge" title={`${student.quizScore} Knowledge XP Score`}>
              ⚡ {student.quizScore} XP
            </div>

            {/* Real-time Cloud Sync Status Pill */}
            <button
              type="button"
              className={`topbar-cloud-sync-pill ${syncStatus}`}
              onClick={() => openSettings("account")}
              title="Real-Time Cloud Synchronization (Click to open Account & Cloud Sync Settings)"
            >
              <span className="sync-pulse-dot" />
              <span className="sync-label">
                {syncStatus === "syncing" ? (
                  "Syncing..."
                ) : (
                  <>
                    <span className="pill-unit-full">Cloud </span>Synced
                  </>
                )}
              </span>
            </button>

            {/* UPPER RIGHT CORNER: DEDICATED STUDENT PROFILE DROPDOWN */}
            <TopRightProfileMenu
              student={student}
              notes={notes}
              currentDegreeProgram={currentDegreeProgram}
              onOpenAuthModal={() => setIsAuthModalOpen(true)}
              onOpenSettings={openSettings}
              syncStatus={syncStatus}
              lastSyncedAt={lastSyncedAt}
              onAccountUpdate={handleAccountUpdate}
            />
          </div>
        </header>

        {/* =========================================================================
            PAGE: OVERVIEW — STRICTLY PERSONALIZED DAILY COMMAND CENTER
            Other courses are hidden here — switch courses in Settings!
            ========================================================================= */}
        {active === "Overview" && (
          <div className="page-container">
            <DailyFocusBanner
              currentDegreeProgram={currentDegreeProgram}
              activeLabConfig={activeLabConfig}
              student={student}
              degreeSubjects={degreeSubjects}
              degreeProgress={degreeProgress}
              degreeCompletedCount={degreeCompletedCount}
              totalModules={degreeModuleIds.length}
              onOpenLab={() => openPage("Specialized Lab")}
              onOpenSubject={(subjectId) => {
                setOverviewSubjectId(subjectId);
                setOverviewActiveTab("modules");
                setTimeout(() => {
                  const el = document.getElementById("overview-study-material-anchor");
                  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
                }, 60);
              }}
              onOpenQuiz={() => openPage("Quiz Lab")}
              onOpenNewNote={() => openNewNoteEditor(currentDegreeProgram.shortName)}
              onAskAI={(promptText) => {
                sendMessage(promptText);
                setIsFloatingAssistantOpen(true);
              }}
              onSavePearl={saveContentToNotes}
              onOpenSettings={openSettings}
            />

            {/* 3. STUDY MATERIAL & SYLLABUS DIRECT EXPLORER */}
            <div id="overview-study-material-anchor" />
            {overviewSubjectId && currentOverviewSubject ? (
              /* INLINE SUBJECT STUDY MATERIAL & SYLLABUS VIEWER */
              <section className="overview-subject-detail-view">
                <div className="overview-detail-top-nav">
                  <button
                    type="button"
                    className="overview-back-subjects-btn"
                    onClick={() => setOverviewSubjectId(null)}
                  >
                    ← Back to {currentDegreeProgram.shortName} Subjects
                  </button>
                  <span className="overview-detail-hint">
                    Viewing Modules &amp; Study Guide
                  </span>
                </div>

                <div className="subject-detail-header">
                  <div>
                    <div className="eyebrow">
                      <span className="eyebrow-line" /> {currentOverviewSubject.category} · {currentOverviewSubject.level}
                    </div>
                    <h1 style={{ margin: "0 0 10px", fontSize: "30px", fontWeight: "800" }}>
                      {currentOverviewSubject.icon} {currentOverviewSubject.title}
                    </h1>
                    <p style={{ margin: 0, color: "var(--text-muted)", maxWidth: "720px", lineHeight: "1.6" }}>
                      {currentOverviewSubject.description}
                    </p>
                  </div>

                  <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="notes-add-button"
                      onClick={() => {
                        sendMessage(`Give me a high-yield academic study breakdown of "${currentOverviewSubject.title}" covering key principles, exam pitfalls, and clinical/technical scenarios.`);
                        setIsFloatingAssistantOpen(true);
                      }}
                    >
                      Ask AI Overview ↗
                    </button>
                  </div>
                </div>

                {/* Tabs */}
                <div className="subject-tabs">
                  <button
                    type="button"
                    className={`subject-tab ${
                      overviewActiveTab === "modules" ? "active" : ""
                    }`}
                    onClick={() => setOverviewActiveTab("modules")}
                  >
                    Curriculum Modules ({currentOverviewSubject.modules.length})
                  </button>
                  <button
                    type="button"
                    className={`subject-tab ${
                      overviewActiveTab === "quiz" ? "active" : ""
                    }`}
                    onClick={() => setOverviewActiveTab("quiz")}
                  >
                    Practice Assessment ({currentOverviewSubject.quiz.length})
                  </button>
                </div>

                {/* MODULES LIST */}
                {overviewActiveTab === "modules" && (
                  <div className="modules-list">
                    {currentOverviewSubject.modules.map((mod, idx) => {
                      const isDone = student.completedModules.includes(mod.id);
                      return (
                        <div
                          key={mod.id}
                          className={`module-card ${isDone ? "completed" : ""}`}
                        >
                          <div className="module-card-header">
                            <h4>
                              {idx + 1}. {mod.title}
                            </h4>
                            <span className="module-duration">⏱ {mod.duration}</span>
                          </div>

                          <p className="module-summary">{mod.summary}</p>

                          <div className="module-takeaways">
                            {mod.keyConcepts.map((kc) => (
                              <span key={kc} className="takeaway-tag">
                                {kc}
                              </span>
                            ))}
                          </div>

                          <div className="module-actions">
                            <button
                              type="button"
                              className={`module-complete-toggle ${
                                isDone ? "is-done" : ""
                              }`}
                              onClick={() => toggleModuleCompletion(mod.id)}
                            >
                              {isDone ? "✓ Completed (+25 XP)" : "◯ Mark Complete"}
                            </button>

                            <div className="module-extra-actions">
                              <button
                                type="button"
                                className="study-ai-btn"
                                onClick={() => {
                                  sendMessage(mod.samplePrompt);
                                  setIsFloatingAssistantOpen(true);
                                }}
                              >
                                Study with AI ↗
                              </button>
                              <button
                                type="button"
                                className="take-note-btn"
                                onClick={() =>
                                  openNewNoteEditor(
                                    currentOverviewSubject.category,
                                    mod.title
                                  )
                                }
                              >
                                Take Note ✎
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* SUBJECT QUIZ */}
                {overviewActiveTab === "quiz" && (
                  <div className="quiz-container" style={{ marginTop: "20px" }}>
                    <div className="subject-quiz-toolbar">
                      <button
                        type="button"
                        className="generate-subject-ai-quiz-btn"
                        onClick={() => {
                          openPage("Quiz Lab");
                          setQuizCustomTopic(currentOverviewSubject.title);
                          handleGenerateQuiz(currentOverviewSubject.title);
                        }}
                      >
                        ⚡ Generate AI Quiz on &quot;{currentOverviewSubject.title}&quot; ↗
                      </button>
                    </div>

                    {currentOverviewSubject.quiz.map((q, qIndex) => {
                      const qKey = `overview-${currentOverviewSubject.id}-${qIndex}`;
                      const chosen = quizAnswers[qKey];
                      return (
                        <div key={qKey} className="quiz-card">
                          <div className="quiz-question-header">
                            Question {qIndex + 1} of {currentOverviewSubject.quiz.length}
                          </div>
                          <h3>{q.question}</h3>

                          <div className="quiz-options">
                            {q.options.map((opt, optIndex) => {
                              let optClass = "";
                              if (chosen !== undefined) {
                                if (optIndex === q.correctIndex) {
                                  optClass = "correct";
                                } else if (chosen === optIndex) {
                                  optClass = "incorrect";
                                }
                              }
                              return (
                                <button
                                  key={optIndex}
                                  type="button"
                                  className={`quiz-option ${optClass}`}
                                  disabled={chosen !== undefined}
                                  onClick={() =>
                                    handleSelectQuizAnswer(
                                      qKey,
                                      optIndex,
                                      q.correctIndex
                                    )
                                  }
                                >
                                  <span style={{ opacity: 0.6 }}>
                                    {["A", "B", "C", "D"][optIndex]}.
                                  </span>{" "}
                                  {opt}
                                </button>
                              );
                            })}
                          </div>

                          {chosen !== undefined && (
                            <div className="quiz-explanation">
                              <strong>
                                {chosen === q.correctIndex
                                  ? "✓ Correct (+50 XP)!"
                                  : "Incorrect."}
                              </strong>{" "}
                              {q.explanation}
                              <div style={{ marginTop: "10px" }}>
                                <button
                                  type="button"
                                  className="quiz-explain-btn"
                                  onClick={() => {
                                    sendMessage(
                                      `In ${currentOverviewSubject.title}, please explain why the correct answer to "${q.question}" is "${q.options[q.correctIndex]}". Detail key takeaways and high-yield insights.`
                                    );
                                    setIsFloatingAssistantOpen(true);
                                  }}
                                >
                                  Ask AI for In-Depth Explanation ↗
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              /* SUBJECTS & STUDY MATERIALS GRID */
              <section className="overview-study-materials-grid-section">
                {/* STAGE FILTERS */}
                {currentDegreeProgram.stages && currentDegreeProgram.stages.length > 0 && (
                  <div className="overview-stages-bar">
                    <span className="overview-stages-label">Filter by Stage / Year:</span>
                    <div className="overview-stages-pills">
                      {currentDegreeProgram.stages.map((stg) => (
                        <button
                          key={stg}
                          type="button"
                          className={`overview-stage-pill ${
                            overviewStageFilter === stg ? "active" : ""
                          }`}
                          onClick={() => setOverviewStageFilter(stg)}
                        >
                          {stg}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="section-header">
                  <div>
                    <h2>Study Material &amp; Core Subjects — {currentDegreeProgram.shortName}</h2>
                    <p>Click any subject card below to view its syllabus modules, key concepts, study notes, and AI breakdowns.</p>
                  </div>
                  <span className="study-material-count-pill">
                    {overviewFilteredSubjects.length} of {degreeSubjects.length} Subjects
                  </span>
                </div>

                <div className="subjects-grid">
                  {overviewFilteredSubjects.map((subject) => {
                    const completedInSubject = subject.modules.filter((m) =>
                      student.completedModules.includes(m.id)
                    ).length;
                    const progressPct = Math.round(
                      (completedInSubject / subject.modules.length) * 100
                    );
                    return (
                      <article
                        key={subject.id}
                        className="subject-card"
                        onClick={() => {
                          setOverviewSubjectId(subject.id);
                          setOverviewActiveTab("modules");
                        }}
                      >
                        <div className="subject-card-top">
                          <span className="subject-icon">{subject.icon}</span>
                          <div className="subject-badges">
                            <span className="subject-category-badge">
                              {subject.category}
                            </span>
                            {subject.stage && (
                              <span className="subject-stage-badge">
                                {subject.stage}
                              </span>
                            )}
                          </div>
                        </div>

                        <h3>{subject.title}</h3>
                        <p className="subject-desc">{subject.description}</p>

                        <div className="subject-mini-progress">
                          <div className="subject-mini-labels">
                            <span>Curriculum Modules</span>
                            <strong>
                              {completedInSubject}/{subject.modules.length} Done ({progressPct}%)
                            </strong>
                          </div>
                          <div className="subject-mini-bar">
                            <div
                              className="subject-mini-fill"
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>

                        <div className="subject-card-footer">
                          <span>
                            ◎ {subject.quiz.length} Quiz (+50 XP)
                          </span>
                          <span className="subject-action-arrow">Open Study Material ↗</span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}

        {/* =========================================================================
            PAGE: CAREER PATHS
            ========================================================================= */}
        {active === "Career Paths" && (
          <div className="page-container">
            <div className="eyebrow">
              <span className="eyebrow-line" /> {currentDegreeProgram.shortName.toUpperCase()} · SPECIALIZED CAREER TRACKS
            </div>
            <div className="section-header">
              <div>
                <h2>{currentDegreeProgram.shortName} Career Tracks</h2>
                <p>
                  Specialized career specializations and industry roles aligned with your <strong>{currentDegreeProgram.title}</strong> curriculum.
                </p>
              </div>

              <button
                type="button"
                className="filter-pill"
                onClick={() => openSettings("course")}
                style={{ alignSelf: "flex-start" }}
              >
                ⚙️ Change Program in Settings
              </button>
            </div>

            <div className="career-tracks-grid">
              {CAREER_PATHS.filter((track) => track.degreeId === currentDegreeProgram.id).map((track) => {
                const isActive = student.careerPath === track.id;
                return (
                  <div
                    key={track.id}
                    className={`career-card ${isActive ? "active-career" : ""}`}
                  >
                    <div className="career-card-top">
                      <div className="career-card-icon">{track.icon}</div>
                      <span className="career-badge">{track.badge}</span>
                    </div>

                    <h3>{track.title}</h3>
                    <p className="career-tagline">{track.tagline}</p>

                    <div className="career-target-roles">
                      <div className="target-roles-label">Target Positions & Careers</div>
                      <div className="role-tags">
                        {track.targetRoles.map((role) => (
                          <span key={role} className="role-tag">
                            {role}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="career-card-footer">
                      <span className="career-duration">
                        ⏱ {track.estimatedMonths}
                      </span>
                      <button
                        className={`select-track-btn ${
                          isActive ? "is-active" : "not-active"
                        }`}
                        onClick={() => {
                          if (!isActive) {
                            selectCareerTrack(track);
                          }
                        }}
                      >
                        {isActive ? "✓ Active Path" : "Select Career Path"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* =========================================================================
            PAGE: STUDY HUB & SUBJECT DETAILS
            ========================================================================= */}
        {active === "Study Hub" && (
          <div className="page-container">
            {!selectedSubjectId ? (
              <>
                <div className="eyebrow">
                  <span className="eyebrow-line" /> {currentDegreeProgram.shortName.toUpperCase()} · CURRICULUM & SELF-STUDY
                </div>
                <div className="section-header">
                  <div>
                    <h2>{currentDegreeProgram.title}</h2>
                    <p>
                      Showing exclusively all {degreeSubjects.length} subjects for your {currentDegreeProgram.shortName} program. Check off modules (+25 XP), consult AI, and take practice quizzes (+50 XP).
                    </p>
                  </div>
                </div>

                {/* Active Degree Banner */}
                <div className="degree-banner-study">
                  <div className="degree-banner-left">
                    <div className="degree-banner-icon">
                      {currentDegreeProgram.icon}
                    </div>
                    <div>
                      <h3 className="degree-banner-title">
                        {currentDegreeProgram.title}
                      </h3>
                      <p className="degree-banner-meta">
                        <span>⏱ {currentDegreeProgram.years}</span>
                        <span>•</span>
                        <span>{degreeSubjects.length} Curriculum Subjects</span>
                        <span>•</span>
                        <span>{degreeCompletedCount}/{degreeModuleIds.length} Modules Done ({degreeProgress}%)</span>
                      </p>
                    </div>
                  </div>

                  <div>
                    <span className="degree-enrolled-pill">
                      ✓ Active Course
                    </span>
                  </div>
                </div>

                {/* Stage Filters (When a Degree is Active) */}
                {currentDegreeProgram.stages && (
                  <div className="stage-pills-bar">
                    <span className="stage-pills-label">ACADEMIC STAGES:</span>
                    {currentDegreeProgram.stages.map((stage) => (
                      <button
                        key={stage}
                        className={`stage-pill ${
                          selectedStageFilter === stage ? "active" : ""
                        }`}
                        onClick={() => setSelectedStageFilter(stage)}
                      >
                        {stage}
                      </button>
                    ))}
                  </div>
                )}

                {/* Search & Results Toolbar */}
                <div className="study-hub-toolbar">
                  <div className="study-search-box">
                    <span className="study-search-icon">🔍</span>
                    <input
                      type="text"
                      className="study-search-input"
                      placeholder="Search subjects, topics, or modules (e.g., Anatomy, Torts, Valuation, React, CBT)..."
                      value={subjectSearch}
                      onChange={(e) => setSubjectSearch(e.target.value)}
                    />
                    {subjectSearch && (
                      <button
                        className="study-search-clear"
                        onClick={() => setSubjectSearch("")}
                        title="Clear search"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <span className="study-results-count">
                    Showing {filteredSubjects.length} of {degreeSubjects.length} {currentDegreeProgram.shortName} subjects
                  </span>
                </div>

                {/* Subjects Grid */}
                {filteredSubjects.length === 0 ? (
                  <div className="notes-empty-state">
                    <div className="notes-empty-icon">🔍</div>
                    <h2>No subjects found.</h2>
                    <p>
                      No subjects matched &quot;{subjectSearch}&quot; in this stage. Try
                      clearing your search or changing the stage filter.
                    </p>
                    <button
                      className="notes-add-button"
                      onClick={() => {
                        setSubjectSearch("");
                        setSelectedStageFilter("All Stages");
                      }}
                    >
                      Reset Filters
                    </button>
                  </div>
                ) : (
                  <div className="subjects-grid">
                    {filteredSubjects.map((subject) => {
                      const completedInSub = subject.modules.filter((m) =>
                        student.completedModules.includes(m.id)
                      ).length;
                      const progressPct = Math.round(
                        (completedInSub / subject.modules.length) * 100
                      );
                      return (
                        <article
                          key={subject.id}
                          className="subject-card"
                          onClick={() => openSubjectDetail(subject.id)}
                        >
                          <div className="subject-card-top">
                            <span className="subject-icon">{subject.icon}</span>
                            <div className="subject-badges">
                              <span className="subject-category-badge">
                                {subject.category}
                              </span>
                              {subject.stage && (
                                <span className="subject-stage-badge">
                                  {subject.stage}
                                </span>
                              )}
                            </div>
                          </div>

                          <h3>{subject.title}</h3>
                          <div style={{ marginBottom: "8px" }}>
                            <span className="subject-level-badge">
                              {subject.level}
                            </span>
                          </div>

                          <p className="subject-desc">{subject.description}</p>

                          <div className="subject-mini-progress">
                            <div className="subject-mini-labels">
                              <span>Module Progress</span>
                              <strong>
                                {completedInSub} / {subject.modules.length} ({progressPct}%)
                              </strong>
                            </div>
                            <div className="subject-mini-bar">
                              <div
                                className="subject-mini-fill"
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>
                          </div>

                          <div className="subject-card-footer">
                            <span>
                              ◎ {subject.quiz.length} Quiz (+50 XP)
                            </span>
                            <span className="subject-action-arrow">
                              Open Syllabus ↗
                            </span>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              /* SUBJECT DETAIL VIEW */
              currentSubject && (
                <div>
                  <button
                    className="back-to-subjects-btn"
                    onClick={() => setSelectedSubjectId(null)}
                  >
                    ← Back to all subjects
                  </button>

                  <div className="subject-detail-header">
                    <div>
                      <div className="eyebrow">
                        <span className="eyebrow-line" /> {currentSubject.category} · {currentSubject.level}
                      </div>
                      <h1 style={{ margin: "0 0 10px", fontSize: "32px", fontWeight: "800" }}>
                        {currentSubject.icon} {currentSubject.title}
                      </h1>
                      <p style={{ margin: 0, color: "var(--text-muted)", maxWidth: "700px", lineHeight: "1.6" }}>
                        {currentSubject.description}
                      </p>
                    </div>

                    <button
                      className="notes-add-button"
                      onClick={() => {
                        sendMessage(`Give me a high-yield academic study breakdown of "${currentSubject.title}" covering key principles, exam pitfalls, and practical scenarios.`);
                      }}
                    >
                      Ask AI Overview ↗
                    </button>
                  </div>

                  {/* Tabs */}
                  <div className="subject-tabs">
                    <button
                      className={`subject-tab ${
                        subjectActiveTab === "modules" ? "active" : ""
                      }`}
                      onClick={() => setSubjectActiveTab("modules")}
                    >
                      Curriculum Modules ({currentSubject.modules.length})
                    </button>
                    <button
                      className={`subject-tab ${
                        subjectActiveTab === "quiz" ? "active" : ""
                      }`}
                      onClick={() => setSubjectActiveTab("quiz")}
                    >
                      Practice Assessment ({currentSubject.quiz.length})
                    </button>
                  </div>

                  {/* MODULES LIST */}
                  {subjectActiveTab === "modules" && (
                    <div className="modules-list">
                      {currentSubject.modules.map((mod, idx) => {
                        const isDone = student.completedModules.includes(mod.id);
                        return (
                          <div
                            key={mod.id}
                            className={`module-card ${isDone ? "completed" : ""}`}
                          >
                            <div className="module-card-header">
                              <h4>
                                {idx + 1}. {mod.title}
                              </h4>
                              <span className="module-duration">⏱ {mod.duration}</span>
                            </div>

                            <p className="module-summary">{mod.summary}</p>

                            <div className="module-takeaways">
                              {mod.keyConcepts.map((kc) => (
                                <span key={kc} className="takeaway-tag">
                                  {kc}
                                </span>
                              ))}
                            </div>

                            <div className="module-actions">
                              <button
                                className={`module-complete-toggle ${
                                  isDone ? "is-done" : ""
                                }`}
                                onClick={() => toggleModuleCompletion(mod.id)}
                              >
                                {isDone ? "✓ Completed (+25 XP)" : "◯ Mark Complete"}
                              </button>

                              <div className="module-extra-actions">
                                <button
                                  className="study-ai-btn"
                                  onClick={() => sendMessage(mod.samplePrompt)}
                                >
                                  Study with AI ↗
                                </button>
                                <button
                                  className="take-note-btn"
                                  onClick={() =>
                                    openNewNoteEditor(
                                      currentSubject.category,
                                      mod.title
                                    )
                                  }
                                >
                                  Take Note ✎
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* SUBJECT QUIZ */}
                  {subjectActiveTab === "quiz" && (
                    <div className="quiz-container">
                      <div className="subject-quiz-toolbar">
                        <button
                          type="button"
                          className="generate-subject-ai-quiz-btn"
                          onClick={() => {
                            openPage("Quiz Lab");
                            setQuizCustomTopic(currentSubject.title);
                            handleGenerateQuiz(currentSubject.title);
                          }}
                        >
                          ⚡ Generate Custom AI Quiz on "{currentSubject.title}" ↗
                        </button>
                      </div>

                      {currentSubject.quiz.map((q, qIndex) => {
                        const qKey = `${currentSubject.id}-${qIndex}`;
                        const chosen = quizAnswers[qKey];
                        return (
                          <div key={qKey} className="quiz-card">
                            <div className="quiz-question-header">
                              Question {qIndex + 1} of {currentSubject.quiz.length}
                            </div>
                            <h3>{q.question}</h3>

                            <div className="quiz-options">
                              {q.options.map((opt, optIndex) => {
                                let optClass = "";
                                if (chosen !== undefined) {
                                  if (optIndex === q.correctIndex) {
                                    optClass = "correct";
                                  } else if (chosen === optIndex) {
                                    optClass = "incorrect";
                                  }
                                }
                                return (
                                  <button
                                    key={optIndex}
                                    className={`quiz-option ${optClass}`}
                                    disabled={chosen !== undefined}
                                    onClick={() =>
                                      handleSelectQuizAnswer(
                                        qKey,
                                        optIndex,
                                        q.correctIndex
                                      )
                                    }
                                  >
                                    <span style={{ opacity: 0.6 }}>
                                      {["A", "B", "C", "D"][optIndex]}.
                                    </span>
                                    {opt}
                                  </button>
                                );
                              })}
                            </div>

                            {chosen !== undefined && (
                              <div className="quiz-explanation">
                                <strong>
                                  {chosen === q.correctIndex
                                    ? "✓ Correct (+50 XP)!"
                                    : "Incorrect."}
                                </strong>{" "}
                                {q.explanation}
                                <div>
                                  <button
                                    className="quiz-explain-btn"
                                    onClick={() =>
                                      sendMessage(
                                        `In ${currentSubject.title}, please explain in depth why "${q.options[q.correctIndex]}" is the correct answer to: "${q.question}". Also detail why the other options are wrong and what key takeaways to remember.`
                                      )
                                    }
                                  >
                                    Ask AI to Explain This ↗
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )
            )}
          </div>
        )}

        {/* =========================================================================
            PAGE: AI ASSISTANT (CONTEXTUAL STUDY PARTNER)
            ========================================================================= */}
        {active === "AI Assistant" && (
          <div className="page-container">
            <div className="eyebrow">
              <span className="eyebrow-line" /> 24/7 CONTEXTUAL AI ACADEMIC TUTOR
            </div>

            <div className="section-header">
              <div>
                <h2>Campus AI Study Partner</h2>
                <p>
                  Calibrated for <strong>{currentCareer.title}</strong> ({currentCareer.discipline}). Powered by Gemini 3.5.
                </p>
              </div>
            </div>

            {/* AI Assistant Mode Switcher Tabs */}
            <div className="assistant-mode-tabs">
              <button
                type="button"
                className={`assistant-mode-tab ${assistantMode === "chat" ? "active" : ""}`}
                onClick={() => setAssistantMode("chat")}
              >
                💬 Academic Q&A
              </button>
              <button
                type="button"
                className={`assistant-mode-tab ${assistantMode === "code" ? "active" : ""}`}
                onClick={() => setAssistantMode("code")}
              >
                💻 Code Explainer & Debugger
              </button>
              <button
                type="button"
                className={`assistant-mode-tab ${assistantMode === "plan" ? "active" : ""}`}
                onClick={() => setAssistantMode("plan")}
              >
                📅 Exam Study Timetable (7 & 30 Days)
              </button>
            </div>

            {/* MODE 1: ACADEMIC Q&A CHAT */}
            {assistantMode === "chat" && (
              <div className="chat-panel">
                <div className="chat-panel-header">
                  <div className="chat-avatar">✳</div>
                  <div>
                    <strong>Campus AI Tutor</strong>
                    <span>Trained across Medicine, Law, Business & Technology</span>
                  </div>

                  <button
                    className="new-chat-button"
                    onClick={() =>
                      setMessages([
                        {
                          role: "assistant",
                          text: `New chat session started! I am ready to assist with your **${currentCareer.title}** studies. Ask a question, paste clinical case facts, request statutory interpretations, or examine code!`,
                        },
                      ])
                    }
                    disabled={loading}
                  >
                    + New Chat
                  </button>
                </div>

                <div className="chat-messages">
                  {messages.length === 0 ? (
                    <div className="chat-welcome">
                      <div className="welcome-symbol">✳</div>
                      <h2>What are we learning today?</h2>
                      <p>
                        Ask questions, request case study breakdowns, review mnemonics, or solve complex problems.
                      </p>

                      <div className="suggestion-list">
                        {contextualPrompts.map((sugg) => (
                          <button
                            key={sugg}
                            onClick={() => sendMessage(sugg)}
                            disabled={loading}
                          >
                            {sugg} <span>↗</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : (
                    messages.map((msg, i) => (
                      <div
                        key={i}
                        className={`message-row ${
                          msg.role === "user" ? "user-row" : "ai-row"
                        }`}
                      >
                        {msg.role === "assistant" && (
                          <div className="message-avatar">✳</div>
                        )}
                        <div className="message-bubble">
                          <span className="message-label">
                            {msg.role === "user" ? "YOU" : "CAMPUS AI"}
                          </span>
                          <div className="markdown-content">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {msg.text}
                            </ReactMarkdown>
                          </div>
                        </div>
                      </div>
                    ))
                  )}

                  {loading && (
                    <div className="message-row ai-row">
                      <div className="message-avatar">✳</div>
                      <div className="message-bubble">
                        <span className="message-label">CAMPUS AI</span>
                        <p className="typing-indicator">
                          Thinking<span>.</span><span>.</span><span>.</span>
                        </p>
                      </div>
                    </div>
                  )}

                  <div ref={chatEndRef} />
                </div>

                <form className="chat-input-form" onSubmit={handleFormSubmit}>
                  <textarea
                    value={question}
                    onChange={(e) => setQuestion(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleFormSubmit(e);
                      }
                    }}
                    placeholder={`Ask a question or request a study breakdown for ${currentCareer.title}...`}
                    rows={2}
                    disabled={loading}
                  />
                  <div className="chat-input-footer">
                    <span>✳ Pro tip: Press Enter to send, Shift+Enter for newline</span>
                    <button type="submit" disabled={!question.trim() || loading}>
                      {loading ? "..." : "Send Question ↗"}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* MODE 2: B.TECH CODE EXPLAINER & DEBUGGER */}
            {assistantMode === "code" && (
              <div className="code-workspace-card">
                <div className="code-workspace-header">
                  <div>
                    <h3>B.Tech Code Explainer, Big-O Analyzer & Debugger</h3>
                    <p>
                      Analyze algorithms, detect subtle edge-case bugs, compute asymptotic Big-O bounds, and generate production-ready refactored code.
                    </p>
                  </div>
                  <div className="code-lang-selector">
                    <label>Language:</label>
                    <select
                      value={codeLanguage}
                      onChange={(e) => setCodeLanguage(e.target.value)}
                      className="code-select-box"
                    >
                      <option value="python">Python 3</option>
                      <option value="javascript">JavaScript / TypeScript</option>
                      <option value="cpp">C++ 20</option>
                      <option value="java">Java 21</option>
                      <option value="sql">SQL / Postgres</option>
                      <option value="go">Golang</option>
                    </select>
                  </div>
                </div>

                {/* Quick Presets */}
                <div className="code-presets-bar">
                  <span className="code-preset-label">Templates:</span>
                  {CODE_TEMPLATES.map((tmpl) => (
                    <button
                      key={tmpl.label}
                      type="button"
                      className="code-preset-btn"
                      onClick={() => {
                        setCodeSnippet(tmpl.code);
                        setCodeLanguage(tmpl.lang);
                      }}
                    >
                      {tmpl.label}
                    </button>
                  ))}
                </div>

                {/* Analysis Action Pills */}
                <div className="code-action-pills">
                  {[
                    { id: "explain", label: "🔍 Explain Logic & Big-O", desc: "Detailed step-by-step walkthrough" },
                    { id: "debug", label: "⚠️ Find Bugs & Fix", desc: "Spot runtime exceptions & edge cases" },
                    { id: "optimize", label: "⚡ Optimize Time & Space", desc: "High-performance asymptotic refactoring" },
                  ].map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      className={`code-action-pill ${codeAction === act.id ? "active" : ""}`}
                      onClick={() => setCodeAction(act.id)}
                    >
                      {act.label}
                    </button>
                  ))}
                </div>

                {/* Optional context */}
                <div className="code-context-input">
                  <input
                    type="text"
                    placeholder="Specific focus or question (e.g. 'Optimize from O(n²) to O(n)' or 'Handle null edge case')"
                    value={codeContext}
                    onChange={(e) => setCodeContext(e.target.value)}
                  />
                </div>

                {/* Editor Container */}
                <div className="code-editor-container">
                  <div className="code-editor-bar">
                    <span>{codeLanguage.toUpperCase()} CODE WORKSPACE</span>
                    <button
                      type="button"
                      className="code-clear-btn"
                      onClick={() => setCodeSnippet("")}
                    >
                      Clear Editor
                    </button>
                  </div>
                  <textarea
                    className="code-editor-textarea"
                    value={codeSnippet}
                    onChange={(e) => setCodeSnippet(e.target.value)}
                    rows={12}
                    placeholder="// Paste your algorithm or code snippet here..."
                    spellCheck={false}
                  />
                </div>

                <div className="code-submit-bar">
                  <button
                    type="button"
                    className="code-analyze-btn"
                    onClick={handleAnalyzeCode}
                    disabled={isAnalyzingCode || !codeSnippet.trim()}
                  >
                    {isAnalyzingCode ? "Analyzing Code with Gemini 3.5..." : "🚀 Run Deep Code Analysis ↗"}
                  </button>
                </div>

                {/* Loading Indicator */}
                {isAnalyzingCode && (
                  <div className="code-loading-box">
                    <div className="code-loading-spinner" />
                    <p>Analyzing code structure, computing Big-O bounds, and refactoring with Gemini 3.5 Flash Lite...</p>
                  </div>
                )}

                {/* Analysis Result */}
                {codeAnalysisResult && !isAnalyzingCode && (
                  <div className="code-result-panel">
                    <div className="code-result-header">
                      <div className="code-result-title">
                        <span>✳</span> Gemini 3.5 Code Analysis & Engineering Review
                      </div>
                      <div className="code-result-actions">
                        <button
                          type="button"
                          className="code-action-btn"
                          onClick={() => {
                            navigator.clipboard.writeText(codeAnalysisResult);
                            setCodeCopied(true);
                            setTimeout(() => setCodeCopied(false), 2000);
                          }}
                        >
                          {codeCopied ? "✓ Copied" : "📋 Copy Analysis"}
                        </button>
                        <button
                          type="button"
                          className="code-action-btn save-note"
                          onClick={() =>
                            saveContentToNotes(
                              `Code Review: ${codeLanguage.toUpperCase()} (${codeAction})`,
                              codeAnalysisResult,
                              "Engineering & AI"
                            )
                          }
                        >
                          💾 Save to My Notes
                        </button>
                      </div>
                    </div>

                    <div className="markdown-content code-markdown-body">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {codeAnalysisResult}
                      </ReactMarkdown>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* MODE 3: EXAM STUDY PLANNER TIMETABLE */}
            {assistantMode === "plan" && (
              <div className="study-planner-card">
                <div className="planner-header">
                  <div>
                    <h3>7-Day & 30-Day Exam Study Timetable Generator</h3>
                    <p>
                      Get an adaptive day-by-day revision schedule tailored to <strong>{currentDegreeProgram.title}</strong>, featuring spaced repetition checkpoints and deep focus blocks.
                    </p>
                  </div>
                </div>

                <div className="planner-controls-grid">
                  <div className="planner-control-group">
                    <label>Exam Sprint Duration:</label>
                    <div className="planner-days-pills">
                      {[
                        { days: 7, label: "⚡ 7-Day Sprint" },
                        { days: 14, label: "📖 14-Day Midterm" },
                        { days: 30, label: "🏆 30-Day Mastery" },
                      ].map((d) => (
                        <button
                          key={d.days}
                          type="button"
                          className={`planner-day-pill ${planDays === d.days ? "active" : ""}`}
                          onClick={() => setPlanDays(d.days)}
                        >
                          {d.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="planner-control-group">
                    <label>Daily Study Time:</label>
                    <select
                      value={planHoursPerDay}
                      onChange={(e) => setPlanHoursPerDay(Number(e.target.value))}
                      className="planner-select"
                    >
                      <option value={2}>2 Hours / day (Working Student)</option>
                      <option value={3}>3 Hours / day (Recommended Balance)</option>
                      <option value={5}>5 Hours / day (Intensive Prep)</option>
                      <option value={8}>8 Hours / day (Full-time Bootcamp)</option>
                    </select>
                  </div>

                  <div className="planner-control-group full-width">
                    <label>Focus Subjects / Exam Topics (Optional):</label>
                    <input
                      type="text"
                      className="planner-input"
                      placeholder={`e.g. Data Structures & System Design, or leave blank for full ${currentDegreeProgram.shortName} curriculum`}
                      value={planFocusTopic}
                      onChange={(e) => setPlanFocusTopic(e.target.value)}
                    />
                  </div>
                </div>

                <div className="planner-submit-bar">
                  <button
                    type="button"
                    className="planner-generate-btn"
                    onClick={handleGeneratePlan}
                    disabled={isGeneratingPlan}
                  >
                    {isGeneratingPlan ? "Crafting Timetable with Gemini 3.5..." : "📅 Generate Exam Study Timetable ↗"}
                  </button>
                </div>

                {isGeneratingPlan && (
                  <div className="code-loading-box">
                    <div className="code-loading-spinner" />
                    <p>Structuring day-by-day study sessions, active recall checkpoints, and revision sprints...</p>
                  </div>
                )}

                {studyPlanResult && !isGeneratingPlan && (
                  <div className="code-result-panel">
                    <div className="code-result-header">
                      <div className="code-result-title">
                        <span>📅</span> {planDays}-Day Study Timetable · {currentDegreeProgram.shortName}
                      </div>
                      <div className="code-result-actions">
                        <button
                          type="button"
                          className="code-action-btn save-note"
                          onClick={() =>
                            saveContentToNotes(
                              `${planDays}-Day Study Plan: ${planFocusTopic || currentDegreeProgram.shortName}`,
                              studyPlanResult,
                              currentDegreeProgram.shortName
                            )
                          }
                        >
                          💾 Save to My Notes
                        </button>
                      </div>
                    </div>

                    <div className="markdown-content code-markdown-body">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {studyPlanResult}
                      </ReactMarkdown>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* =========================================================================
            PAGE: MY NOTES (SMART STUDY NOTES)
            ========================================================================= */}
        {active === "My Notes" && (
          <div className="page-container">
            <div className="eyebrow">
              <span className="eyebrow-line" /> YOUR ACADEMIC REPOSITORY
            </div>

            <div className="notes-heading">
              <div>
                <h1>Your Study Notes</h1>
                <p className="hero-description">
                  Organize case summaries, medical mnemonics, statutory clauses, and technical code.
                </p>
              </div>

              <button
                className="notes-add-button"
                onClick={() => openNewNoteEditor()}
              >
                + New Note
              </button>
            </div>

            <div className="notes-toolbar">
              <input
                type="search"
                placeholder="Search note titles or content..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />

              <select
                value={selectedSubjectFilter}
                onChange={(e) => setSelectedSubjectFilter(e.target.value)}
              >
                <option value="All Subjects">All Subjects</option>
                <option value="Medicine (MBBS)">Medicine (MBBS)</option>
                <option value="Law (LLB)">Law (LLB)</option>
                <option value="Business (MBA/BBA)">Business (MBA/BBA)</option>
                <option value="Psychology">Psychology</option>
                <option value="Engineering & AI">Engineering & AI</option>
                <option value="Other">Other</option>
              </select>
            </div>

            {notes.length === 0 ? (
              <div className="notes-empty-state">
                <div className="notes-empty-icon">✎</div>
                <h2>Your notebook is ready.</h2>
                <p>Create your first study note or save takeaways from the Study Hub.</p>
                <button
                  className="notes-add-button"
                  onClick={() => openNewNoteEditor()}
                >
                  + Create First Note
                </button>
              </div>
            ) : filteredNotes.length === 0 ? (
              <div className="notes-empty-state">
                <div className="notes-empty-icon">🔍</div>
                <h2>No notes match your filter.</h2>
                <p>Try searching for different keywords or clear the category filter.</p>
                <button
                  className="notes-add-button"
                  onClick={() => {
                    setSearchQuery("");
                    setSelectedSubjectFilter("All Subjects");
                  }}
                >
                  Clear Filters
                </button>
              </div>
            ) : (
              <div className="notes-grid">
                {filteredNotes.map((note) => (
                  <article key={note.id} className="note-card">
                    <div className="note-card-top">
                      <span className="note-subject">{note.subject || "Other"}</span>
                      <button
                        className="note-icon-button"
                        title={note.pinned ? "Unpin note" : "Pin note"}
                        onClick={() => togglePinNote(note.id)}
                      >
                        {note.pinned ? "📌 Pinned" : "📍 Pin"}
                      </button>
                    </div>

                    <h3>{note.title}</h3>
                    <div className="note-content markdown-content">
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {note.content}
                      </ReactMarkdown>
                    </div>

                    <div className="note-card-actions">
                      <button onClick={() => openEditNoteEditor(note)}>
                        Edit
                      </button>
                      <button
                        className="note-delete-button"
                        onClick={() => handleDeleteNote(note.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* =========================================================================
            PAGE: QUIZ LAB
            ========================================================================= */}
        {active === "Quiz Lab" && (
          <div className="page-container">
            <div className="eyebrow">
              <span className="eyebrow-line" /> {currentDegreeProgram.shortName.toUpperCase()} · ASSESSMENT CHALLENGE
            </div>
            <div className="section-header">
              <div>
                <h2>{currentDegreeProgram.shortName} Quiz Lab</h2>
                <p>
                  Practice assessment questions strictly curated for your <strong>{currentDegreeProgram.title}</strong> curriculum. Earn +50 XP for each correct answer.
                </p>
              </div>
            </div>

            {/* AI Dynamic Quiz Generator Card */}
            <div className="quiz-generator-box">
              <div className="quiz-generator-header">
                <div className="quiz-generator-icon">✨</div>
                <div>
                  <div className="quiz-generator-tag">GEMINI 3.5 AI ENDPOINT</div>
                  <h3>Dynamic AI Practice Quiz Generator</h3>
                  <p>
                    Generate university-level multiple choice questions on any <strong>{currentDegreeProgram.shortName}</strong> topic with instant answer evaluation & explanations.
                  </p>
                </div>
              </div>

              <div className="quiz-generator-form">
                <div className="quiz-generator-input-row">
                  <input
                    type="text"
                    className="quiz-topic-input"
                    placeholder="Enter any topic (e.g. Binary Search Trees, Docker Containers, Concurrency...)"
                    value={quizCustomTopic}
                    onChange={(e) => setQuizCustomTopic(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleGenerateQuiz();
                      }
                    }}
                  />

                  <select
                    className="quiz-config-select"
                    value={quizQuestionCount}
                    onChange={(e) => setQuizQuestionCount(Number(e.target.value))}
                  >
                    <option value={3}>3 Questions</option>
                    <option value={5}>5 Questions</option>
                  </select>

                  <select
                    className="quiz-config-select"
                    value={quizDifficulty}
                    onChange={(e) => setQuizDifficulty(e.target.value)}
                  >
                    <option value="Beginner">Beginner</option>
                    <option value="Intermediate">Intermediate</option>
                    <option value="Advanced">Advanced (Exam-Level)</option>
                  </select>

                  <button
                    type="button"
                    className="quiz-generate-btn"
                    onClick={() => handleGenerateQuiz()}
                    disabled={isGeneratingQuiz}
                  >
                    {isGeneratingQuiz ? "Generating..." : "⚡ Generate Quiz ↗"}
                  </button>
                </div>

                {/* Popular Topics Chips */}
                <div className="quiz-chips-container">
                  <span className="quiz-chips-label">Popular {currentDegreeProgram.shortName} Topics:</span>
                  <div className="quiz-chips-row">
                    {courseQuizChips.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        className="quiz-chip-btn"
                        onClick={() => {
                          setQuizCustomTopic(chip);
                          handleGenerateQuiz(chip);
                        }}
                        disabled={isGeneratingQuiz}
                      >
                        + {chip}
                      </button>
                    ))}
                  </div>
                </div>

                {quizGenNotification && (
                  <div className="quiz-gen-alert">{quizGenNotification}</div>
                )}
              </div>
            </div>

            {/* Dynamic AI Quizzes Controls */}
            {dynamicQuizzes.length > 0 && (
              <div className="dynamic-quizzes-header">
                <div className="dynamic-quizzes-badge">
                  <span>✨</span> {dynamicQuizzes.length} AI Generated Questions Active
                </div>
                <button
                  type="button"
                  className="clear-dynamic-quizzes-btn"
                  onClick={() => setDynamicQuizzes([])}
                >
                  Clear AI Questions ✕
                </button>
              </div>
            )}

            {/* Quiz Stage Filter */}
            {currentDegreeProgram.stages && (
              <div className="filter-pills" style={{ marginBottom: "20px" }}>
                {currentDegreeProgram.stages.map((stage) => (
                  <button
                    key={stage}
                    className={`filter-pill ${
                      quizStageFilter === stage ? "active" : ""
                    }`}
                    onClick={() => setQuizStageFilter(stage)}
                  >
                    {stage === "All Stages"
                      ? `🎯 All ${currentDegreeProgram.shortName} Quizzes`
                      : stage}
                  </button>
                ))}
              </div>
            )}

            <div className="quiz-container">
              {displayedQuizQuestions.map((q) => {
                const qKey = `${q.sId}-${q.qIdx}`;
                const chosen = quizAnswers[qKey];
                return (
                  <div key={qKey} className={`quiz-card ${q.isDynamic ? "ai-generated-quiz-card" : ""}`}>
                    <div className="quiz-question-header">
                      <span className="quiz-card-topic">{q.subjectTitle}</span>
                      {q.isDynamic && <span className="ai-quiz-tag">✨ Gemini 3.5 AI</span>}
                    </div>
                    <h3>{q.question}</h3>

                    <div className="quiz-options">
                      {q.options.map((opt, optIndex) => {
                        let optClass = "";
                        if (chosen !== undefined) {
                          if (optIndex === q.correctIndex) {
                            optClass = "correct";
                          } else if (chosen === optIndex) {
                            optClass = "incorrect";
                          }
                        }
                        return (
                          <button
                            key={optIndex}
                            className={`quiz-option ${optClass}`}
                            disabled={chosen !== undefined}
                            onClick={() =>
                              handleSelectQuizAnswer(
                                qKey,
                                optIndex,
                                q.correctIndex
                              )
                            }
                          >
                            <span style={{ opacity: 0.6 }}>
                              {["A", "B", "C", "D"][optIndex]}.
                            </span>
                            {opt}
                          </button>
                        );
                      })}
                    </div>

                    {chosen !== undefined && (
                      <div className="quiz-explanation">
                        <strong>
                          {chosen === q.correctIndex
                            ? "✓ Correct (+50 XP)!"
                            : "Incorrect."}
                        </strong>{" "}
                        {q.explanation}
                        <div>
                          <button
                            className="quiz-explain-btn"
                            onClick={() =>
                              sendMessage(
                                `In ${q.subjectTitle}, please explain why the correct answer to "${q.question}" is "${q.options[q.correctIndex]}". Detail the reasoning and relevant clinical, legal, or technical insights.`
                              )
                            }
                          >
                            Ask AI to Explain This ↗
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* =========================================================================
            PAGE: AESTHETIC PROFILE & SETTINGS (ONLY PLACE TO SWITCH COURSES)
            ========================================================================= */}
        {active === "Settings" && (
          <ProfileSettingsPage
            key={settingsInitialTab}
            student={student}
            notes={notes}
            degreePrograms={DEGREE_PROGRAMS}
            careerPaths={CAREER_PATHS}
            currentDegreeProgram={currentDegreeProgram}
            currentCareer={currentCareer}
            degreeProgress={degreeProgress}
            degreeCompletedCount={degreeCompletedCount}
            totalModules={degreeModuleIds.length}
            syncStatus={syncStatus}
            lastSyncedAt={lastSyncedAt}
            initialTab={settingsInitialTab}
            onSaveProfile={(updated) => {
              saveStudent(updated);
              triggerBackgroundSync(updated, notes);
            }}
            onSelectDegree={(degreeId) => {
              handleSelectDegree(degreeId);
              openPage("Overview");
            }}
            onSelectCareer={(track) => selectCareerTrack(track)}
            onOpenAuthModal={() => setIsAuthModalOpen(true)}
            onAccountUpdate={handleAccountUpdate}
            onShowToast={showToast}
          />
        )}

        {/* =========================================================================
            PAGE: SPECIALIZED EXPERIENTIAL LAB (COURSE ISOLATED)
            ========================================================================= */}
        {active === "Specialized Lab" && (
          <div className="page-container">
            {selectedDegreeId === "btech-cs" && (
              <CodeStudioLab
                student={student}
                onAwardXp={(xp) => {
                  const updated = recordStudyEvent(student, "lab", xp);
                  saveStudent(updated);
                  triggerBackgroundSync(updated, notes);
                }}
                onSaveNote={(title, content, sub) =>
                  saveContentToNotes(title, content, sub)
                }
              />
            )}

            {selectedDegreeId === "mbbs" && (
              <Anatomy3DLab
                onAwardXp={(xp) => {
                  const updated = recordStudyEvent(student, "lab", xp);
                  saveStudent(updated);
                  triggerBackgroundSync(updated, notes);
                }}
                onSaveNote={(title, content, sub) =>
                  saveContentToNotes(title, content, sub)
                }
              />
            )}

            {selectedDegreeId === "llb" && (
              <MootCourtLab
                onAwardXp={(xp) => {
                  const updated = recordStudyEvent(student, "lab", xp);
                  saveStudent(updated);
                  triggerBackgroundSync(updated, notes);
                }}
                onSaveNote={(title, content, sub) =>
                  saveContentToNotes(title, content, sub)
                }
              />
            )}

            {selectedDegreeId === "mba" && (
              <FinanceLab
                onAwardXp={(xp) => {
                  const updated = recordStudyEvent(student, "lab", xp);
                  saveStudent(updated);
                  triggerBackgroundSync(updated, notes);
                }}
                onSaveNote={(title, content, sub) =>
                  saveContentToNotes(title, content, sub)
                }
              />
            )}

            {selectedDegreeId === "psychology" && (
              <PsychologyLab
                onAwardXp={(xp) => {
                  const updated = recordStudyEvent(student, "lab", xp);
                  saveStudent(updated);
                  triggerBackgroundSync(updated, notes);
                }}
                onSaveNote={(title, content, sub) =>
                  saveContentToNotes(title, content, sub)
                }
              />
            )}
          </div>
        )}

        {/* =========================================================================
            PAGE: ANATOMY ATELIER (MBBS COMPANION — SEPARATE FROM 3D ANATOMY LAB)
            ========================================================================= */}
        {active === "Anatomy Atelier" && selectedDegreeId === "mbbs" && (
          <AnatomyAtelierLab
            onAwardXp={(xp) => {
              const updated = recordStudyEvent(student, "lab", xp);
              saveStudent(updated);
              triggerBackgroundSync(updated, notes);
            }}
            onSaveNote={(title, content, sub) =>
              saveContentToNotes(title, content, sub)
            }
          />
        )}
      </main>

      {/* =========================================================================
          NOTE EDITOR MODAL
          ========================================================================= */}
      {isNoteEditorOpen && (
        <div
          className="note-modal-overlay"
          onClick={() => setIsNoteEditorOpen(false)}
        >
          <div className="note-modal" onClick={(e) => e.stopPropagation()}>
            <div className="note-modal-header">
              <h2>{editingNoteId !== null ? "Edit Study Note" : "Create Study Note"}</h2>
              <button
                className="note-modal-close"
                onClick={() => setIsNoteEditorOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="note-form">
              <div className="note-form-group">
                <label>Note Title</label>
                <input
                  type="text"
                  placeholder="e.g. Wiggers Diagram Pressures, Mens Rea Cases..."
                  value={noteTitle}
                  onChange={(e) => setNoteTitle(e.target.value)}
                />
              </div>

              <div className="note-form-group">
                <label>Academic Domain</label>
                <select
                  value={noteSubject}
                  onChange={(e) => setNoteSubject(e.target.value)}
                >
                  <option value="Medicine (MBBS)">Medicine (MBBS)</option>
                  <option value="Law (LLB)">Law (LLB)</option>
                  <option value="Business (MBA/BBA)">Business (MBA/BBA)</option>
                  <option value="Psychology">Psychology</option>
                  <option value="Engineering & AI">Engineering & AI</option>
                  <option value="Other">Other</option>
                </select>
              </div>

              <div className="note-form-group">
                <div className="note-content-header">
                  <label>Content (Markdown Supported)</label>
                  <button
                    type="button"
                    className="note-preview-toggle"
                    onClick={() => setShowMarkdownPreview((prev) => !prev)}
                  >
                    {showMarkdownPreview ? "✎ Edit Content" : "👁 Markdown Preview"}
                  </button>
                </div>

                {showMarkdownPreview ? (
                  <div className="note-markdown-preview markdown-content">
                    {noteContent.trim() ? (
                      <ReactMarkdown remarkPlugins={[remarkGfm]}>
                        {noteContent}
                      </ReactMarkdown>
                    ) : (
                      <p className="preview-empty">Nothing to preview yet.</p>
                    )}
                  </div>
                ) : (
                  <textarea
                    rows={8}
                    placeholder="Write key clinical findings, statutory citations, financial formulas, or algorithms..."
                    value={noteContent}
                    onChange={(e) => setNoteContent(e.target.value)}
                  />
                )}
              </div>

              <div className="note-modal-actions">
                <button
                  type="button"
                  className="note-cancel-button"
                  onClick={() => setIsNoteEditorOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="notes-add-button"
                  onClick={handleSaveNote}
                >
                  {editingNoteId !== null ? "Save Changes" : "Save Note"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          STUDENT PROFILE & ONBOARDING MODAL
          ========================================================================= */}
      {isProfileModalOpen && (
        <div
          className="note-modal-overlay"
          onClick={() => setIsProfileModalOpen(false)}
        >
          <div className="note-modal" onClick={(e) => e.stopPropagation()}>
            <div className="note-modal-header">
              <h2>Student Degree & Profile Settings</h2>
              <button
                className="note-modal-close"
                onClick={() => setIsProfileModalOpen(false)}
              >
                ✕
              </button>
            </div>

            <div className="note-form">
              <div className="note-form-group">
                <label>Student Full Name</label>
                <input
                  type="text"
                  value={profileForm.name}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, name: e.target.value })
                  }
                />
              </div>

              <div className="note-form-group">
                <label>Email / Campus Handle</label>
                <input
                  type="text"
                  value={profileForm.email}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, email: e.target.value })
                  }
                />
              </div>

              <div className="note-form-group">
                <label>Enrolled Degree Program</label>
                <select
                  value={profileForm.degreeId || selectedDegreeId}
                  onChange={(e) => {
                    const newProg = DEGREE_PROGRAMS.find((p) => p.id === e.target.value);
                    if (!newProg) return;
                    const newCareer =
                      CAREER_PATHS.find((cp) => cp.id === newProg.defaultCareer) ||
                      CAREER_PATHS.find((cp) => cp.degreeId === newProg.id) ||
                      CAREER_PATHS[0];

                    setProfileForm({
                      ...profileForm,
                      degreeId: newProg.id,
                      degree: newProg.title,
                      avatar: newProg.icon,
                      careerPath: newCareer.id,
                    });
                  }}
                >
                  {DEGREE_PROGRAMS.map((dp) => (
                    <option key={dp.id} value={dp.id}>
                      {dp.icon} {dp.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="note-form-group">
                <label>Specialized Career Path</label>
                <select
                  value={profileForm.careerPath}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, careerPath: e.target.value })
                  }
                >
                  {CAREER_PATHS.filter((cp) =>
                    profileForm.degreeId
                      ? cp.degreeId === profileForm.degreeId
                      : cp.degreeId === selectedDegreeId
                  ).map((cp) => (
                    <option key={cp.id} value={cp.id}>
                      {cp.icon} {cp.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="note-form-group">
                <label>Target Graduation Year</label>
                <input
                  type="text"
                  value={profileForm.gradYear}
                  onChange={(e) =>
                    setProfileForm({ ...profileForm, gradYear: e.target.value })
                  }
                />
              </div>

              <div className="note-modal-actions">
                <button
                  type="button"
                  className="note-cancel-button"
                  onClick={() => setIsProfileModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="notes-add-button"
                  onClick={() => {
                    saveStudent(profileForm);
                    if (profileForm.degreeId) {
                      handleSelectDegree(profileForm.degreeId);
                    }
                    setIsProfileModalOpen(false);
                  }}
                >
                  Save Profile Changes
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================================
          STUDENT CLOUD ACCOUNT & AUTHENTICATION HUB (OPTION C)
          ========================================================================= */}
      <AuthAccountModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        student={student}
        notes={notes}
        degreePrograms={DEGREE_PROGRAMS}
        careerPaths={CAREER_PATHS}
        onAccountUpdate={handleAccountUpdate}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
      />

      {/* =========================================================================
          FLOATING AI ASSISTANT IN LOWER RIGHT CORNER
          ========================================================================= */}
      <FloatingAIAssistant
        isOpen={isFloatingAssistantOpen}
        onToggle={() => setIsFloatingAssistantOpen((prev) => !prev)}
        student={student}
        currentDegreeProgram={currentDegreeProgram}
        currentCareer={currentCareer}
        messages={messages}
        onSendMessage={sendMessage}
        loading={loading}
        onSaveToNotes={saveContentToNotes}
        onNewChat={() =>
          setMessages([
            {
              role: "assistant",
              text: `New session started! I am your **Campus AI Tutor**, calibrated for **${currentCareer.title}** (${currentDegreeProgram.shortName}). How can I help you today?`,
            },
          ])
        }
        onOpenFullPage={() => {
          setIsFloatingAssistantOpen(false);
          openPage("AI Assistant");
        }}
      />

      {/* =========================================================================
          GLOBAL COMMAND PALETTE (CTRL + K / CMD + K)
          ========================================================================= */}
      <CommandPaletteModal
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        onNavigate={openPage}
        onSelectDegree={handleSelectDegree}
        onOpenNewNote={() => openNewNoteEditor()}
        onOpenAssistant={() => setIsFloatingAssistantOpen(true)}
        onTriggerSync={() => triggerBackgroundSync(student, notes)}
        degreePrograms={DEGREE_PROGRAMS}
        subjects={SUBJECTS}
        currentDegreeProgram={currentDegreeProgram}
      />

      {/* =========================================================================
          GLOBAL TOAST NOTIFICATIONS VIEWPORT
          ========================================================================= */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
