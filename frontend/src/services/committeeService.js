// Committee service — talks to the Committee service boundary on the
// backend (/api/committees/*).

import { api } from "./apiClient.js";

function toDateStr(value) {
  if (!value) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString().slice(0, 10);
}

export function getCommittees() {
  return api.get("/committees").then((list) => (list || []).map((c) => ({ ...c, formed: toDateStr(c.formed) })));
}

export function getEligibleChairs() {
  return api.get("/committees/eligible-chairs");
}

/**
 * @param {{ name: string, scope: string, chair: string,
 *           members?: Array<{ name: string, role: string, department?: string }> }} payload
 */
export function createCommittee(payload) {
  return api.post("/committees", payload).then((c) => ({ ...c, formed: toDateStr(c.formed) }));
}

/** Admin adds a named member to an existing committee. */
export function addCommitteeMember(committeeId, member) {
  return api.post(`/committees/${committeeId}/members`, member).then((c) => ({ ...c, formed: toDateStr(c.formed) }));
}

/** Admin: committee-member accounts that have signed in — the only people who can be put on a committee. */
export function getCommitteeMemberAccounts() {
  return api.get("/committees/member-accounts");
}

/** Admin records the Vice Chancellor's appointment order (HEC §7.2). */
export function updateCommitteeAppointment(committeeId, payload) {
  return api.patch(`/committees/${committeeId}/appointment`, payload).then((c) => ({ ...c, formed: toDateStr(c.formed) }));
}

/** Admin deletes a committee (refused while it has cases that aren't resolved). */
export function deleteCommittee(committeeId) {
  return api.del(`/committees/${committeeId}`);
}

/** Committee member: their own caseload (cases assigned to them) and the committees they sit on. */
export function getMyCaseSummary() {
  return api.get("/committees/me/summary");
}

/** Admin removes a member (by name) from an existing committee. */
export function removeCommitteeMember(committeeId, memberName) {
  return api
    .del(`/committees/${committeeId}/members/${encodeURIComponent(memberName)}`)
    .then((c) => ({ ...c, formed: toDateStr(c.formed) }));
}

/**
 * The committee dashboard UI works with a "case" shape distinct from the
 * general complaint record: a flat `filedAgainstRole`, a `summary` (the
 * complaint's `description`), and a `status` that is actually the
 * committee's own working outcome code (in_progress/decision_pending/
 * escalate/upheld/no_violation) rather than the complaint-wide status
 * (Pending review/Under investigation/Resolved/...). This adapts the
 * backend's complaint-centric record into that shape.
 */
function normalizeCase(c) {
  if (!c) return c;
  const workingStatus = c.caseOutcomeCode || (c.status === "Resolved" ? "upheld" : "in_progress");
  const toDateStr = (value) => {
    if (!value) return value;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? value : d.toISOString().slice(0, 10);
  };
  return {
    ...c,
    filedAgainstRole: c.filedAgainst?.role,
    summary: c.description,
    assignedDate: toDateStr(c.dateFiled),
    deadline: toDateStr(c.deadline),
    status: workingStatus,
    evidence: (c.evidence || []).map((e) => (typeof e === "string" ? e : e.label)),
    timeline: (c.timeline || []).map((t) => ({ ...t, date: toDateStr(t.date) })),
  };
}

/** Cases currently assigned to the signed-in committee member. */
export function getAssignedCases() {
  return api.get("/committees/me/cases").then((list) => (list || []).map(normalizeCase));
}

/**
 * @param {string} caseId
 * @param {string} outcome
 * @param {string} note
 */
export function updateCaseOutcome(caseId, outcome, note) {
  return api.patch(`/committees/me/cases/${caseId}`, { outcome, note }).then(normalizeCase);
}

/**
 * Admin / VC / Registrar: every committee with its members (designation,
 * department, portal account) — with conflict-of-interest flags when caseId is given.
 */
export function getCommitteeRosters(caseId) {
  return api.get(`/committees/roster${caseId ? `?caseId=${encodeURIComponent(caseId)}` : ""}`);
}

/** Committee member: the committees they sit on and their fellow members. */
export function getMyCommittees() {
  return api.get("/committees/mine");
}
