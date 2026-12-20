// Case assignment to individual committee members — /api/assignments/*.
// Only accounts registered with the "Committee member" role are listed or
// assignable; the backend enforces this too.

import { api } from "./apiClient.js";

/** Admin: every account registered as a Committee member. */
export function getRegisteredCommitteeMembers() {
  return api.get("/assignments/committee-members");
}

/** Admin: { members, hiddenCount, hiddenNote } — members who have signed in, and how many accounts were left out. */
export function getCommitteeMembersSummary() {
  return api.get("/assignments/committee-members?summary=1");
}

/** Admin: { caseId, committee, committeeAssigned, assigned[], candidates[] } */
export function getCaseAssignments(caseId) {
  return api.get(`/assignments/cases/${encodeURIComponent(caseId)}`);
}

/** Admin: assign one or more registered committee members to a case. */
export function assignCaseToMembers(caseId, memberIds, note) {
  return api.post(`/assignments/cases/${encodeURIComponent(caseId)}`, { memberIds, note: note || undefined });
}

/** Admin: take a member off a case (kept in history). */
export function unassignCaseMember(caseId, memberId) {
  return api.del(`/assignments/cases/${encodeURIComponent(caseId)}/${memberId}`);
}

function toDateStr(value) {
  if (!value) return value;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toISOString().slice(0, 10);
}

/** Committee member: cases the Registrar assigned to them personally. */
export function getMyAssignedCases() {
  return api.get("/assignments/me").then((list) =>
    (list || []).map((c) => ({
      ...c,
      dateFiled: toDateStr(c.dateFiled),
      deadline: toDateStr(c.deadline),
      evidence: (c.evidence || []).map((e) => (typeof e === "string" ? e : e.label)),
      timeline: (c.timeline || []).map((t) => ({ ...t, date: toDateStr(t.date) })),
    }))
  );
}

/** Committee member: number of open cases assigned to them. */
export function getMyAssignedCount() {
  return api.get("/assignments/me/count").then((d) => d?.count || 0);
}
