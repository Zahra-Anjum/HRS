// -----------------------------------------------------------------------
// HEC Policy on Protection Against Harassment (Revised 2025) — encoded rules.
//
// This module is the single source of truth for every timing / composition
// / confidentiality rule the policy imposes, so that services never
// re-implement (and risk diverging on) the underlying regulation:
//
//  1. Sec. 4 — Inquiry Committee must be formed with a minimum number of
//     members, and should include representation beyond the accused's own
//     department (student affairs / an outside member) to keep the process
//     impartial.
//  2. Sec. 5 — An inquiry must be concluded within a fixed number of days
//     of the complaint being filed (default 30). Cases past this line are
//     surfaced as "Overdue" so escalation can happen.
//  3. Sec. 6 — A complainant or respondent who disagrees with the
//     committee's finding may appeal to a senior/competent authority
//     (Senior Review Panel) within a fixed window (default 14 days) of the
//     written decision. Appeals filed after the window are rejected.
//  4. Sec. 7 — Confidentiality: the identity of an anonymous complainant is
//     never exposed, and a respondent's identity is withheld from the
//     public/committee-wide view until the case has formally moved to
//     investigation, to protect against reputational harm from
//     unsubstantiated claims.
// -----------------------------------------------------------------------

const { ROLES } = require("../config/constants");

const DAY_MS = 24 * 60 * 60 * 1000;

function addDays(date, days) {
  return new Date(new Date(date).getTime() + days * DAY_MS);
}

function daysBetween(a, b) {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / DAY_MS);
}

/** Sec. 5 — investigation deadline from the filing date. */
function computeInvestigationDeadline(dateFiled, sla) {
  return addDays(dateFiled, sla.investigationDays);
}

/** True once "today" has passed the case's deadline and it isn't closed. */
function isOverdue(complaint, now = new Date()) {
  const openStatuses = ["Pending review", "Under investigation"];
  return openStatuses.includes(complaint.status) && new Date(complaint.deadline).getTime() < now.getTime();
}

/** Sec. 6 — an appeal is only valid within `appealDays` of the outcome date. */
function canFileAppeal(complaint, sla, now = new Date()) {
  if (complaint.status !== "Resolved") {
    return { allowed: false, reason: "Only a resolved complaint with a recorded outcome can be appealed." };
  }
  const decisionDate = complaint.decisionDate || complaint.updatedAt;
  const deadline = addDays(decisionDate, sla.appealDays);
  if (now.getTime() > deadline.getTime()) {
    return { allowed: false, reason: `The ${sla.appealDays}-day appeal window has closed.` };
  }
  return { allowed: true, deadline };
}

/** Sec. 4 — an Inquiry Committee needs a minimum roster and a named chair. */
function validateCommitteeComposition(members, minMembers) {
  if (!Array.isArray(members) || members.length < minMembers) {
    return {
      valid: false,
      reason: `A committee requires at least ${minMembers} members under the HEC Policy on Protection Against Harassment (Revised 2025).`,
    };
  }
  const hasChair = members.some((m) => /chair/i.test(m.role || ""));
  if (!hasChair) {
    return { valid: false, reason: "A committee must designate a Chairperson." };
  }
  return { valid: true };
}

/**
 * Sec. 7 — Confidentiality redaction.
 * Given a complaint document (plain object) and the requesting user,
 * returns a copy safe to send over the wire for that user.
 */
function redactComplaintForViewer(complaintObj, viewer) {
  const c = { ...complaintObj };

  // Normalize the wire id to the human-readable case id (HRS-2026-0128)
  // rather than the internal Mongo _id, matching what the frontend expects
  // as `complaint.id` (used in links, keys, and PATCH/appeal calls).
  c.id = c.caseId;
  delete c._id;
  delete c.__v;

  const isOwner =
    !c.filedBy?.anonymous && viewer?.id && c.filedBy?.user && String(c.filedBy.user) === String(viewer.id);
  const isPrivileged = viewer && [ROLES.ADMIN, ROLES.COMMITTEE_MEMBER].includes(viewer.role);

  // Anonymous complainant identity is never revealed, to anyone, ever —
  // not even Admin — beyond what was already anonymized at write time.
  if (c.filedBy) {
    c.filedBy = {
      anonymous: c.filedBy.anonymous,
      regNumber: c.filedBy.anonymous ? null : c.filedBy.regNumber,
      name: c.filedBy.anonymous ? null : c.filedBy.name,
    };
  }

  // Respondent's name stays withheld from general view until a committee
  // has formally taken the case up (status beyond "Pending review"),
  // unless the viewer is Registrar/Committee handling it, or the reporter
  // themself (who already knows who they filed against).
  const investigationStarted = c.status && c.status !== "Pending review";
  if (c.filedAgainst && !investigationStarted && !isPrivileged && !isOwner) {
    c.filedAgainst = { ...c.filedAgainst, name: "Withheld pending inquiry" };
  }

  // An HOD only watches progress in their department (HEC Policy §9): they
  // never learn who complained, what exactly was alleged, or who it is
  // against, and they never see the evidence itself.
  if (viewer?.role === ROLES.HOD && !isOwner) {
    if (c.filedBy) c.filedBy = { anonymous: c.filedBy.anonymous, regNumber: null, name: null, withheld: true };
    c.description = "Withheld — only the inquiry committee and the Registrar can read the complaint.";
    c.filedAgainst = { role: c.filedAgainst?.role, name: "Withheld" };
    c.evidence = (c.evidence || []).map((_e, i) => ({ label: `Evidence item ${i + 1} (withheld)` }));
    if (c.appeal?.reason) c.appeal = { ...c.appeal, reason: undefined, filedBy: undefined };
  }

  // Internal bookkeeping never leaves the server.
  delete c.followUp;
  delete c.reminder;

  return c;
}

module.exports = {
  addDays,
  daysBetween,
  computeInvestigationDeadline,
  isOverdue,
  canFileAppeal,
  validateCommitteeComposition,
  redactComplaintForViewer,
};
