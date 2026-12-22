import { useState, useRef, forwardRef } from "react";
import { getSuggestionsForCursor, applySuggestion } from "../../utils/codeSuggestions";
import "./SmartCodeTextarea.css";

const MIRROR_PROPS = [
  "boxSizing",
  "fontFamily",
  "fontSize",
  "fontStyle",
  "fontVariant",
  "fontWeight",
  "letterSpacing",
  "lineHeight",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "borderTopWidth",
  "borderRightWidth",
  "borderBottomWidth",
  "borderLeftWidth",
  "tabSize",
  "textIndent",
  "textTransform",
  "whiteSpace",
  "wordBreak",
  "overflowWrap",
];

function computeCaretScreenPos(textarea, caretIndex) {
  const rect = textarea.getBoundingClientRect();
  const cs = window.getComputedStyle(textarea);
  const mirror = document.createElement("div");

  mirror.style.position = "fixed";
  mirror.style.visibility = "hidden";
  mirror.style.top = "-9999px";
  mirror.style.left = "-9999px";
  mirror.style.width = `${textarea.clientWidth}px`;
  mirror.style.whiteSpace = cs.whiteSpace === "nowrap" ? "pre" : "pre-wrap";
  mirror.style.wordWrap = "break-word";
  MIRROR_PROPS.forEach((p) => {
    mirror.style[p] = cs[p];
  });

  mirror.textContent = textarea.value.slice(0, caretIndex);
  const marker = document.createElement("span");
  marker.textContent = textarea.value.slice(caretIndex, caretIndex + 1) || ".";
  mirror.appendChild(marker);
  document.body.appendChild(mirror);

  const markerOffsetLeft = marker.offsetLeft;
  const markerOffsetTop = marker.offsetTop;
  const lineH = parseFloat(cs.lineHeight) || (parseFloat(cs.fontSize) || 14) * 1.5;
  document.body.removeChild(mirror);

  const rawLeft = rect.left + markerOffsetLeft - textarea.scrollLeft;
  const rawTop = rect.top + markerOffsetTop - textarea.scrollTop + lineH + 4;

  const popupW = 290;
  const popupH = 264;
  const left = Math.min(Math.max(8, rawLeft), Math.max(8, window.innerWidth - popupW - 12));
  const top = rawTop + popupH > window.innerHeight - 8
    ? Math.max(8, rawTop - lineH - popupH - 8)
    : Math.max(8, rawTop);

  return { top, left };
}

/**
 * Drop-in <textarea> with strictly language-isolated autocomplete suggestions.
 */
const SmartCodeTextarea = forwardRef(function SmartCodeTextarea(
  {
    language,
    value,
    onChange,
    onKeyDown,
    onClick,
    onBlur,
    suggestionsEnabled = true,
    ...rest
  },
  forwardedRef
) {
  const localRef = useRef(null);
  const [menu, setMenu] = useState({
    open: false,
    forLang: language,
    langLabel: "",
    items: [],
    start: 0,
    activeIdx: 0,
    pos: { top: 0, left: 0 },
  });

  // Strict render-time isolation: hide popup immediately if active language changed
  const isMenuVisible = menu.open && menu.forLang === language && menu.items.length > 0;

  function setRefs(el) {
    localRef.current = el;
    if (typeof forwardedRef === "function") forwardedRef(el);
    else if (forwardedRef) forwardedRef.current = el;
  }

  function closeMenu() {
    setMenu((prev) => (prev.open ? { ...prev, open: false, items: [] } : prev));
  }

  function refreshMenu(nextVal, caretPos, forceOpen = false) {
    if (!suggestionsEnabled || !localRef.current) {
      closeMenu();
      return;
    }
    const result = getSuggestionsForCursor(nextVal, caretPos, language, forceOpen);
    if (!result.items.length) {
      closeMenu();
      return;
    }
    const pos = computeCaretScreenPos(localRef.current, caretPos);
    setMenu({
      open: true,
      forLang: language,
      langLabel: result.langLabel,
      items: result.items,
      start: result.start,
      activeIdx: 0,
      pos,
    });
  }

  function acceptSuggestion(item) {
    const el = localRef.current;
    if (!el || !item) return;
    const caret = el.selectionStart ?? value.length;
    const { nextValue, nextCaret } = applySuggestion(value, menu.start, caret, item);
    onChange({ target: { value: nextValue, selectionStart: nextCaret } });
    closeMenu();
    requestAnimationFrame(() => {
      if (localRef.current) {
        localRef.current.focus();
        localRef.current.selectionStart = nextCaret;
        localRef.current.selectionEnd = nextCaret;
      }
    });
  }

  function handleChange(e) {
    onChange(e);
    const el = e.target;
    refreshMenu(el.value, el.selectionStart ?? el.value.length, false);
  }

  function handleKeyDown(e) {
    // Manual trigger: Ctrl + Space
    if ((e.ctrlKey || e.metaKey) && e.code === "Space") {
      e.preventDefault();
      refreshMenu(e.target.value, e.target.selectionStart ?? 0, true);
      return;
    }

    if (isMenuVisible) {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setMenu((prev) => ({ ...prev, activeIdx: (prev.activeIdx + 1) % prev.items.length }));
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setMenu((prev) => ({ ...prev, activeIdx: (prev.activeIdx - 1 + prev.items.length) % prev.items.length }));
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        if (!e.ctrlKey && !e.metaKey) {
          e.preventDefault();
          acceptSuggestion(menu.items[menu.activeIdx]);
          return;
        }
      }
      if (e.key === "Escape") {
        e.preventDefault();
        closeMenu();
        return;
      }
    }

    if (onKeyDown) onKeyDown(e);
  }

  function handleClick(e) {
    closeMenu();
    if (onClick) onClick(e);
  }

  function handleBlur(e) {
    setTimeout(closeMenu, 120);
    if (onBlur) onBlur(e);
  }

  return (
    <div className="sct-wrapper">
      <textarea
        ref={setRefs}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onClick={handleClick}
        onBlur={handleBlur}
        {...rest}
      />

      {isMenuVisible && (
        <div
          className="sct-popup"
          style={{ top: `${menu.pos.top}px`, left: `${menu.pos.left}px` }}
          role="listbox"
          aria-label={`${menu.langLabel} suggestions`}
        >
          <div className="sct-popup-header">
            <span>{menu.langLabel} · Suggestions</span>
            <span className="sct-hint">Tab / Enter</span>
          </div>
          <div className="sct-list">
            {menu.items.map((item, idx) => (
              <button
                key={`${item.kind}-${item.label}-${idx}`}
                type="button"
                className={`sct-item ${idx === menu.activeIdx ? "active" : ""}`}
                role="option"
                aria-selected={idx === menu.activeIdx}
                onMouseDown={(ev) => {
                  ev.preventDefault();
                  acceptSuggestion(item);
                }}
                onMouseEnter={() => setMenu((prev) => ({ ...prev, activeIdx: idx }))}
              >
                <span className={`sct-kind ${item.kind.toLowerCase()}`}>{item.kind}</span>
                <span className="sct-label">{item.label}</span>
                <span className="sct-desc">{item.desc}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
});

export default SmartCodeTextarea;
