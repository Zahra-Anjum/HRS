// Complaint service — talks to the Complaint service boundary on the
// backend (/api/complaints/*).

import { api } from "./apiClient.js";

/** Backend timestamps are ISO strings; the UI (and its 2026-09-11 "today" anchor) expects plain YYYY-MM-DD. */
function toDateStr(value) {
  if (!value) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString().slice(0, 10);
}

/** Backend evidence items are {label, url?, uploadedAt?}; the UI just wants the label strings. */
function normalize(complaint) {
  if (!complaint) return complaint;
  return {
    ...complaint,
    dateFiled: toDateStr(complaint.dateFiled),
    deadline: toDateStr(complaint.deadline),
    decisionDate: complaint.decisionDate ? toDateStr(complaint.decisionDate) : complaint.decisionDate,
    evidence: (complaint.evidence || []).map((e) => (typeof e === "string" ? e : e.label)),
    // Full evidence records (incl. uploaded-file info) for pages that can show
    // the actual photos/files. `evidence` above stays as plain labels so
    // existing pages are unaffected.
    evidenceItems: (complaint.evidence || []).map((e) => (typeof e === "string" ? { label: e } : e)),
    timeline: (complaint.timeline || []).map((t) => ({ ...t, date: toDateStr(t.date) })),
  };
}
const normalizeList = (list) => (list || []).map(normalize);

/** @param {{ status?: string, category?: string, department?: string, committee?: string }} [filters] */
export function getComplaints(filters = {}) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) params.set(key, value);
  }
  const qs = params.toString();
  return api.get(`/complaints${qs ? `?${qs}` : ""}`).then(normalizeList);
}

/** @param {string} id */
export function getComplaintById(id) {
  return api
    .get(`/complaints/${id}`)
    .then(normalize)
    .catch((err) => {
      // 404: no such case. 403: exists, but this viewer (e.g. an HOD outside
      // the case's department) isn't allowed to see it — treat both as
      // "not found" so pages can show one simple empty state either way.
      if (err.status === 404 || err.status === 403) return null;
      throw err;
    });
}

/** Complaints filed by the signed-in user. */
export function getMyComplaints() {
  return api.get("/complaints/me").then(normalizeList);
}

/**
 * @param {object} payload - fields collected from the "File a report" form:
 *   { category, department, description, filedBy: {anonymous}, filedAgainst: {role, name}, evidence: string[] }
 */
export function createComplaint(payload) {
  return api
    .post("/complaints", {
      category: payload.category,
      department: payload.department,
      description: payload.description,
      anonymous: Boolean(payload.filedBy?.anonymous),
      regNumber: payload.filedBy?.anonymous ? undefined : payload.filedBy?.regNumber || undefined,
      filedAgainst: { role: payload.filedAgainst?.role },
      evidence: (payload.evidence || []).map((label) => ({ label })),
    })
    .then(normalize);
}

// -----------------------------------------------------------------------
// Anonymous follow-up (public — case ID + follow-up code, no account)
// -----------------------------------------------------------------------
/** @param {{ caseId: string, code: string }} creds */
export function followUpLookup(creds) {
  return api.post("/follow-up", creds);
}
/** @param {string} messageId @param {{ caseId: string, code: string, body: string }} payload */
export function followUpReply(messageId, payload) {
  return api.post(`/follow-up/messages/${messageId}/reply`, payload);
}

/**
 * @param {string} id
 * @param {object} patch - partial fields to update (status, committee, priority, ...).
 */
export function updateComplaint(id, patch) {
  return api.patch(`/complaints/${id}`, patch).then(normalize);
}

/**
 * @param {string} id
 * @param {{ date?: string, actor?: string, note: string }} entry - date/actor are
 *   set server-side from the signed-in user; only `note` is sent.
 */
export function addTimelineEntry(id, entry) {
  return api.post(`/complaints/${id}/timeline`, { note: entry.note }).then(normalize);
}

/** @param {string} id */
export function fileAppeal(id) {
  return api.post(`/complaints/${id}/appeal`, { reason: "Appeal submitted via the reporter portal." }).then(normalize);
}

/**
 * Uploads real evidence files (photos, PDFs, documents, recordings) to a case.
 * @param {string} id - case id, e.g. HRS-2026-0128
 * @param {File[]} files
 * @param {string} [uploadToken] - `evidenceUploadToken` returned by createComplaint
 */
export function uploadEvidence(id, files, uploadToken) {
  const form = new FormData();
  for (const file of files) form.append("files", file, file.name);
  return api.upload(`/complaints/${id}/evidence`, form, uploadToken ? { "X-Evidence-Upload-Token": uploadToken } : {});
}

/** Fetches one evidence file (with auth) as a Blob for viewing/downloading. */
export function fetchEvidenceFile(id, fileId) {
  return api.blob(`/complaints/${id}/evidence/${fileId}`);
}

/**
 * Generated case document as a PDF Blob (Registrar / Committee only).
 * @param {string} id
 * @param {"summary" | "decision-letter"} type
 */
export function fetchCaseDocument(id, type) {
  return api.blob(`/complaints/${id}/documents/${type}`);
}
