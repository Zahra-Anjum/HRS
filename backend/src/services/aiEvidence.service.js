// -----------------------------------------------------------------------
// Everything on file, prepared for the AI agent to examine.
//
//  * Uploaded evidence files are decrypted and sent to Gemini as the files
//    themselves: photos/screenshots, PDFs, audio and video. Word (.docx)
//    and text files are sent as their text. Files Gemini can't read (old
//    .doc, GIF) are listed as "not readable" so the decision says so.
//  * Small files go inline in the request; large ones are uploaded through
//    the Gemini Files API and deleted again as soon as the call is done.
//  * Witness statements (without the witness's name or contact details)
//    and the complainant's replies to the committee's questions are added
//    as text. E-mail addresses, phone numbers and registration numbers are
//    masked in all text.
//
// Turn off with AI_READ_EVIDENCE=false — the AI then sees evidence labels
// only, as before. Without a Gemini key nothing is sent anywhere.
// -----------------------------------------------------------------------

const env = require("../config/env");
const logger = require("../utils/logger");
const WitnessLink = require("../models/WitnessLink");
const CaseMessage = require("../models/CaseMessage");
const { readEvidenceBuffer } = require("./evidence.service");
const { docxToText } = require("../utils/docxText");

const MB = 1024 * 1024;
const INLINE_BUDGET = 60 * MB; // raw bytes sent inline per request (base64 → ~80 MB, under the 100 MB request limit)
const INLINE_PDF_BUDGET = 35 * MB; // PDFs have a lower inline ceiling (50 MB)
const INLINE_SINGLE_MAX = 18 * MB; // anything bigger goes through the Files API
const TEXT_MAX = 20000; // characters of text kept per document

// What Gemini can read, and the MIME type to send it as.
const GEMINI_MIME = {
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
  "image/heic": "image/heic",
  "image/heif": "image/heif",
  "application/pdf": "application/pdf",
  "audio/mpeg": "audio/mp3",
  "audio/wav": "audio/wav",
  "audio/x-wav": "audio/wav",
  "audio/ogg": "audio/ogg",
  "audio/aac": "audio/aac",
  "audio/mp4": "audio/aac", // .m4a is AAC audio
  "audio/x-m4a": "audio/aac",
  "audio/webm": "audio/webm",
  "video/mp4": "video/mp4",
  "video/webm": "video/webm",
  "video/quicktime": "video/mov",
};
// Accepted by Gemini on paper but occasionally rejected — dropped first if a request fails.
const RISKY_MIME = new Set(["audio/aac", "audio/webm", "video/mov", "image/heic", "image/heif"]);

function mask(text) {
  return String(text || "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email removed]")
    .replace(/\bUOK-[A-Z]{2,6}-\d{2}-\d{2,4}\b/gi, "[registration no. removed]")
    .replace(/\+?\d[\d\s-]{8,}\d/g, (m) => (m.replace(/\D/g, "").length >= 10 ? "[phone removed]" : m));
}

const clip = (s, n = TEXT_MAX) => (String(s || "").length > n ? `${String(s).slice(0, n)}\n[…truncated]` : String(s || ""));
const day = (v) => (v ? new Date(v).toISOString().slice(0, 10) : "—");
const kindOf = (mime) => String(mime || "file").split("/")[0].replace("application", "document");

/** The witness statements and complainant replies on file (text only). */
async function collectStatements(complaint) {
  const [links, messages] = await Promise.all([
    WitnessLink.find({ complaint: complaint._id, statement: { $exists: true, $ne: null } }).sort({ "statement.submittedAt": 1 }).lean(),
    CaseMessage.find({ complaint: complaint._id }).sort({ createdAt: 1 }).lean(),
  ]);
  const witness = links
    .filter((l) => l.statement?.text)
    .map((l, i) => ({
      ref: `W${i + 1}`,
      relation: l.statement.relation || "not stated",
      submittedAt: l.statement.submittedAt,
      text: clip(mask(l.statement.text), 8000),
    }));
  const replies = [];
  for (const m of messages) {
    const fromComplainant = (m.replies || []).filter((r) => r.from === "complainant");
    if (!fromComplainant.length) continue;
    replies.push({
      ref: `M${replies.length + 1}`,
      question: `${m.subject}: ${clip(mask(m.body), 1500)}`,
      answers: fromComplainant.map((r) => ({ date: r.date, text: clip(mask(r.body), 4000) })),
    });
  }
  // The respondent's written defence (HEC §8.4), if one was received.
  let defence = null;
  let defenceInfo = { issued: false };
  try {
    const respondent = require("./respondent.service");
    [defence, defenceInfo] = await Promise.all([respondent.latestDefence(complaint._id), respondent.defenceStatus(complaint._id)]);
  } catch {
    /* the defence is optional material */
  }
  if (defence) defence = { ...defence, ref: "D1", text: clip(mask(defence.text), 10000), charges: clip(mask(defence.charges), 3000) };
  return { witness, replies, defence, defenceInfo };
}

/** Latest time anything was added to the file (evidence, witness statement, complainant reply). */
async function latestEvidenceAt(complaint) {
  const { witness, replies, defence } = await collectStatements(complaint);
  const times = [
    ...(complaint.evidence || []).map((e) => e.uploadedAt),
    ...witness.map((w) => w.submittedAt),
    ...(defence ? [defence.submittedAt] : []),
    ...replies.flatMap((r) => r.answers.map((a) => a.date)),
  ]
    .filter(Boolean)
    .map((d) => new Date(d).getTime());
  return times.length ? new Date(Math.max(...times)) : null;
}

// ---------------------------------------------------------------------
// Gemini Files API (large files) — upload, wait until ACTIVE, delete after
// ---------------------------------------------------------------------

function uploadBase() {
  const u = new URL(env.ai.apiBase);
  return `${u.origin}/upload${u.pathname}`.replace(/\/+$/, "");
}

async function uploadToGemini(buffer, mimeType, displayName) {
  const start = await fetch(`${uploadBase()}/files`, {
    method: "POST",
    headers: {
      "x-goog-api-key": env.ai.apiKey,
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(buffer.length),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ file: { display_name: displayName } }),
  });
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!start.ok || !uploadUrl) throw new Error(`upload start failed (HTTP ${start.status})`);

  const done = await fetch(uploadUrl, {
    method: "POST",
    headers: { "Content-Length": String(buffer.length), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
    body: buffer,
  });
  const info = await done.json().catch(() => null);
  let file = info?.file;
  if (!done.ok || !file?.uri) throw new Error(`upload failed (HTTP ${done.status})`);

  // Audio/video are processed before they can be used.
  for (let i = 0; file.state === "PROCESSING" && i < 60; i += 1) {
    await new Promise((r) => setTimeout(r, 2000));
    const res = await fetch(`${env.ai.apiBase}/${file.name}`, { headers: { "x-goog-api-key": env.ai.apiKey } });
    file = (await res.json().catch(() => null)) || file;
  }
  if (file.state && file.state !== "ACTIVE") throw new Error(`file not usable (state ${file.state})`);
  return file;
}

async function deleteFromGemini(name) {
  await fetch(`${env.ai.apiBase}/${name}`, { method: "DELETE", headers: { "x-goog-api-key": env.ai.apiKey } }).catch(() => {});
}

// ---------------------------------------------------------------------
// The evidence package
// ---------------------------------------------------------------------

/**
 * Builds the evidence part of a Gemini request.
 * @returns {Promise<{ intro: string, parts: object[], reviewed: object, cleanup: () => Promise<void> }>}
 *   intro: text listing every item (always safe to send);
 *   parts: the files/text to attach (each tagged with ._ref/._mime for fallbacks);
 *   reviewed: what was and wasn't examined (stored with the decision).
 */
async function buildEvidencePackage(complaint, { readFiles = env.ai.readEvidence } = {}) {
  const evidence = complaint.evidence || [];
  const { witness, replies, defence, defenceInfo } = await collectStatements(complaint);
  const parts = [];
  const uploaded = [];
  const reviewed = {
    mode: readFiles ? "files" : "labels",
    files: 0,
    filesRead: 0,
    items: [],
    witnessStatements: witness.length,
    respondentDefence: Boolean(defence),
    complainantReplies: replies.reduce((n, r) => n + r.answers.length, 0),
  };
  let inlineBytes = 0;
  let inlinePdfBytes = 0;

  const lines = [];
  for (let i = 0; i < evidence.length; i += 1) {
    const e = evidence[i];
    const ref = `E${i + 1}`;
    const item = { ref, label: e.label, kind: e.fileId ? kindOf(e.mimeType) : "description", read: false, note: "" };
    reviewed.items.push(item);
    if (!e.fileId) {
      item.note = "Described by the complainant; no file was uploaded.";
      lines.push(`- ${ref}: "${e.label}" — described only, no file uploaded.`);
      continue;
    }
    reviewed.files += 1;
    lines.push(`- ${ref}: "${e.label}" — uploaded ${kindOf(e.mimeType)} (${e.mimeType || "unknown type"}, ${Math.round((e.size || 0) / 1024)} KB, ${day(e.uploadedAt)}).`);
    if (!readFiles) {
      item.note = "Not opened (reading evidence files is turned off).";
      continue;
    }

    let buffer;
    try {
      buffer = await readEvidenceBuffer(complaint.caseId, e);
    } catch (err) {
      item.note = `Couldn't be opened (${err.message}).`;
      continue;
    }

    const mime = String(e.mimeType || "").toLowerCase();
    if (mime === "text/plain" || mime.includes("wordprocessingml")) {
      const text = mime === "text/plain" ? buffer.toString("utf8") : docxToText(buffer);
      if (!text.trim()) {
        item.note = "The document has no readable text.";
        continue;
      }
      parts.push({ text: `EVIDENCE ${ref} — "${e.label}" (text of the document, contact details masked):\n${clip(mask(text))}`, _ref: ref });
      item.read = true;
      reviewed.filesRead += 1;
      continue;
    }

    const geminiMime = GEMINI_MIME[mime];
    if (!geminiMime) {
      item.note = mime === "application/msword" ? "Old Word (.doc) format — the AI can't read it; ask for a PDF or .docx." : `The AI can't read this file type (${mime || "unknown"}).`;
      continue;
    }

    const isPdf = geminiMime === "application/pdf";
    const fitsInline =
      buffer.length <= INLINE_SINGLE_MAX && inlineBytes + buffer.length <= INLINE_BUDGET && (!isPdf || inlinePdfBytes + buffer.length <= INLINE_PDF_BUDGET);
    parts.push({ text: `EVIDENCE ${ref} — "${e.label}" (${kindOf(mime)} attached below):`, _ref: ref });
    if (fitsInline) {
      parts.push({ inlineData: { mimeType: geminiMime, data: buffer.toString("base64") }, _ref: ref, _mime: geminiMime });
      inlineBytes += buffer.length;
      if (isPdf) inlinePdfBytes += buffer.length;
    } else {
      try {
        const file = await uploadToGemini(buffer, geminiMime, `evidence-${ref}`);
        uploaded.push(file.name);
        parts.push({ fileData: { mimeType: geminiMime, fileUri: file.uri }, _ref: ref, _mime: geminiMime });
      } catch (err) {
        parts.pop();
        item.note = `Too large to send to the AI (${err.message}).`;
        logger.warn(`Evidence ${ref} of ${complaint.caseId} not sent to Gemini: ${err.message}`);
        continue;
      }
    }
    item.read = true;
    reviewed.filesRead += 1;
  }

  for (const w of witness) {
    parts.push({ text: `WITNESS STATEMENT ${w.ref} (witness's relation to the parties: ${w.relation}; received ${day(w.submittedAt)}; the witness's name and contact details are withheld):\n${w.text}`, _ref: w.ref });
    lines.push(`- ${w.ref}: witness statement (${w.relation}), ${day(w.submittedAt)}.`);
  }
  for (const r of replies) {
    parts.push({
      text: `COMPLAINANT'S REPLY ${r.ref} — to the committee's message "${r.question}":\n${r.answers.map((a) => `[${day(a.date)}] ${a.text}`).join("\n")}`,
      _ref: r.ref,
    });
    lines.push(`- ${r.ref}: the complainant's reply to a committee question (${r.answers.length} message${r.answers.length === 1 ? "" : "s"}).`);
  }

  if (defence) {
    parts.push({
      text:
        `STATEMENT OF CHARGES issued to the respondent:\n${defence.charges}\n\n` +
        `RESPONDENT'S WRITTEN DEFENCE D1 (received ${day(defence.submittedAt)}${defence.late ? ", after the 7-day deadline" : ""}; HEC §8.4):\n${defence.text}`,
      _ref: "D1",
    });
    lines.push(`- D1: the respondent's written defence to the statement of charges, ${day(defence.submittedAt)}${defence.late ? " (late)" : ""}.`);
  } else if (defenceInfo?.issued && defenceInfo.state === "overdue") {
    lines.push(`- Respondent: charges issued ${day(defenceInfo.issuedAt)}; no written defence by the deadline (${day(defenceInfo.defenceDueAt)}) — the inquiry may proceed ex parte (HEC §8.4).`);
  } else if (defenceInfo?.issued) {
    lines.push(`- Respondent: charges issued ${day(defenceInfo.issuedAt)}; written defence due ${day(defenceInfo.defenceDueAt)} — not received yet.`);
  } else {
    lines.push("- Respondent: no statement of charges has been issued yet (HEC §8.4 requires it, and a written defence must be invited before deciding).");
  }

  const unreadable = reviewed.items.filter((x) => x.kind !== "description" && !x.read);
  const intro = [
    `EVIDENCE ON FILE (${evidence.length} item${evidence.length === 1 ? "" : "s"}, ${witness.length} witness statement${witness.length === 1 ? "" : "s"}, ${reviewed.complainantReplies} reply/replies from the complainant):`,
    ...(lines.length ? lines : ["- (nothing on file)"]),
    readFiles
      ? `The readable files are attached after this list, each introduced by its reference.${unreadable.length ? ` Not readable: ${unreadable.map((x) => `${x.ref} (${x.note})`).join("; ")}.` : ""}`
      : "Only the labels are available — the files themselves were not sent.",
  ].join("\n");

  return {
    intro,
    parts,
    reviewed,
    async cleanup() {
      await Promise.all(uploaded.map(deleteFromGemini));
    },
  };
}

/** Strips internal tags; optionally drops binary parts whose type Gemini may reject (or all binaries). */
function finalizeParts(parts, { dropRisky = false, textOnly = false } = {}) {
  const out = [];
  for (const p of parts) {
    const binary = p.inlineData || p.fileData;
    if (binary && (textOnly || (dropRisky && RISKY_MIME.has(p._mime)))) {
      out.push({ text: `[${p._ref}: this file could not be attached on this attempt.]` });
      continue;
    }
    const { _ref, _mime, ...clean } = p;
    out.push(clean);
  }
  return out;
}

const hasMedia = (parts) => parts.some((p) => p.fileData || (p.inlineData && !/^image\/|pdf$/.test(p.inlineData.mimeType)));

module.exports = { buildEvidencePackage, finalizeParts, latestEvidenceAt, collectStatements, hasMedia, mask, _internal: { GEMINI_MIME } };
