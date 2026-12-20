// JavaScript injected into the HRS UOK web frontend when it runs inside the
// mobile app's WebView. The web code itself is untouched — this script only
// adapts a few browser behaviours that a WebView doesn't provide on its own:
//
//  1. Downloads. The web app saves files (case PDFs, CSV exports, evidence,
//     "Download my data") by clicking <a download href="blob:...">. WebViews
//     ignore that, so we intercept the click, read the Blob in base64 chunks
//     and send it to React Native, which saves / opens / shares it natively.
//  2. PDF previews. The web app shows PDFs in an <iframe src="blob:...">.
//     Android's WebView can't render PDFs at all and iOS only shows page 1,
//     so the iframe shows an "Open PDF" card instead, which opens the full
//     document in the phone's PDF viewer.
//  3. The Android back button. It first closes whatever is open on the page
//     (evidence viewer, PDF viewer, chat assistant, mobile menu) before
//     navigating back, like a native app.
//  4. Small native-feel tweaks (no grey tap flash; no iOS zoom-on-focus).
//
// It is written as a plain string (not a stringified function) because the
// Hermes engine doesn't keep function source text in release builds.
// Everything is ES2015-level so it runs on older Android System WebViews.

/** Message types exchanged with WebAppScreen. */
export const BRIDGE = {
  READY: "ready",
  FILE_START: "file-start",
  FILE_CHUNK: "file-chunk",
  FILE_END: "file-end",
  FILE_ERROR: "file-error",
  BACK_RESULT: "back-result",
  OPEN_EXTERNAL: "open-external",
  TOAST: "toast",
};

/**
 * @param {{ platform: "android" | "ios" }} options
 * @returns {string} JavaScript source to pass to the WebView.
 */
export function buildInjectedScript({ platform }) {
  return `
(function () {
  if (window.__HRS_NATIVE__) { return; }

  var PLATFORM = ${JSON.stringify(platform)};
  // 768 KiB per chunk -> 1 MiB of base64. A multiple of 3 bytes, so every
  // chunk's base64 decodes on its own and can be appended to the file.
  var CHUNK_BYTES = 3 * 256 * 1024;
  var blobsByUrl = new Map();
  var transferSeq = 0;

  function post(message) {
    message.__hrs = 1;
    try {
      window.ReactNativeWebView.postMessage(JSON.stringify(message));
    } catch (e) {
      // Not inside the app (or the bridge isn't up yet) — nothing to do.
    }
  }

  // ---------------------------------------------------------------------
  // 1. Keep a reference to every Blob the page turns into a URL, so we can
  //    still read it after the page calls URL.revokeObjectURL() — the web
  //    app revokes immediately after a.click(), but reading is async.
  // ---------------------------------------------------------------------
  var originalCreateObjectURL = URL.createObjectURL;
  var originalRevokeObjectURL = URL.revokeObjectURL;

  URL.createObjectURL = function (object) {
    var url = originalCreateObjectURL.call(URL, object);
    try {
      if (object instanceof Blob) { blobsByUrl.set(url, object); }
    } catch (e) {}
    return url;
  };

  URL.revokeObjectURL = function (url) {
    originalRevokeObjectURL.call(URL, url);
    setTimeout(function () { blobsByUrl.delete(url); }, 120000);
  };

  function blobFromUrl(url) {
    var known = blobsByUrl.get(url);
    if (known) { return Promise.resolve(known); }
    return fetch(url).then(function (response) {
      if (!response.ok) { throw new Error("HTTP " + response.status); }
      return response.blob();
    });
  }

  var EXTENSIONS = {
    "application/pdf": ".pdf",
    "text/csv": ".csv",
    "application/json": ".json",
    "text/plain": ".txt",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/gif": ".gif",
    "image/webp": ".webp",
    "image/heic": ".heic",
    "video/mp4": ".mp4",
    "video/webm": ".webm",
    "video/quicktime": ".mov",
    "audio/mpeg": ".mp3",
    "audio/mp4": ".m4a",
    "audio/wav": ".wav",
    "audio/ogg": ".ogg",
    "application/msword": ".doc",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx"
  };

  function fileNameFor(name, mimeType) {
    var base = String(name || "").trim();
    var type = String(mimeType || "").split(";")[0].trim().toLowerCase();
    var ext = EXTENSIONS[type] || "";
    if (!base) { base = "download"; }
    if (ext && base.toLowerCase().slice(-ext.length) !== ext && !/\\.[a-z0-9]{2,5}$/i.test(base)) {
      base += ext;
    }
    return base;
  }

  function nameFromUrl(url) {
    try {
      var path = String(url).split(/[?#]/)[0];
      return decodeURIComponent(path.substring(path.lastIndexOf("/") + 1));
    } catch (e) {
      return "";
    }
  }

  // Streams a Blob to React Native as file-start, file-chunk..., file-end.
  // action: "download" (show Open / Save / Share) or "open" (open directly).
  function sendBlob(blob, name, action) {
    var id = "f" + Date.now().toString(36) + "-" + (++transferSeq);
    var mimeType = blob.type || "application/octet-stream";
    post({
      type: "file-start",
      id: id,
      name: fileNameFor(name, mimeType),
      mimeType: mimeType,
      size: blob.size,
      action: action
    });

    var offset = 0;
    var index = 0;
    function next() {
      if (offset >= blob.size) {
        post({ type: "file-end", id: id });
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var result = String(reader.result || "");
        var comma = result.indexOf(",");
        post({ type: "file-chunk", id: id, index: index, data: comma >= 0 ? result.slice(comma + 1) : "" });
        index += 1;
        offset += CHUNK_BYTES;
        next();
      };
      reader.onerror = function () {
        post({ type: "file-error", id: id, message: "Couldn't read the file." });
      };
      reader.readAsDataURL(blob.slice(offset, offset + CHUNK_BYTES));
    }
    next();
  }

  function handleDownload(href, name, action) {
    if (!href) { return; }
    if (/^(blob|data):/i.test(href)) {
      blobFromUrl(href)
        .then(function (blob) { sendBlob(blob, name, action); })
        .catch(function () {
          post({ type: "toast", message: "That file is no longer available — please try again." });
        });
      return;
    }
    // A regular http(s) link: fetch it with the page's own session, and if
    // that isn't possible, let the phone's browser handle it.
    fetch(href, { credentials: "include" })
      .then(function (response) {
        if (!response.ok) { throw new Error("HTTP " + response.status); }
        return response.blob();
      })
      .then(function (blob) { sendBlob(blob, name || nameFromUrl(href), action); })
      .catch(function () { post({ type: "open-external", url: href }); });
  }

  // Programmatic downloads: document.createElement("a") ... a.click()
  var originalAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.hasAttribute("download")) {
      handleDownload(this.href, this.getAttribute("download"), "download");
      return;
    }
    return originalAnchorClick.apply(this, arguments);
  };

  // Downloads the user taps directly: <a download href="...">
  document.addEventListener("click", function (event) {
    var target = event.target;
    var anchor = target && target.closest ? target.closest("a[download]") : null;
    if (!anchor) { return; }
    event.preventDefault();
    handleDownload(anchor.href, anchor.getAttribute("download"), "download");
  }, true);

  // ---------------------------------------------------------------------
  // 2. PDF previews: an <iframe src="blob:..."> holding a PDF becomes an
  //    "Open PDF" card (rendered with srcdoc, so the iframe keeps its size
  //    and the page's layout and React tree are left exactly as they are).
  // ---------------------------------------------------------------------
  var originalSetAttribute = Element.prototype.setAttribute;
  var originalRemoveAttribute = Element.prototype.removeAttribute;

  function isPdfBlobUrl(value) {
    if (typeof value !== "string" || value.slice(0, 5) !== "blob:") { return false; }
    var blob = blobsByUrl.get(value);
    return Boolean(blob && /^application\\/pdf/i.test(blob.type));
  }

  var PDF_CARD_HTML =
    '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<style>' +
    'html,body{margin:0;height:100%;background:#ffffff;font-family:-apple-system,system-ui,"Segoe UI",Roboto,sans-serif;color:#1e2c38}' +
    'body{display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;text-align:center}' +
    '.icon{width:56px;height:56px;margin:0 auto 14px;border-radius:12px;background:#eaf1f4;display:flex;align-items:center;justify-content:center}' +
    'h1{font-size:16px;font-weight:600;margin:0 0 6px;word-break:break-word}' +
    'p{font-size:13px;line-height:1.5;color:#55707d;margin:0 auto 18px;max-width:280px}' +
    'button{font:inherit;font-size:14px;font-weight:600;color:#f5f8fa;background:#0d2438;border:0;border-radius:6px;padding:12px 22px;min-width:160px}' +
    'button:active{background:#163a56}' +
    'button[disabled]{opacity:.6}' +
    '</style></head><body><div>' +
    '<div class="icon"><svg viewBox="0 0 24 24" width="28" height="28" fill="none"><path d="M7 3h7l5 5v13H7z M14 3v5h5 M9.5 13h5 M9.5 16.5h5" stroke="#0d2438" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></div>' +
    '<h1 id="t">PDF document</h1>' +
    '<p id="d"></p>' +
    '<button id="b" type="button">Open PDF</button>' +
    '</div></body></html>';

  function pdfNameFor(frame) {
    var title = (frame.getAttribute("title") || "document").trim();
    return /\\.pdf$/i.test(title) ? title : title + ".pdf";
  }

  // Fills in the card's text and wires its button from this (parent) page,
  // so it works even if the site sets a Content-Security-Policy.
  function wirePdfCard(frame) {
    if (!frame.__hrsPdfUrl) { return; }
    var doc;
    try { doc = frame.contentDocument; } catch (e) { return; }
    if (!doc) { return; }
    var title = doc.getElementById("t");
    var description = doc.getElementById("d");
    var button = doc.getElementById("b");
    if (!title || !description || !button || button.__hrsWired) { return; }
    button.__hrsWired = true;
    title.textContent = pdfNameFor(frame);
    description.textContent = PLATFORM === "android"
      ? "PDFs open in your phone's PDF viewer, where you can read, save or share them."
      : "Tap to open the full document.";
    button.addEventListener("click", function () {
      var url = frame.__hrsPdfUrl;
      if (!url) { return; }
      button.disabled = true;
      button.textContent = "Opening...";
      blobFromUrl(url)
        .then(function (blob) { sendBlob(blob, pdfNameFor(frame), "open"); })
        .catch(function () {
          post({ type: "toast", message: "That document is no longer available — please reopen it." });
        })
        .then(function () {
          setTimeout(function () {
            button.disabled = false;
            button.textContent = "Open PDF";
          }, 1500);
        });
    });
  }

  function showPdfCard(frame, url) {
    frame.__hrsPdfUrl = url;
    if (!frame.__hrsLoadListener) {
      frame.__hrsLoadListener = true;
      frame.addEventListener("load", function () { wirePdfCard(frame); });
    }
    if (frame.hasAttribute("src")) { originalRemoveAttribute.call(frame, "src"); }
    originalSetAttribute.call(frame, "srcdoc", PDF_CARD_HTML);
  }

  function clearPdfCard(frame) {
    if (!frame.__hrsPdfUrl) { return; }
    frame.__hrsPdfUrl = null;
    originalRemoveAttribute.call(frame, "srcdoc");
  }

  Element.prototype.setAttribute = function (name, value) {
    if (this instanceof HTMLIFrameElement && String(name).toLowerCase() === "src") {
      if (isPdfBlobUrl(String(value))) {
        showPdfCard(this, String(value));
        return;
      }
      clearPdfCard(this);
    }
    return originalSetAttribute.call(this, name, value);
  };

  var iframeSrc = Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype, "src");
  if (iframeSrc && iframeSrc.set && iframeSrc.configurable) {
    Object.defineProperty(HTMLIFrameElement.prototype, "src", {
      configurable: true,
      enumerable: iframeSrc.enumerable,
      get: function () {
        return this.__hrsPdfUrl || iframeSrc.get.call(this);
      },
      set: function (value) {
        if (isPdfBlobUrl(String(value))) {
          showPdfCard(this, String(value));
          return;
        }
        clearPdfCard(this);
        iframeSrc.set.call(this, value);
      }
    });
  }

  // ---------------------------------------------------------------------
  // 3. Android back button: close what's open on the page first.
  // ---------------------------------------------------------------------
  function isVisible(element) {
    return Boolean(element && (element.offsetWidth || element.offsetHeight || element.getClientRects().length));
  }

  function handleBack() {
    // Full-screen viewers (evidence, PDF) close on Escape.
    var modals = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
    for (var i = modals.length - 1; i >= 0; i--) {
      if (isVisible(modals[i])) {
        var escape = { key: "Escape", code: "Escape", keyCode: 27, which: 27, bubbles: true, cancelable: true };
        document.dispatchEvent(new KeyboardEvent("keydown", escape));
        return true;
      }
    }
    // Toggles that are currently open and offer to close themselves:
    // the chat assistant ("Close assistant") and mobile menus ("Close menu").
    var toggles = document.querySelectorAll('[aria-expanded="true"][aria-label]');
    for (var j = toggles.length - 1; j >= 0; j--) {
      var label = toggles[j].getAttribute("aria-label") || "";
      if (/close/i.test(label) && isVisible(toggles[j])) {
        toggles[j].click();
        return true;
      }
    }
    return false;
  }

  window.__HRS_NATIVE__ = {
    platform: PLATFORM,
    handleBack: function (requestId) {
      var handled = false;
      try { handled = handleBack(); } catch (e) {}
      post({ type: "back-result", requestId: requestId, handled: handled });
    }
  };

  // ---------------------------------------------------------------------
  // 4. Native-feel tweaks, applied once the document exists.
  // ---------------------------------------------------------------------
  function onReady() {
    try {
      var style = document.createElement("style");
      style.setAttribute("data-hrs-native", "");
      style.textContent = "*{-webkit-tap-highlight-color:transparent}";
      (document.head || document.documentElement).appendChild(style);

      if (PLATFORM === "ios") {
        // iOS zooms into any input with text under 16px when it's focused;
        // maximum-scale stops that (iOS still allows pinch-zoom).
        var viewport = document.querySelector('meta[name="viewport"]');
        if (viewport && !/maximum-scale/.test(viewport.content)) {
          viewport.content += ", maximum-scale=1";
        }
      }
    } catch (e) {}
    post({ type: "ready", path: location.pathname });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", onReady);
  } else {
    onReady();
  }
})();
true;
`;
}
