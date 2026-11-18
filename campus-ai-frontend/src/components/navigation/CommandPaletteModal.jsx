import { useState, useEffect, useMemo, useRef } from "react";

// Anatomical Quick Jumps (For Medical / 3D Lab)
const ANATOMY_SHORTCUTS = [
  { id: "right-clavicle", name: "Right Clavicle (Collarbone)", system: "Skeleton / V.A.N. Triad" },
  { id: "humerus-bone", name: "Right Humerus (Arm Bone)", system: "Skeleton / Radial Nerve Groove" },
  { id: "scapula-bone", name: "Scapula (Shoulder Blade)", system: "Skeleton / Scapular Anastomosis" },
  { id: "biceps-brachii", name: "Biceps Brachii Muscle", system: "Muscular / Musculocutaneous Nerve" },
  { id: "deltoid-muscle", name: "Deltoid Muscle", system: "Muscular / Axillary Nerve" },
  { id: "trapezius-muscle", name: "Trapezius (Spinal Accessory XI)", system: "Muscular / Neck & Shoulder Strut" },
  { id: "brachial-artery", name: "Brachial Artery", system: "Cardiovascular / Blood Pressure Landmark" },
  { id: "radial-nerve", name: "Radial Nerve (C5-T1)", system: "Nervous / Wrist Drop Pathway" },
];

export default function CommandPaletteModal({
  isOpen,
  onClose,
  onNavigate,
  onSelectDegree,
  onOpenNewNote,
  onOpenAssistant,
  onTriggerSync,
  degreePrograms = [],
  subjects = [],
  currentDegreeProgram,
}) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);

  // Focus input automatically on open without synchronous setState in effect
  useEffect(() => {
    if (isOpen && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isOpen]);

  // Build searchable commands & index
  const commandSections = useMemo(() => {
    const q = query.trim().toLowerCase();

    // Section 1: Quick Actions
    const quickActions = [
      {
        id: "act-new-note",
        title: "Create New Study Note",
        subtitle: "Add academic notes with markdown and tag categorization",
        category: "Quick Actions",
        icon: "📝",
        action: () => {
          onClose();
          onOpenNewNote();
        },
      },
      {
        id: "act-ai-assistant",
        title: "Open Campus AI Assistant",
        subtitle: "Context-aware tutor for medical, engineering & legal queries",
        category: "Quick Actions",
        icon: "💬",
        action: () => {
          onClose();
          onOpenAssistant();
        },
      },
      {
        id: "act-quiz-lab",
        title: "Generate AI Practice Quiz",
        subtitle: "Create randomized high-yield assessment with instant XP",
        category: "Quick Actions",
        icon: "⚡",
        action: () => {
          onClose();
          onNavigate("Quiz Lab");
        },
      },
      {
        id: "act-cloud-sync",
        title: "Synchronize Cloud Database",
        subtitle: "Backup notes, XP, and module completions to server",
        category: "Quick Actions",
        icon: "☁️",
        action: () => {
          onClose();
          onTriggerSync();
        },
      },
    ].filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    });

    // Section 2: Core Workspace Navigation
    const navigationPages = [
      {
        id: "nav-overview",
        title: "Academic Overview",
        subtitle: "Course switcher, core study material, and curriculum progress",
        category: "Workspace Navigation",
        icon: "⌂",
        action: () => {
          onClose();
          onNavigate("Overview");
        },
      },
      {
        id: "nav-study-hub",
        title: "Study Hub (All Core Subjects)",
        subtitle: `Browse all ${subjects.length} subjects and modules`,
        category: "Workspace Navigation",
        icon: "📚",
        action: () => {
          onClose();
          onNavigate("Study Hub");
        },
      },
      {
        id: "nav-anatomy-lab",
        title: "3D Anatomy Lab",
        subtitle: "Interactive 3D body atlas with bones, muscles, V.A.N. triads",
        category: "Workspace Navigation",
        icon: "🧬",
        action: () => {
          onClose();
          onSelectDegree("mbbs");
          onNavigate("Specialized Lab");
        },
      },
      {
        id: "nav-code-studio",
        title: "Algorithmic Code Studio",
        subtitle: "Live Python compiler, LeetCode algorithms, and DSA visualizer",
        category: "Workspace Navigation",
        icon: "💻",
        action: () => {
          onClose();
          onSelectDegree("btech-cs");
          onNavigate("Specialized Lab");
        },
      },
      {
        id: "nav-moot-court",
        title: "Appellate Moot Court Arena",
        subtitle: "Constitutional & Criminal trial simulator with judicial bench",
        category: "Workspace Navigation",
        icon: "⚖️",
        action: () => {
          onClose();
          onSelectDegree("llb");
          onNavigate("Specialized Lab");
        },
      },
      {
        id: "nav-finance-lab",
        title: "Finance & DCF Valuation Lab",
        subtitle: "DCF modeler, WACC sensitivity analysis & corporate buy/sell",
        category: "Workspace Navigation",
        icon: "📈",
        action: () => {
          onClose();
          onSelectDegree("mba");
          onNavigate("Specialized Lab");
        },
      },
      {
        id: "nav-psychology-lab",
        title: "DSM-5 Consultation Lab",
        subtitle: "Differential diagnosis simulator & CBT restructuring",
        category: "Workspace Navigation",
        icon: "🧠",
        action: () => {
          onClose();
          onSelectDegree("psychology");
          onNavigate("Specialized Lab");
        },
      },
      {
        id: "nav-notes",
        title: "My Study Notes",
        subtitle: "Manage personal revision notebooks, search tags & export",
        category: "Workspace Navigation",
        icon: "▤",
        action: () => {
          onClose();
          onNavigate("My Notes");
        },
      },
      {
        id: "nav-career-paths",
        title: "Career Paths & Specializations",
        subtitle: "Industry roles and target university qualifications",
        category: "Workspace Navigation",
        icon: "🧭",
        action: () => {
          onClose();
          onNavigate("Career Paths");
        },
      },
    ].filter((item) => {
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
      );
    });

    // Section 3: Switch University Degrees
    const degreeSwitches = degreePrograms
      .map((dp) => ({
        id: `deg-${dp.id}`,
        title: `Switch to ${dp.shortName}`,
        subtitle: `${dp.title} (${dp.years} Program)`,
        category: "Degree Programs",
        icon: dp.icon,
        action: () => {
          onClose();
          onSelectDegree(dp.id);
          onNavigate("Overview");
        },
      }))
      .filter((item) => {
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.subtitle.toLowerCase().includes(q)
        );
      });

    // Section 4: 3D Anatomical Structures (Bones, Muscles, Nerves)
    const anatomyItems = ANATOMY_SHORTCUTS.filter((item) => {
      if (!q) return false; // only show when actively searching
      return (
        item.name.toLowerCase().includes(q) ||
        item.system.toLowerCase().includes(q) ||
        q.includes("anat") ||
        q.includes("bone") ||
        q.includes("muscle")
      );
    }).map((item) => ({
      id: `anat-${item.id}`,
      title: item.name,
      subtitle: `${item.system} · Open in 3D Anatomy Lab`,
      category: "3D Anatomy Structures",
      icon: "🦴",
      action: () => {
        onClose();
        onSelectDegree("mbbs");
        onNavigate("Specialized Lab");
      },
    }));

    // Section 5: Core Subjects & Syllabus Modules
    const subjectMatches = subjects
      .filter((sub) => {
        if (!q) return false;
        const matchesTitle = sub.title.toLowerCase().includes(q);
        const matchesCat = sub.category.toLowerCase().includes(q);
        const matchesDesc = sub.description.toLowerCase().includes(q);
        const matchesModule = sub.modules.some(
          (m) =>
            m.title.toLowerCase().includes(q) ||
            m.summary.toLowerCase().includes(q)
        );
        return matchesTitle || matchesCat || matchesDesc || matchesModule;
      })
      .slice(0, 8)
      .map((sub) => ({
        id: `sub-${sub.id}`,
        title: sub.title,
        subtitle: `${sub.category} · ${sub.modules.length} Modules · ${sub.level}`,
        category: "Syllabus Subjects & Modules",
        icon: sub.icon,
        action: () => {
          onClose();
          onSelectDegree(sub.degreeId);
          onNavigate("Study Hub", sub.id);
        },
      }));

    const sections = [];
    if (quickActions.length > 0) sections.push({ name: "Quick Actions", items: quickActions });
    if (anatomyItems.length > 0) sections.push({ name: "3D Anatomy Structures", items: anatomyItems });
    if (subjectMatches.length > 0) sections.push({ name: "Subjects & Modules", items: subjectMatches });
    if (navigationPages.length > 0) sections.push({ name: "Navigation & Labs", items: navigationPages });
    if (degreeSwitches.length > 0) sections.push({ name: "Academic Degrees", items: degreeSwitches });

    return sections;
  }, [
    query,
    subjects,
    degreePrograms,
    onClose,
    onNavigate,
    onSelectDegree,
    onOpenNewNote,
    onOpenAssistant,
    onTriggerSync,
  ]);

  // Flattened list for indexed keyboard arrow navigation
  const flattenedItems = useMemo(() => {
    return commandSections.flatMap((s) => s.items);
  }, [commandSections]);

  // Derive bounded selection index during render (no setState in effect)
  const activeIndex = useMemo(() => {
    if (flattenedItems.length === 0) return 0;
    return Math.min(Math.max(0, selectedIndex), flattenedItems.length - 1);
  }, [flattenedItems.length, selectedIndex]);

  // Scroll active item into view
  useEffect(() => {
    if (!listRef.current) return;
    const activeEl = listRef.current.querySelector(".command-item.selected");
    if (activeEl) {
      activeEl.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex]);

  // Handle keyboard events (Arrow keys, Enter, Escape)
  const handleKeyDown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        flattenedItems.length === 0 ? 0 : (prev + 1) % flattenedItems.length
      );
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex((prev) =>
        flattenedItems.length === 0
          ? 0
          : (prev - 1 + flattenedItems.length) % flattenedItems.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (flattenedItems[activeIndex]) {
        flattenedItems[activeIndex].action();
      }
    }
  };

  if (!isOpen) return null;

  let globalIndexTracker = 0;

  return (
    <div className="command-palette-backdrop" onClick={onClose} role="presentation">
      <div
        className="command-palette-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Universal Command Palette"
      >
        {/* Top Search Input Box */}
        <div className="command-search-header">
          <span className="command-search-icon">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.35-4.35" />
            </svg>
          </span>
          <input
            ref={inputRef}
            type="text"
            className="command-search-input"
            placeholder="Type a command, subject, 3D anatomy part, or jump to page..."
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
          />
          {query ? (
            <button
              type="button"
              className="command-search-clear"
              onClick={() => {
                setQuery("");
                if (inputRef.current) inputRef.current.focus();
              }}
              title="Clear search"
            >
              ✕
            </button>
          ) : (
            <span className="command-esc-badge" onClick={onClose}>
              ESC
            </span>
          )}
        </div>

        {/* Scrollable Command Results List */}
        <div className="command-results-list" ref={listRef}>
          {flattenedItems.length === 0 ? (
            <div className="command-empty-state">
              <span className="command-empty-icon">🔍</span>
              <p>No matching commands or academic topics found for &quot;{query}&quot;</p>
              <span className="command-empty-hint">
                Try searching for &quot;Anatomy&quot;, &quot;Clavicle&quot;, &quot;Python&quot;, &quot;Notes&quot;, or &quot;Quiz&quot;
              </span>
            </div>
          ) : (
            commandSections.map((section) => (
              <div key={section.name} className="command-section-group">
                <div className="command-section-title">{section.name}</div>
                {section.items.map((item) => {
                  const itemIndex = globalIndexTracker++;
                  const isSelected = itemIndex === activeIndex;
                  return (
                    <div
                      key={item.id}
                      className={`command-item ${isSelected ? "selected" : ""}`}
                      onClick={() => item.action()}
                      onMouseEnter={() => setSelectedIndex(itemIndex)}
                      role="button"
                      tabIndex={-1}
                    >
                      <span className="command-item-icon">{item.icon}</span>
                      <div className="command-item-content">
                        <div className="command-item-title">{item.title}</div>
                        <div className="command-item-subtitle">{item.subtitle}</div>
                      </div>
                      <span className="command-item-action-hint">
                        {isSelected ? "Press ↵" : "Jump"}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Modal Bottom Keyboard Guide */}
        <div className="command-palette-footer">
          <div className="command-footer-hints">
            <span className="command-hint-item">
              <kbd>↑</kbd> <kbd>↓</kbd> to navigate
            </span>
            <span className="command-hint-item">
              <kbd>↵</kbd> to select
            </span>
            <span className="command-hint-item">
              <kbd>esc</kbd> to exit
            </span>
          </div>
          <div className="command-footer-status">
            Current: <strong>{currentDegreeProgram?.shortName || "MBBS"}</strong>
          </div>
        </div>
      </div>
    </div>
  );
}
