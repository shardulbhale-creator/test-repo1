import { useState, useRef } from "react";
import { getYouTubeEmbedUrl } from "../../utils/webPreviewBuilder";
import "./MediaInsertModal.css";

function isSafeUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("data:image/")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export default function MediaInsertModal({ isOpen, onClose, onInsert }) {
  const [tab, setTab] = useState("image-url"); // 'image-url' | 'upload' | 'video'
  const [imageUrl, setImageUrl] = useState("");
  const [altText, setAltText] = useState("My Image");
  const [widthStyle, setWidthStyle] = useState("420px");
  const [borderRadius, setBorderRadius] = useState("12px");

  const [uploadDataUrl, setUploadDataUrl] = useState("");
  const [uploadFileName, setUploadFileName] = useState("");
  const [uploadError, setUploadError] = useState("");

  const [videoUrl, setVideoUrl] = useState("");
  const [videoCaption, setVideoCaption] = useState("");
  const [autoplayMute, setAutoplayMute] = useState(false);

  const fileInputRef = useRef(null);

  if (!isOpen) return null;

  const ytEmbed = getYouTubeEmbedUrl(videoUrl);
  const imageValid = isSafeUrl(imageUrl);
  const videoValid = Boolean(ytEmbed || isSafeUrl(videoUrl));

  function handleLocalFile(e) {
    setUploadError("");
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setUploadError("Please select a valid image file (.png, .jpg, .webp, .gif).");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = reader.result;
      // Resize large photos on canvas so they render fast and persist cleanly in localStorage
      const img = new Image();
      img.onload = () => {
        const maxWidth = 960;
        let w = img.width;
        let h = img.height;
        if (w > maxWidth) {
          h = Math.round((h * maxWidth) / w);
          w = maxWidth;
        }
        try {
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const outMime = file.type === "image/png" && file.size < 250_000 ? "image/png" : "image/jpeg";
          const compressed = canvas.toDataURL(outMime, 0.85);
          setUploadDataUrl(compressed);
          setUploadFileName(file.name);
        } catch {
          setUploadDataUrl(String(rawDataUrl));
          setUploadFileName(file.name);
        }
      };
      img.onerror = () => setUploadError("Could not read this image file.");
      img.src = String(rawDataUrl);
    };
    reader.onerror = () => setUploadError("Failed to load file.");
    reader.readAsDataURL(file);
  }

  function buildSnippet() {
    const safeAlt = (altText || "Image").replace(/"/g, "&quot;");
    const styleAttr = `width: ${widthStyle}; max-width: 100%; height: auto; border-radius: ${borderRadius}; display: block; margin: 12px auto;`;

    if (tab === "image-url") {
      if (!imageValid) return "";
      return `<img src="${imageUrl.trim()}" alt="${safeAlt}" style="${styleAttr}" />`;
    }

    if (tab === "upload") {
      if (!uploadDataUrl) return "";
      return `<img src="${uploadDataUrl}" alt="${safeAlt}" style="${styleAttr}" />`;
    }

    if (!videoValid) return "";
    if (ytEmbed) {
      const cap = videoCaption.trim()
        ? `\n  <p style="text-align:center;color:#475569;font-size:13px;margin-top:6px;">${videoCaption.trim()}</p>`
        : "";
      return `<div style="max-width: 640px; margin: 14px auto;">
  <div style="position: relative; padding-bottom: 56.25%; height: 0; overflow: hidden; border-radius: ${borderRadius};">
    <iframe src="${ytEmbed}" title="${videoCaption.trim() || "Video"}" style="position: absolute; top: 0; left: 0; width: 100%; height: 100%; border: 0;" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
  </div>${cap}
</div>`;
    }

    const flags = autoplayMute ? "controls autoplay muted loop playsinline" : "controls playsinline";
    return `<video ${flags} style="width: ${widthStyle}; max-width: 100%; border-radius: ${borderRadius}; display: block; margin: 14px auto;">
  <source src="${videoUrl.trim()}" />
  Your browser does not support HTML5 video.
</video>`;
  }

  function handleConfirm() {
    const snippet = buildSnippet();
    if (!snippet) return;
    onInsert(snippet);
    setImageUrl("");
    setUploadDataUrl("");
    setUploadFileName("");
    setVideoUrl("");
    setVideoCaption("");
    onClose();
  }

  const canInsert =
    (tab === "image-url" && imageValid) ||
    (tab === "upload" && Boolean(uploadDataUrl)) ||
    (tab === "video" && videoValid);

  return (
    <div className="mim-backdrop" onClick={onClose}>
      <div className="mim-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Insert Image or Video">
        <div className="mim-header">
          <div>
            <h3>🖼️ Insert Image / Video</h3>
            <p>Paste a direct link or upload a photo — it renders immediately in your output preview.</p>
          </div>
          <button type="button" className="mim-close" onClick={onClose} aria-label="Close">✕</button>
        </div>

        <div className="mim-tabs">
          <button
            type="button"
            className={tab === "image-url" ? "active" : ""}
            onClick={() => setTab("image-url")}
          >
            🔗 Image URL
          </button>
          <button
            type="button"
            className={tab === "upload" ? "active" : ""}
            onClick={() => setTab("upload")}
          >
            📁 Upload Photo
          </button>
          <button
            type="button"
            className={tab === "video" ? "active" : ""}
            onClick={() => setTab("video")}
          >
            🎬 Video / YouTube
          </button>
        </div>

        <div className="mim-body">
          {tab === "image-url" && (
            <>
              <label className="mim-field">
                <span>Image Link (https://...)</span>
                <input
                  type="url"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://images.unsplash.com/photo-1518770660439-4636190af475?w=800"
                  autoFocus
                />
              </label>

              <div className="mim-row-2">
                <label className="mim-field">
                  <span>Alt Text</span>
                  <input
                    type="text"
                    value={altText}
                    onChange={(e) => setAltText(e.target.value)}
                    placeholder="Description of image"
                  />
                </label>
                <label className="mim-field">
                  <span>Width</span>
                  <select value={widthStyle} onChange={(e) => setWidthStyle(e.target.value)}>
                    <option value="100%">Full Width (100%)</option>
                    <option value="520px">Large (520px)</option>
                    <option value="420px">Medium (420px)</option>
                    <option value="280px">Small (280px)</option>
                  </select>
                </label>
              </div>

              <div className="mim-preview-box">
                {imageValid ? (
                  <img
                    src={imageUrl.trim()}
                    alt={altText}
                    referrerPolicy="no-referrer"
                    style={{ maxWidth: "100%", maxHeight: 160, borderRadius }}
                  />
                ) : (
                  <span className="mim-preview-empty">
                    {imageUrl.trim()
                      ? "Please enter a valid http:// or https:// image URL."
                      : "Image live preview will appear here."}
                  </span>
                )}
              </div>
            </>
          )}

          {tab === "upload" && (
            <>
              <div
                className="mim-dropzone"
                onClick={() => fileInputRef.current?.click()}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLocalFile}
                  hidden
                />
                <div className="mim-drop-icon">📤</div>
                <strong>{uploadFileName || "Click to choose an image from your device"}</strong>
                <small>PNG, JPG, WebP or GIF — auto-resized for instant preview</small>
              </div>

              {uploadError && <div className="mim-error">{uploadError}</div>}

              <div className="mim-row-2">
                <label className="mim-field">
                  <span>Alt Text</span>
                  <input
                    type="text"
                    value={altText}
                    onChange={(e) => setAltText(e.target.value)}
                  />
                </label>
                <label className="mim-field">
                  <span>Rounded Corners</span>
                  <select value={borderRadius} onChange={(e) => setBorderRadius(e.target.value)}>
                    <option value="0px">Sharp (0px)</option>
                    <option value="12px">Rounded (12px)</option>
                    <option value="20px">Soft (20px)</option>
                    <option value="999px">Circle / Pill</option>
                  </select>
                </label>
              </div>

              {uploadDataUrl && (
                <div className="mim-preview-box">
                  <img
                    src={uploadDataUrl}
                    alt={altText}
                    style={{ maxWidth: "100%", maxHeight: 160, borderRadius }}
                  />
                </div>
              )}
            </>
          )}

          {tab === "video" && (
            <>
              <label className="mim-field">
                <span>Video URL (.mp4 / .webm) or YouTube Link</span>
                <input
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://youtu.be/... or https://example.com/video.mp4"
                  autoFocus
                />
              </label>

              <div className="mim-row-2">
                <label className="mim-field">
                  <span>Caption (optional)</span>
                  <input
                    type="text"
                    value={videoCaption}
                    onChange={(e) => setVideoCaption(e.target.value)}
                    placeholder="My demo video"
                  />
                </label>
                {!ytEmbed && (
                  <label className="mim-checkbox-field">
                    <input
                      type="checkbox"
                      checked={autoplayMute}
                      onChange={(e) => setAutoplayMute(e.target.checked)}
                    />
                    <span>Autoplay muted &amp; loop</span>
                  </label>
                )}
              </div>

              <div className="mim-preview-box">
                {ytEmbed ? (
                  <div className="mim-yt-badge">
                    ✅ YouTube link detected — will embed responsive player:
                    <code>{ytEmbed}</code>
                  </div>
                ) : videoValid ? (
                  <video src={videoUrl.trim()} controls style={{ maxWidth: "100%", maxHeight: 160, borderRadius }} />
                ) : (
                  <span className="mim-preview-empty">
                    Supports direct <code>.mp4</code>/<code>.webm</code> links &amp; YouTube watch/shorts/share links.
                  </span>
                )}
              </div>
            </>
          )}
        </div>

        <div className="mim-footer">
          <button type="button" className="mim-btn ghost" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="mim-btn primary"
            disabled={!canInsert}
            onClick={handleConfirm}
          >
            {tab === "video" ? "Insert Video & Run Preview" : "Insert Image & Run Preview"}
          </button>
        </div>
      </div>
    </div>
  );
}
