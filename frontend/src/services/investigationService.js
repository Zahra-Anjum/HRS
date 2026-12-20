// Investigation tools — witness links and messages from the inquiry
// committee to the complainant. Talks to /api/investigation/*,
// /api/messages/* and the public /api/witness/*.

import { api } from "./apiClient.js";

/** Pulls the most useful message out of an API error (first validation detail, if any). */
export function errorText(err, fallback = "Something went wrong. Please try again.") {
  return err?.details?.[0]?.message || err?.message || fallback;
}

/** Full shareable URL for a witness link path such as "/witness/abc…". */
export function witnessUrl(path) {
  return `${window.location.origin}${path}`;
}

// ---------------------------------------------------------------------
// Committee / admin
// ---------------------------------------------------------------------

export function getWitnessLinks(caseId) {
  return api.get(`/investigation/cases/${encodeURIComponent(caseId)}/witness-links`);
}

/** @param {{ witnessLabel?: string, note?: string, expiresInDays?: number }} payload */
export function createWitnessLink(caseId, payload) {
  return api.post(`/investigation/cases/${encodeURIComponent(caseId)}/witness-links`, payload);
}

export function revokeWitnessLink(caseId, linkId) {
  return api.del(`/investigation/cases/${encodeURIComponent(caseId)}/witness-links/${linkId}`);
}

/** → { recipient, viewerAs, messages } */
export function getCaseMessages(caseId) {
  return api.get(`/investigation/cases/${encodeURIComponent(caseId)}/messages`);
}

/** Committee member has seen the complainant's replies on this case. */
export function markCaseMessagesRead(caseId) {
  return api.post(`/investigation/cases/${encodeURIComponent(caseId)}/messages/read`, {});
}

/** @param {{ kind, subject, body, hearingDate?, hearingLocation?, respondBy? }} payload */
export function sendCaseMessage(caseId, payload) {
  return api.post(`/investigation/cases/${encodeURIComponent(caseId)}/messages`, payload);
}

export function forwardHeldMessage(caseId, messageId) {
  return api.post(`/investigation/cases/${encodeURIComponent(caseId)}/messages/${messageId}/forward`, {});
}

// ---------------------------------------------------------------------
// Complainant
// ---------------------------------------------------------------------

export function getMyMessages(caseId) {
  return api.get(`/messages/me${caseId ? `?caseId=${encodeURIComponent(caseId)}` : ""}`);
}

export function getMyUnreadCount() {
  return api.get("/messages/me/unread-count").then((d) => d?.count || 0);
}

export function markMessageRead(messageId) {
  return api.post(`/messages/${messageId}/read`, {});
}

/** Used by the complainant, the assigned committee, and the Registrar. */
export function replyToMessage(messageId, body) {
  return api.post(`/messages/${messageId}/replies`, { body });
}

// ---------------------------------------------------------------------
// Witness (public — no account)
// ---------------------------------------------------------------------

// Respondent: statement of charges and written defence (HEC §8.4)
export function getRespondentNotices(caseId) {
  return api.get(`/investigation/cases/${encodeURIComponent(caseId)}/respondent`);
}
/** @param {{ respondentLabel?: string, charges: string }} payload */
export function issueRespondentNotice(caseId, payload) {
  return api.post(`/investigation/cases/${encodeURIComponent(caseId)}/respondent`, payload);
}
export function revokeRespondentNotice(caseId, noticeId) {
  return api.del(`/investigation/cases/${encodeURIComponent(caseId)}/respondent/${noticeId}`);
}
export function openRespondentNotice(token) {
  return api.get(`/respond/${encodeURIComponent(token)}`);
}
/** @param {{ name: string, defence: string, confirm: true }} payload */
export function submitRespondentDefence(token, payload) {
  return api.post(`/respond/${encodeURIComponent(token)}`, payload);
}

export function openWitnessInvite(token) {
  return api.get(`/witness/${encodeURIComponent(token)}`);
}

/** @param {{ name, contact?, relation?, statement, confirm: true }} payload */
export function submitWitnessStatement(token, payload) {
  return api.post(`/witness/${encodeURIComponent(token)}`, payload);
}

// ---------------------------------------------------------------------
// Display helpers
// ---------------------------------------------------------------------

export const MESSAGE_KIND_OPTIONS = [
  { value: "info_request", label: "Request for information" },
  { value: "hearing_notice", label: "Hearing notice" },
  { value: "update", label: "Investigation update" },
  { value: "general", label: "General message" },
];

export function formatDateTime(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatDate(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** Copies text; falls back to a hidden textarea where the Clipboard API is unavailable (plain-http dev, some WebViews). */
export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
