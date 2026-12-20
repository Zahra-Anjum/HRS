import { useCallback, useEffect, useRef, useState } from "react";
import { fetchEvidenceFile } from "../services/complaintService.js";

// Shows a case's evidence: photo thumbnails, a viewer for images / PDFs /
// audio / video / text, and downloads for everything. Files are fetched with
// the signed-in user's token (an <img src> can't send it), turned into local
// blob URLs, and released again when the page closes.

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function kindOf(mime = "") {
  if (mime === "image/heic" || mime === "image/heif") return "heic"; // most browsers can't display these
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("video/")) return "video";
  if (mime.startsWith("audio/")) return "audio";
  if (mime === "text/plain") return "text";
  return "document";
}

const KIND_LABEL = {
  image: "Photo",
  heic: "Photo (HEIC)",
  pdf: "PDF",
  video: "Video",
  audio: "Audio",
  text: "Text",
  document: "Document",
};

function FileIcon({ kind }) {
  const paths = {
    pdf: "M7 3h7l5 5v13H7z M14 3v5h5 M9.5 13h5 M9.5 16.5h5",
    video: "M4 6h11v12H4z M15 10l5-3v10l-5-3",
    audio: "M9 18V6l10-2v12 M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z M19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z",
    text: "M7 3h7l5 5v13H7z M14 3v5h5 M9.5 12h5 M9.5 15h5 M9.5 18h3",
    document: "M7 3h7l5 5v13H7z M14 3v5h5",
    heic: "M4 5h16v14H4z M4 15l4.5-4.5 4 4 2.5-2.5L20 17 M15.5 9.5a1 1 0 1 0 0-.01",
    image: "M4 5h16v14H4z M4 15l4.5-4.5 4 4 2.5-2.5L20 17 M15.5 9.5a1 1 0 1 0 0-.01",
  };
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm bg-paper-alt text-ink">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
        <path d={paths[kind] || paths.document} stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </span>
  );
}

function triggerDownload(url, name) {
  const a = document.createElement("a");
  a.href = url;
  a.download = name || "evidence";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function EvidenceGallery({ caseId, items = [] }) {
  const files = items.filter((i) => i.fileId);
  const notes = items.filter((i) => !i.fileId);
  const images = files.filter((f) => kindOf(f.mimeType) === "image");
  const others = files.filter((f) => kindOf(f.mimeType) !== "image");

  // fileId -> blob URL (cached so each file is only fetched once)
  const [urls, setUrls] = useState({});
  const [failed, setFailed] = useState({});
  const urlsRef = useRef({});
  const pendingRef = useRef({});

  const [viewerIndex, setViewerIndex] = useState(null); // index into `files`
  const [viewerError, setViewerError] = useState("");

  const load = useCallback(
    (fileId) => {
      if (urlsRef.current[fileId]) return Promise.resolve(urlsRef.current[fileId]);
      if (pendingRef.current[fileId]) return pendingRef.current[fileId];
      const p = fetchEvidenceFile(caseId, fileId)
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          urlsRef.current[fileId] = url;
          setUrls((prev) => ({ ...prev, [fileId]: url }));
          return url;
        })
        .catch((err) => {
          setFailed((prev) => ({ ...prev, [fileId]: err.message || "Couldn't load file." }));
          throw err;
        })
        .finally(() => {
          delete pendingRef.current[fileId];
        });
      pendingRef.current[fileId] = p;
      return p;
    },
    [caseId]
  );

  // Pre-load photo thumbnails.
  const imageIds = images.map((f) => f.fileId).join(",");
  useEffect(() => {
    if (!imageIds) return;
    imageIds.split(",").forEach((id) => load(id).catch(() => {}));
  }, [imageIds, load]);

  // Release blob URLs when leaving the page.
  useEffect(() => {
    const cache = urlsRef.current;
    return () => Object.values(cache).forEach((u) => URL.revokeObjectURL(u));
  }, []);

  const current = viewerIndex !== null ? files[viewerIndex] : null;

  // Load whatever is open in the viewer.
  useEffect(() => {
    if (!current) return;
    load(current.fileId).catch((err) => setViewerError(err.message || "Couldn't load file."));
  }, [current, load]);

  function openViewer(fileId) {
    setViewerError("");
    setViewerIndex(files.findIndex((f) => f.fileId === fileId));
  }

  const fileCount = files.length;
  const closeViewer = useCallback(() => setViewerIndex(null), []);
  const step = useCallback(
    (delta) => {
      setViewerError("");
      setViewerIndex((i) => (i === null ? i : (i + delta + fileCount) % fileCount));
    },
    [fileCount]
  );

  useEffect(() => {
    if (viewerIndex === null) return;
    function onKey(e) {
      if (e.key === "Escape") closeViewer();
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewerIndex, closeViewer, step]);

  function download(file) {
    load(file.fileId)
      .then((url) => triggerDownload(url, file.label))
      .catch(() => {});
  }

  if (items.length === 0) {
    return <p className="mt-2 text-sm text-text-soft">No evidence has been attached.</p>;
  }

  const currentUrl = current ? urls[current.fileId] : null;
  const currentKind = current ? kindOf(current.mimeType) : null;

  return (
    <div className="mt-3 space-y-4">
      {images.length > 0 && (
        <div>
          <p className="text-xs text-text-soft">
            {images.length} photo{images.length === 1 ? "" : "s"} &middot; click to enlarge
          </p>
          <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {images.map((f) => (
              <button
                key={f.fileId}
                type="button"
                onClick={() => openViewer(f.fileId)}
                className="group overflow-hidden rounded-sm border border-line bg-paper-alt text-left transition-colors hover:border-ink"
              >
                <div className="flex aspect-square items-center justify-center overflow-hidden bg-paper-alt">
                  {urls[f.fileId] ? (
                    <img
                      src={urls[f.fileId]}
                      alt={f.label}
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                  ) : failed[f.fileId] ? (
                    <span className="px-2 text-center text-xs text-red-700">Couldn't load</span>
                  ) : (
                    <span className="text-xs text-text-soft">Loading…</span>
                  )}
                </div>
                <div className="border-t border-line bg-white px-2.5 py-1.5">
                  <p className="truncate text-xs font-medium text-ink">{f.label}</p>
                  <p className="text-[11px] text-text-soft">{formatSize(f.size)}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {others.length > 0 && (
        <ul className="space-y-2">
          {others.map((f) => {
            const kind = kindOf(f.mimeType);
            const viewable = ["pdf", "video", "audio", "text"].includes(kind);
            return (
              <li key={f.fileId} className="flex items-center gap-3 rounded-sm border border-line bg-white px-3 py-2.5">
                <FileIcon kind={kind} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-ink">{f.label}</p>
                  <p className="text-xs text-text-soft">
                    {KIND_LABEL[kind]} &middot; {formatSize(f.size)}
                    {failed[f.fileId] && <span className="text-red-700"> &middot; {failed[f.fileId]}</span>}
                  </p>
                </div>
                {viewable && (
                  <button
                    type="button"
                    onClick={() => openViewer(f.fileId)}
                    className="rounded-sm border border-line px-3 py-1.5 text-xs font-medium text-ink hover:border-ink"
                  >
                    View
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => download(f)}
                  className="rounded-sm bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-ink-light"
                >
                  Download
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {notes.length > 0 && (
        <div>
          <p className="text-xs text-text-soft">
            {files.length > 0
              ? "Also described in the report (no file attached):"
              : "Described in the report — no files were uploaded with this case, so there is nothing to preview:"}
          </p>
          <ul className="mt-1.5 space-y-1.5">
            {notes.map((n, i) => (
              <li key={`${n.label}-${i}`} className="flex items-center gap-2 text-sm text-text-soft">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-line" aria-hidden="true" />
                {n.label}
              </li>
            ))}
          </ul>
        </div>
      )}

      {current && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Evidence: ${current.label}`}
          className="fixed inset-0 z-50 flex flex-col bg-ink/90"
          onClick={closeViewer}
        >
          <div
            className="flex items-center justify-between gap-3 px-4 py-3 text-paper sm:px-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{current.label}</p>
              <p className="text-xs text-paper/60">
                {KIND_LABEL[currentKind]} &middot; {formatSize(current.size)}
                {files.length > 1 && ` · ${viewerIndex + 1} of ${files.length}`}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => download(current)}
                className="rounded-sm border border-paper/30 px-3 py-1.5 text-xs font-medium hover:bg-paper/10"
              >
                Download
              </button>
              <button
                type="button"
                onClick={closeViewer}
                aria-label="Close viewer"
                className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-paper/10"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
                  <path d="M6 6 18 18M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </button>
            </div>
          </div>

          <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 pb-6 sm:px-14">
            {files.length > 1 && (
              <>
                <button
                  type="button"
                  aria-label="Previous file"
                  onClick={(e) => {
                    e.stopPropagation();
                    step(-1);
                  }}
                  className="absolute left-2 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-paper/10 text-paper hover:bg-paper/20"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
                    <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-label="Next file"
                  onClick={(e) => {
                    e.stopPropagation();
                    step(1);
                  }}
                  className="absolute right-2 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-paper/10 text-paper hover:bg-paper/20"
                >
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
                    <path d="m9 5 7 7-7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </>
            )}

            <div className="flex h-full w-full items-center justify-center" onClick={(e) => e.stopPropagation()}>
              {viewerError || failed[current.fileId] ? (
                <p className="rounded-sm bg-paper px-5 py-4 text-sm text-red-700">
                  {viewerError || failed[current.fileId]}
                </p>
              ) : !currentUrl ? (
                <p className="text-sm text-paper/70">Loading file…</p>
              ) : currentKind === "image" ? (
                <img src={currentUrl} alt={current.label} className="max-h-full max-w-full rounded-sm object-contain" />
              ) : currentKind === "pdf" || currentKind === "text" ? (
                <iframe src={currentUrl} title={current.label} className="h-full w-full max-w-4xl rounded-sm bg-white" />
              ) : currentKind === "video" ? (
                <video src={currentUrl} controls className="max-h-full max-w-full rounded-sm bg-black" />
              ) : currentKind === "audio" ? (
                <div className="w-full max-w-md rounded-sm bg-paper p-6">
                  <p className="mb-3 truncate text-sm font-medium text-ink">{current.label}</p>
                  <audio src={currentUrl} controls className="w-full" />
                </div>
              ) : (
                <div className="max-w-sm rounded-sm bg-paper p-6 text-center">
                  <p className="text-sm text-ink">This file type can't be previewed in the browser.</p>
                  <button
                    type="button"
                    onClick={() => download(current)}
                    className="mt-4 rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink-light"
                  >
                    Download to open
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default EvidenceGallery;
