// AI-suggested solution + 3-member committee review — /api/reviews/*.

import { api } from "./apiClient.js";

const enc = encodeURIComponent;

/** Admin or panel member: { solution, review, case, panelOptions? (admin), history? (admin) } */
export function getCaseReview(caseId) {
  return api.get(`/reviews/cases/${enc(caseId)}`);
}

/** The AI-suggested solution as a PDF Blob (a member's personal copy; opening it marks it as read). */
export function fetchSolutionPdf(caseId, round) {
  return api.blob(`/reviews/cases/${enc(caseId)}/pdf${round ? `?round=${round}` : ""}`);
}

/** Admin: send the case to a panel. memberIds empty → the system picks 3 from the case's committee. */
export function startReview(caseId, memberIds) {
  return api.post(`/reviews/cases/${enc(caseId)}/start`, memberIds?.length ? { memberIds } : {});
}

/** Admin: ask the AI agent for a (new) suggestion when no review is running. */
export function regenerateSolution(caseId, instructions) {
  return api.post(`/reviews/cases/${enc(caseId)}/solution`, instructions ? { instructions } : {});
}

/** Panel member: { decision: "agree" | "disagree", reason } */
export function voteOnReview(caseId, decision, reason) {
  return api.post(`/reviews/cases/${enc(caseId)}/vote`, { decision, reason: reason || undefined });
}

/**
 * Admin or the panel's Chairperson.
 * @param {{ mode: "ai" | "manual", instructions?: string, content?: { proposedResolution: string, recommendedOutcome: string } }} payload
 */
export function reviseProposal(caseId, payload) {
  return api.post(`/reviews/cases/${enc(caseId)}/revise`, payload);
}

/** Committee member: every review they sit on. */
export function getMyReviews() {
  return api.get("/reviews/me");
}

/** Committee member: reviews waiting for their vote. */
export function getMyPendingReviewCount() {
  return api.get("/reviews/me/count").then((d) => d?.count || 0);
}

export const OUTCOME_OPTIONS = [
  { value: "upheld", label: "Complaint upheld" },
  { value: "no_violation", label: "No violation found" },
  { value: "escalate", label: "Escalate to the Senior Review Panel" },
];

export function sourceLabel(proposal) {
  if (!proposal) return "";
  if (proposal.source === "gemini") return `AI agent (Gemini${proposal.model ? ` · ${proposal.model}` : ""})`;
  if (proposal.source === "edited") return "Edited by a reviewer";
  return "Built-in HEC policy rules";
}

/**
 * Admin or the panel's Chairperson: accept a "disagree" reason the AI agent
 * didn't accept. It is then added to the decision and the panel votes again.
 */
export function acceptObjection(caseId, memberId, note) {
  return api.post(`/reviews/cases/${enc(caseId)}/objections/${enc(memberId)}/accept`, note ? { note } : {});
}

/** Admin or the panel's Chairperson: record a majority decision (HEC §8.7); the dissent is kept. */
export function recordMajorityDecision(caseId, note) {
  return api.post(`/reviews/cases/${enc(caseId)}/majority`, note ? { note } : {});
}

/** How the AI agent judged a member's "disagree" reason. */
export const AI_CHECK_LABEL = {
  checking: "AI agent is checking this reason…",
  valid: "Valid — added to the decision",
  partly_valid: "Partly valid — valid points added",
  not_valid: "Not accepted by the AI agent",
  overridden: "Accepted by",
  unchecked: "Not checked (AI reason checking is off)",
};
