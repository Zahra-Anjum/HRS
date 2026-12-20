// -----------------------------------------------------------------------
// Case access for the investigation tools (witness links + messages to the
// complainant).
//
// A committee member may only act on cases assigned to a committee they
// actually sit on — the same rule the committee dashboard already uses
// (committee.service.getAssignedCases). The Registrar can always see these
// records for oversight (HEC Sec. 7: the process must be auditable).
// -----------------------------------------------------------------------

const Complaint = require("../models/Complaint");
const Committee = require("../models/Committee");
const CaseAssignment = require("../models/CaseAssignment");
const CommitteeReview = require("../models/CommitteeReview");
const AppError = require("../utils/AppError");
const { ROLES, UNASSIGNED_COMMITTEE } = require("../config/constants");

/** Loads a complaint by its human-readable case id (HRS-2026-0128). */
async function loadCase(caseId) {
  const complaint = await Complaint.findOne({ caseId: String(caseId || "") });
  if (!complaint) throw AppError.notFound("Complaint not found.");
  return complaint;
}

/** True if `user` sits on the committee the case is currently assigned to. */
async function isAssignedCommitteeMember(complaint, user) {
  if (!user || user.role !== ROLES.COMMITTEE_MEMBER) return false;
  // Members the Registrar assigned to this case personally (caseAssignment.service.js).
  if (await CaseAssignment.exists({ complaint: complaint._id, member: user.id, removedAt: { $exists: false } })) return true;
  if (!complaint.committee || complaint.committee === UNASSIGNED_COMMITTEE) return false;
  const found = await Committee.exists({ name: complaint.committee, "members.user": user.id });
  return Boolean(found);
}

/**
 * Loads the case and checks the caller may use the investigation tools.
 * @param {string} caseId
 * @param {{id,role,name}} user
 * @param {{ allowAdmin?: boolean }} [opts] - allowAdmin: let Admin through (read/oversight)
 * @returns {Promise<{ complaint, as: "committee" | "admin" }>}
 */
async function requireCaseAccess(caseId, user, { allowAdmin = true } = {}) {
  const complaint = await loadCase(caseId);
  if (await isAssignedCommitteeMember(complaint, user)) return { complaint, as: "committee" };
  if (allowAdmin && user?.role === ROLES.ADMIN) return { complaint, as: "admin" };
  throw AppError.forbidden("Only members of the committee assigned to this case can do this.");
}

// -----------------------------------------------------------------------
// Who may see a case at all (HEC Policy §9, confidentiality).
//
//   Registrar          — every case (administers HRS).
//   Committee member   — only cases on a committee they sit on, cases the
//                        Registrar gave them personally, and cases whose
//                        review panel they sit on. Never other committees'.
// Reporters, HODs and the VC have their own rules elsewhere.
// -----------------------------------------------------------------------

/** True if this committee member sits on a review panel for the case. */
async function onReviewPanel(complaint, user) {
  return Boolean(await CommitteeReview.exists({ caseId: complaint.caseId, "members.user": user.id }));
}

/** May `user` (Registrar or committee member) see this case? */
async function canSeeCase(complaint, user) {
  if (!user || !complaint) return false;
  if (user.role === ROLES.ADMIN) return true;
  if (user.role !== ROLES.COMMITTEE_MEMBER) return false;
  if (await isAssignedCommitteeMember(complaint, user)) return true;
  return onReviewPanel(complaint, user);
}

/** Throws 403 unless a committee member may see the case (the Registrar always may). */
async function assertCanSeeCase(complaint, user) {
  if (!(await canSeeCase(complaint, user))) {
    throw AppError.forbidden("This case belongs to another committee. You can only open cases your committee is handling.");
  }
}

/** A Mongo filter limiting a case list to what this committee member may see. */
async function committeeMemberCaseFilter(user) {
  const [committees, assignments, panels] = await Promise.all([
    Committee.find({ "members.user": user.id }).select("name").lean(),
    CaseAssignment.find({ member: user.id, removedAt: { $exists: false } }).select("complaint").lean(),
    CommitteeReview.find({ "members.user": user.id }).select("caseId").lean(),
  ]);
  return {
    $or: [
      { committee: { $in: committees.map((c) => c.name) } },
      { _id: { $in: assignments.map((a) => a.complaint) } },
      { caseId: { $in: panels.map((p) => p.caseId) } },
    ],
  };
}

module.exports = { loadCase, isAssignedCommitteeMember, requireCaseAccess, canSeeCase, assertCanSeeCase, committeeMemberCaseFilter };
