import { useEffect } from "react";

// Full-screen preview of a generated PDF (blob URL) with Download + Close.
function PdfViewerModal({ url, filename, title, onClose }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function download() {
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "document.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex flex-col bg-ink/90" onClick={onClose}>
      <div className="flex items-center justify-between gap-3 px-4 py-3 text-paper sm:px-6" onClick={(e) => e.stopPropagation()}>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{title}</p>
          <p className="text-xs text-paper/60">{filename}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={download}
            className="rounded-sm border border-paper/30 px-3 py-1.5 text-xs font-medium hover:bg-paper/10"
          >
            Download PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-paper/10"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
              <path d="M6 6 18 18M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>
      <div className="flex min-h-0 flex-1 justify-center px-4 pb-6 sm:px-10" onClick={(e) => e.stopPropagation()}>
        <iframe src={url} title={title} className="h-full w-full max-w-5xl rounded-sm bg-white" />
      </div>
    </div>
  );
}

export default PdfViewerModal;
