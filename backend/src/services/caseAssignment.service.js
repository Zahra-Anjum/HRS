// -----------------------------------------------------------------------
// Assigning cases to individual committee members
//
//  * Only people who created an account with the "Committee member" role
//    are ever listed or assignable — never typed-in names without an
//    account, never Faculty/Students/HODs.
//  * A case must first be given to a committee (the existing "Manage this
//    case" form); the Registrar then picks which registered members handle it.
//    That committee's own members are listed first.
//  * An assigned member sees the case under "Assigned to me" in the
//    committee console and can use the investigation tools on it.
//  * Only people who have registered or signed in at least once are listed
//    or assignable (signIns.service) — unused demo accounts are hidden.
//  * Individual assignment is OFF by default (INDIVIDUAL_ASSIGNMENT=false):
//    cases are assigned to committees, and the committee's members get them.
//    Earlier individual assignments can still be seen and removed.
// -----------------------------------------------------------------------

const CaseAssignment = require("../models/CaseAssignment");
const Complaint = require("../models/Complaint");
const Committee = require("../models/Committee");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const audit = require("./audit.service");
const hecPolicy = require("../utils/hecPolicy");
const env = require("../config/env");
const logger = require("../utils/logger");
const { sendMail } = require("../utils/mailer");
const { ROLES, USER_STATUS, COMPLAINT_STATUS, UNASSIGNED_COMMITTEE } = require("../config/constants");
const signIns = require("./signIns.service");

const MAX_MEMBERS_PER_CASE = 10;
const ACTIVE = { removedAt: { $exists: false } };
const OPEN_STATUSES = [COMPLAINT_STATUS.PENDING_REVIEW, COMPLAINT_STATUS.UNDER_INVESTIGATION, COMPLAINT_STATUS.OVERDUE, COMPLAINT_STATUS.APPEAL_IN_REVIEW];

const appUrl = (path) => `${String(env.clientOrigin || "").replace(/\/+$/, "")}${path}`;

function assignmentView(a) {
  return {
    id: String(a._id),
    memberId: String(a.member),
    memberName: a.memberName,
    note: a.note || null,
    assignedByName: a.assignedByName,
    assignedAt: a.assignedAt,
  };
}

/**
 * Every account registered as a Committee member that has signed in at least
 * once, with their committees and current workload.
 * With { withHiddenCount: true } returns { members, hiddenCount }.
 */
async function listRegisteredCommitteeMembers({ withHiddenCount = false } = {}) {
  const all = await User.find({ role: ROLES.COMMITTEE_MEMBER })
    .select("name email department designation status joined createdAt")
    .sort({ name: 1 })
    .lean();
  const lastSeen = await signIns.lastSignIns(all.map((u) => u._id));
  const users = signIns.filterOn() ? all.filter((u) => lastSeen.has(String(u._id))) : all;
  const hiddenCount = all.length - users.length;
  const result = await describeMembers(users, lastSeen);
  return withHiddenCount ? { members: result, hiddenCount, hiddenNote: signIns.hiddenNote(hiddenCount, "committee-member account", "demo accounts nobody has used are hidden; each appears after its first sign-in") } : result;
}

async function describeMembers(users, lastSeen) {
  if (!users.length) return [];
  const ids = users.map((u) => u._id);

  const [committees, active] = await Promise.all([
    Committee.find({ "members.user": { $in: ids } }).select("name members").lean(),
    CaseAssignment.find({ member: { $in: ids }, ...ACTIVE }).select("member complaint").lean(),
  ]);
  const openCases = new Set(
    (await Complaint.find({ _id: { $in: active.map((a) => a.complaint) }, status: { $in: OPEN_STATUSES } }).select("_id").lean()).map((c) =>
      String(c._id)
    )
  );
  const openByCommittee = new Map(
    (
      await Complaint.aggregate([
        { $match: { committee: { $in: committees.map((c) => c.name) }, status: { $in: OPEN_STATUSES } } },
        { $group: { _id: "$committee", n: { $sum: 1 } } },
      ])
    ).map((r) => [r._id, r.n])
  );

  return users.map((u) => {
    const id = String(u._id);
    const seats = [];
    for (const c of committees) {
      const seat = c.members.find((m) => m.user && String(m.user) === id);
      if (seat) seats.push({ name: c.name, role: seat.role });
    }
    const mine = active.filter((a) => String(a.member) === id);
    const committeeOpen = seats.reduce((n, s) => n + (openByCommittee.get(s.name) || 0), 0);
    return {
      id,
      name: u.name,
      email: u.email,
      department: u.department,
      designation: u.designation || null,
      status: u.status,
      joined: u.joined || u.createdAt,
      signedIn: lastSeen.has(id),
      lastSignedInAt: lastSeen.get(id) || null,
      committees: seats,
      openAssignments: mine.filter((a) => openCases.has(String(a.complaint))).length,
      committeeOpenCases: committeeOpen, // open cases of the committees they sit on
      totalAssignments: mine.length,
    };
  });
}

async function loadCase(caseId) {
  const complaint = await Complaint.findOne({ caseId: String(caseId || "") });
  if (!complaint) throw AppError.notFound("Complaint not found.");
  return complaint;
}

/** Admin: who is assigned to this case, and which registered members could be. */
async function getCaseAssignments(caseId) {
  const complaint = await loadCase(caseId);
  const [rows, list] = await Promise.all([
    CaseAssignment.find({ complaint: complaint._id, ...ACTIVE }).sort({ assignedAt: 1 }).lean(),
    listRegisteredCommitteeMembers({ withHiddenCount: true }),
  ]);
  const members = list.members;
  const assignedIds = new Set(rows.map((r) => String(r.member)));
  const candidates = members
    .map((m) => ({ ...m, onCaseCommittee: m.committees.some((c) => c.name === complaint.committee), assigned: assignedIds.has(m.id) }))
    .sort((a, b) => Number(b.onCaseCommittee) - Number(a.onCaseCommittee) || a.name.localeCompare(b.name));

  return {
    caseId: complaint.caseId,
    committee: complaint.committee,
    status: complaint.status,
    committeeAssigned: Boolean(complaint.committee && complaint.committee !== UNASSIGNED_COMMITTEE),
    assigned: rows.map(assignmentView),
    candidates,
    hiddenCandidates: list.hiddenCount,
    individualAssignment: env.assignments?.individual === true,
    hiddenNote: list.hiddenNote,
  };
}

function notifyAssigned(email, caseId) {
  if (!email) return;
  sendMail({
    to: email,
    subject: `Case ${caseId} has been assigned to you`,
    text:
      `The Registrar has assigned case ${caseId} to you for investigation.\n\n` +
      `Sign in to HRS UOK to review it: ${appUrl("/committee/assigned")}`,
  }).catch((err) => logger.error(`Assignment email failed: ${err.message}`));
}

/** Admin assigns one or more registered committee members to a case. */
async function assignMembers(caseId, memberIds, actor, note) {
  if (env.assignments?.individual !== true) {
    throw AppError.badRequest(
      "Cases are assigned to committees, not to individual members. Assign the case to a committee under Manage this case — its members get it automatically."
    );
  }
  const complaint = await loadCase(caseId);
  if (!complaint.committee || complaint.committee === UNASSIGNED_COMMITTEE) {
    throw AppError.badRequest("Assign this case to a committee first (Manage this case), then choose the members who will handle it.");
  }
  if (complaint.status === COMPLAINT_STATUS.RESOLVED) throw AppError.badRequest("This case is resolved, so members can't be assigned to it.");

  const ids = [...new Set((memberIds || []).map(String))];
  if (!ids.length) throw AppError.badRequest("Choose at least one committee member.");

  const users = await User.find({ _id: { $in: ids } }).select("name email role status").lean();
  users.sort((a, b) => ids.indexOf(String(a._id)) - ids.indexOf(String(b._id))); // keep the Registrar's selection order
  if (users.length !== ids.length) throw AppError.badRequest("One of the selected people no longer has an account.");
  const signedIn = await signIns.lastSignIns(ids);
  for (const u of users) {
    if (u.role !== ROLES.COMMITTEE_MEMBER) throw AppError.badRequest(`${u.name} isn't registered as a committee member, so they can't be assigned.`);
    if (u.status === USER_STATUS.SUSPENDED) throw AppError.badRequest(`${u.name}'s account is suspended.`);
    if (signIns.filterOn() && !signedIn.has(String(u._id))) {
      throw AppError.badRequest(`${u.name} hasn't signed in to the portal yet, so they can't be assigned cases until they do.`);
    }
    if (complaint.filedAgainst?.user && String(complaint.filedAgainst.user) === String(u._id)) {
      throw AppError.badRequest(`${u.name} is the respondent in this case and can't investigate it.`);
    }
  }

  const existing = await CaseAssignment.find({ complaint: complaint._id, ...ACTIVE }).select("member").lean();
  const already = new Set(existing.map((e) => String(e.member)));
  const fresh = users.filter((u) => !already.has(String(u._id)));
  if (!fresh.length) throw AppError.badRequest("Everyone you selected is already assigned to this case.");
  if (already.size + fresh.length > MAX_MEMBERS_PER_CASE) {
    throw AppError.badRequest(`A case can have at most ${MAX_MEMBERS_PER_CASE} assigned members.`);
  }

  const now = new Date();
  const cleanNote = note ? String(note).trim() : undefined;
  await CaseAssignment.insertMany(
    fresh.map((u) => ({
      complaint: complaint._id,
      caseId: complaint.caseId,
      member: u._id,
      memberName: u.name,
      note: cleanNote || undefined,
      assignedBy: actor.id,
      assignedByName: actor.name,
      assignedAt: now,
    }))
  );

  const names = fresh.map((u) => u.name);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
  await Complaint.updateOne(
    { _id: complaint._id },
    { $push: { timeline: { date: now, actor: actor.name || "Registrar", note: `Assigned to ${list} (${complaint.committee}) for investigation.` } } }
  );
  await audit.record(actor, "case.members_assigned", "Complaint", complaint.caseId, { members: names, note: cleanNote });
  for (const u of fresh) notifyAssigned(u.email, complaint.caseId);

  return getCaseAssignments(complaint.caseId);
}

/** Admin takes a member off a case. The record is kept (removedAt) for the audit trail. */
async function unassignMember(caseId, memberId, actor) {
  const complaint = await loadCase(caseId);
  const row = await CaseAssignment.findOne({ complaint: complaint._id, member: memberId, ...ACTIVE });
  if (!row) throw AppError.notFound("That member isn't assigned to this case.");
  row.removedAt = new Date();
  row.removedByName = actor.name;
  await row.save();
  await audit.record(actor, "case.member_unassigned", "Complaint", complaint.caseId, { member: row.memberName });
  return getCaseAssignments(complaint.caseId);
}

/** Committee member: cases the Registrar assigned to them personally. Open cases first. */
async function myAssignedCases(user) {
  const rows = await CaseAssignment.find({ member: user.id, ...ACTIVE }).sort({ assignedAt: -1 }).lean();
  if (!rows.length) return [];
  const complaints = await Complaint.find({ _id: { $in: rows.map((r) => r.complaint) } }).lean();
  const byId = new Map(complaints.map((c) => [String(c._id), c]));

  const out = [];
  for (const r of rows) {
    const c = byId.get(String(r.complaint));
    if (!c) continue;
    const co = (await CaseAssignment.find({ complaint: r.complaint, ...ACTIVE }).select("memberName member").lean())
      .filter((x) => String(x.member) !== String(user.id))
      .map((x) => x.memberName);
    out.push({
      ...hecPolicy.redactComplaintForViewer(c, user),
      assignment: { ...assignmentView(r), coAssigned: co },
    });
  }
  const isOpen = (c) => c.status !== COMPLAINT_STATUS.RESOLVED;
  return out.sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)));
}

async function myOpenAssignedCount(user) {
  const rows = await CaseAssignment.find({ member: user.id, ...ACTIVE }).select("complaint").lean();
  if (!rows.length) return 0;
  return Complaint.countDocuments({ _id: { $in: rows.map((r) => r.complaint) }, status: { $ne: COMPLAINT_STATUS.RESOLVED } });
}

/**
 * Committee member's Profile: their own caseload, counted only from cases
 * assigned to them — by the Registrar ("Assigned to me") or by sitting on the
 * case's 3-member review panel — plus the committees they actually sit on.
 */
async function myCaseSummary(user) {
  const CommitteeReview = require("../models/CommitteeReview");
  const [assignments, panels, committees] = await Promise.all([
    CaseAssignment.find({ member: user.id, ...ACTIVE }).select("complaint").lean(),
    CommitteeReview.find({ "members.user": user.id, status: { $ne: "cancelled" } }).select("complaint").lean(),
    Committee.find({ "members.user": user.id }).select("name members isSeniorReviewPanel").sort({ createdAt: 1 }).lean(),
  ]);
  const byAdmin = new Set(assignments.map((a) => String(a.complaint)));
  const onPanel = new Set(panels.map((p) => String(p.complaint)));
  const ids = [...new Set([...byAdmin, ...onPanel])];
  const cases = ids.length ? await Complaint.find({ _id: { $in: ids } }).select("status dateFiled decisionDate updatedAt").lean() : [];

  const resolved = cases.filter((c) => c.status === COMPLAINT_STATUS.RESOLVED);
  const days = resolved.map((c) => hecPolicy.daysBetween(c.dateFiled, c.decisionDate || c.updatedAt)).filter((d) => Number.isFinite(d));
  return {
    assigned: cases.length,
    open: cases.length - resolved.length,
    resolved: resolved.length,
    avgDays: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : null,
    assignedByAdmin: cases.filter((c) => byAdmin.has(String(c._id))).length,
    onReviewPanels: cases.filter((c) => onPanel.has(String(c._id))).length,
    committees: committees.map((c) => ({
      name: c.name,
      role: (c.members.find((m) => m.user && String(m.user) === String(user.id)) || {}).role || "Member",
      isSeniorReviewPanel: Boolean(c.isSeniorReviewPanel),
    })),
  };
}

module.exports = {
  MAX_MEMBERS_PER_CASE,
  listRegisteredCommitteeMembers,
  getCaseAssignments,
  assignMembers,
  unassignMember,
  myAssignedCases,
  myOpenAssignedCount,
  myCaseSummary,
};
