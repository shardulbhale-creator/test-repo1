/**
 * Shared resilient HTML/CSS/JS preview builder for Campus AI Code Playground
 * and Campus Projects.
 *
 * Guarantees:
 * - Works with full HTML documents, partial bodies, or bare snippets (<img />, <h1>, etc.).
 * - Sets <meta name="referrer" content="no-referrer"> so external image/video links load cleanly.
 * - Escapes accidental </script> inside user JS and wraps execution in try/catch.
 * - Reports broken image/video URLs cleanly to the console bridge without crashing the page.
 */

export function buildWebPreviewSrcDoc(html = "", css = "", js = "", postSource = "campus-web-preview") {
  const safeHtml = String(html || "");
  const safeCss = String(css || "").replace(/<\/style/gi, "<\\/style");
  const safeJs = String(js || "").replace(/<\/script/gi, "<\\/script");

  const headInject = `<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<meta name="referrer" content="no-referrer" />
<style data-campus-base="true">
  img, video { max-width: 100%; height: auto; }
  iframe { max-width: 100%; border: 0; }
</style>
<style>${safeCss}</style>
<script>
(function () {
  var SOURCE = ${JSON.stringify(postSource)};
  function fmt(args) {
    return Array.prototype.map.call(args, function (a) {
      if (a instanceof Error) return a.name + ": " + a.message;
      if (typeof a === "object" && a !== null) {
        try { return JSON.stringify(a); } catch (e) { return String(a); }
      }
      return String(a);
    }).join(" ");
  }
  function send(level, args) {
    try {
      window.parent.postMessage({ source: SOURCE, type: "ccbp-console", level: level, text: fmt(args), message: fmt(args) }, "*");
    } catch (e) {}
  }
  ["log", "info", "warn", "error"].forEach(function (fn) {
    var orig = console[fn];
    console[fn] = function () {
      send(fn, arguments);
      if (orig) orig.apply(console, arguments);
    };
  });
  window.addEventListener("error", function (e) {
    var t = e.target;
    if (t && (t.tagName === "IMG" || t.tagName === "VIDEO" || t.tagName === "SOURCE")) {
      send("warn", ["Media failed to load:", t.src || t.currentSrc || "(empty src)", "— check the link or upload the image directly."]);
      return;
    }
    if (e.message) send("error", [e.message]);
  }, true);
  window.addEventListener("unhandledrejection", function (e) {
    send("error", ["Unhandled Promise:", e.reason && e.reason.message ? e.reason.message : String(e.reason)]);
  });
})();
</script>`;

  const scriptInject = safeJs.trim()
    ? `<script>
(function () {
  try {
${safeJs}
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
  }
})();
</script>`
    : "";

  // Case 1: Full HTML with </head> and </body>
  let doc = safeHtml;
  const hasHeadClose = /<\/head>/i.test(doc);
  const hasBodyOpen = /<body[^>]*>/i.test(doc);
  const hasBodyClose = /<\/body>/i.test(doc);
  const hasHtmlOpen = /<html[^>]*>/i.test(doc);

  if (hasHeadClose && hasBodyClose) {
    return doc
      .replace(/<\/head>/i, () => `${headInject}\n</head>`)
      .replace(/<\/body>/i, () => `${scriptInject}\n</body>`);
  }

  // Case 2: Has <body> without </head>
  if (hasBodyOpen) {
    if (hasHeadClose) {
      doc = doc.replace(/<\/head>/i, () => `${headInject}\n</head>`);
    } else if (hasHtmlOpen) {
      doc = doc.replace(/<html[^>]*>/i, (m) => `${m}\n<head>\n<meta charset="utf-8" />\n${headInject}\n</head>`);
    } else {
      doc = `<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8" />\n${headInject}\n</head>\n${doc}\n</html>`;
    }
    if (hasBodyClose) {
      return doc.replace(/<\/body>/i, () => `${scriptInject}\n</body>`);
    }
    return `${doc}\n${scriptInject}`;
  }

  // Case 3: Bare HTML snippet (e.g. just <img src="..." /> or <h1>Hello</h1>)
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
${headInject}
</head>
<body>
${doc}
${scriptInject}
</body>
</html>`;
}

/**
 * Converts a YouTube URL (watch, short, youtu.be, embed) to an embeddable URL.
 * Returns null if the URL is not a YouTube link.
 */
export function getYouTubeEmbedUrl(rawUrl = "") {
  const url = rawUrl.trim();
  if (!url) return null;
  try {
    const parsed = new URL(url.startsWith("http") ? url : `https://${url}`);
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    if (host === "youtu.be") {
      const id = parsed.pathname.slice(1).split("/")[0];
      return id ? `https://www.youtube.com/embed/${id}` : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      if (parsed.pathname.startsWith("/embed/")) {
        return `https://www.youtube.com${parsed.pathname}`;
      }
      if (parsed.pathname.startsWith("/shorts/")) {
        const id = parsed.pathname.split("/shorts/")[1]?.split("/")[0];
        return id ? `https://www.youtube.com/embed/${id}` : null;
      }
      const v = parsed.searchParams.get("v");
      if (v) return `https://www.youtube.com/embed/${v}`;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Inserts an HTML snippet cleanly inside the active HTML code:
 * - Right before </body> if present
 * - Otherwise appended at the end
 */
export function insertSnippetIntoHtml(html = "", snippet = "") {
  const cleanSnippet = `  ${snippet.trim().replace(/\n/g, "\n  ")}`;
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, () => `${cleanSnippet}\n</body>`);
  }
  return html.trim() ? `${html.trimEnd()}\n\n${snippet.trim()}\n` : `${snippet.trim()}\n`;
}
