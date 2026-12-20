const Complaint = require("../models/Complaint");
const AppError = require("../utils/AppError");
const audit = require("./audit.service");
const settingsService = require("./settings.service");
const hecPolicy = require("../utils/hecPolicy");
const { nextCaseId } = require("../utils/caseId");
const { ROLES, COMPLAINT_STATUS, UNASSIGNED_COMMITTEE, PRIORITY } = require("../config/constants");

// Complaints against a Head of Department (possibly the HOD looking).
const HOD_RESPONDENT_RX = /\b(hod|head of (the )?department)\b/i;

/** @param {{status?,category?,department?,committee?}} filters, current viewer for redaction */
async function getComplaints(filters, viewer) {
  const query = {};
  if (filters.status) query.status = filters.status;
  if (filters.category) query.category = filters.category;
  if (filters.department) query.department = filters.department;
  if (filters.committee) query.committee = filters.committee;

  // An HOD only ever gets a read-only window onto their own department's
  // cases — force this regardless of what was requested in the query
  // string, so one HOD can never browse another department's complaints.
  if (viewer?.role === ROLES.HOD) {
    query.department = viewer.department;
    // Never a complaint against an HOD (it may be against this HOD).
    query["filedAgainst.role"] = { $not: HOD_RESPONDENT_RX };
    query["filedAgainst.user"] = { $ne: viewer.id };
  }

  // A committee member sees only their own committee's cases (and cases on
  // their review panels) — never another committee's (HEC Policy §9).
  if (viewer?.role === ROLES.COMMITTEE_MEMBER) {
    Object.assign(query, await require("./caseAccess.service").committeeMemberCaseFilter(viewer));
  }

  const rows = await Complaint.find(query).sort({ dateFiled: -1 }).lean();
  return rows.map((c) => hecPolicy.redactComplaintForViewer(c, viewer));
}

async function getComplaintById(id, viewer) {
  const isCaseId = /^HRS-\d{4}-\d+$/.test(id);
  const found = isCaseId ? await Complaint.findOne({ caseId: id }).lean() : await Complaint.findById(id).lean();
  if (!found) throw AppError.notFound("Complaint not found.");

  // A reporter may only view their own case. The Registrar sees every case;
  // a committee member only cases their committee (or review panel) handles.
  const privileged =
    viewer?.role === ROLES.ADMIN ||
    (viewer?.role === ROLES.COMMITTEE_MEMBER && (await require("./caseAccess.service").canSeeCase(found, viewer)));
  const isOwner = found.filedBy?.user && String(found.filedBy.user) === String(viewer?.id);
  // An HOD may look in on any case within their own department — strictly
  // to watch, never to act (updateComplaint/addTimelineEntry stay locked
  // to Registrar/Committee, so this grants read access only).
  const isDeptHod =
    viewer?.role === ROLES.HOD &&
    found.department === viewer?.department &&
    !HOD_RESPONDENT_RX.test(found.filedAgainst?.role || "") &&
    String(found.filedAgainst?.user || "") !== String(viewer?.id);
  if (!privileged && !isOwner && !isDeptHod) throw AppError.forbidden("You do not have access to this complaint.");

  return hecPolicy.redactComplaintForViewer(found, viewer);
}

/** Complaints filed by the signed-in reporter. */
async function getMyComplaints(userId) {
  return Complaint.find({ "filedBy.user": userId }).sort({ dateFiled: -1 }).lean();
}

/**
 * @param {object} payload - category, department, filedAgainst{role,name}, description, anonymous, evidence[]
 * @param {{id,name,role}} filer
 */
async function createComplaint(payload, filer) {
  const sla = await settingsService.getSla();
  const caseId = await nextCaseId();
  const dateFiled = new Date();
  const deadline = hecPolicy.computeInvestigationDeadline(dateFiled, sla);

  const anonymous = Boolean(payload.anonymous);
  // Anonymous reporters get a follow-up code (shown once) instead of an inbox.
  const followUp = anonymous ? require("./followUp.service").issue() : null;

  const complaint = await Complaint.create({
    caseId,
    category: payload.category,
    department: payload.department,
    filedBy: anonymous
      ? { anonymous: true, user: null, regNumber: null, name: null }
      : { anonymous: false, user: filer.id, regNumber: payload.regNumber, name: filer.name },
    filedAgainst: {
      role: payload.filedAgainst?.role,
      name: "Withheld pending inquiry",
    },
    followUp: followUp ? { codeHash: followUp.codeHash, issuedAt: followUp.issuedAt } : undefined,
    dateFiled,
    deadline,
    status: COMPLAINT_STATUS.PENDING_REVIEW,
    priority: payload.priority && Object.values(PRIORITY).includes(payload.priority) ? payload.priority : PRIORITY.MEDIUM,
    committee: UNASSIGNED_COMMITTEE,
    description: payload.description,
    evidence: payload.evidence || [],
    timeline: [
      { date: dateFiled, actor: "System", note: "Complaint submitted and logged." },
      { date: dateFiled, actor: "System", note: "Awaiting triage and committee assignment." },
    ],
  });

  await audit.record(filer, "complaint.filed", "Complaint", complaint.caseId, { anonymous, category: payload.category });

  // Senior offices: forward to the Vice Chancellor / Registrar automatically
  // when the case's sensitivity and priority call for it (never throws).
  await require("./seniorRouting.service").onComplaintFiled(complaint);

  // AI agent: prepare a suggested solution for the new case in the
  // background (never delays or affects filing).
  if (require("../config/env").ai.autoSolution) {
    require("./caseSolution.service").generateInBackground(complaint.caseId, { name: "System", role: "System" });
  }
  const view = hecPolicy.redactComplaintForViewer(complaint.toJSON(), filer);
  delete view.followUp;
  if (followUp) view.followUpCode = followUp.code; // the only time it is ever shown
  return view;
}

const ALLOWED_PATCH_FIELDS = ["status", "committee", "priority", "caseOutcomeCode", "outcome"];

/** Admin/committee patch — status, committee assignment, priority, outcome. */
async function updateComplaint(caseId, patch, actor) {
  const complaint = await Complaint.findOne({ caseId });
  if (!complaint) throw AppError.notFound("Complaint not found.");
  if (actor?.role === ROLES.COMMITTEE_MEMBER) {
    await require("./caseAccess.service").assertCanSeeCase(complaint, actor);
    // Only the Registrar assigns or moves cases between committees.
    if (patch.committee !== undefined && patch.committee !== complaint.committee) {
      throw AppError.forbidden("Only the Registrar can assign a case to a committee.");
    }
  }

  const update = {};
  for (const key of ALLOWED_PATCH_FIELDS) if (patch[key] !== undefined) update[key] = patch[key];

  // Sec. 5 — the moment a case resolves, freeze the decision date so the
  // appeal clock starts from a fixed point rather than "whenever it was
  // last touched".
  if (update.status === COMPLAINT_STATUS.RESOLVED && complaint.status !== COMPLAINT_STATUS.RESOLVED) {
    update.decisionDate = new Date();
  }

  const previousCommittee = complaint.committee;
  const previousState = { priority: complaint.priority, status: complaint.status, caseOutcomeCode: complaint.caseOutcomeCode };
  Object.assign(complaint, update);
  await complaint.save();

  await audit.record(actor, "complaint.updated", "Complaint", complaint.caseId, update);

  // Senior offices: a raised priority, overdue, appeal or escalation can
  // mean the VC / Registrar should now see this case (never throws).
  await require("./seniorRouting.service").onComplaintUpdated(previousState, complaint.toObject(), actor);

  // Committee review: when the Registrar assigns (or changes) the committee, the
  // case and its AI-suggested solution go to 3 members of that committee.
  // The hook never throws, so saving the case can't fail because of it.
  if (update.committee !== undefined && update.committee !== previousCommittee) {
    await require("./committeeReview.service").onCommitteeAssigned(complaint.toObject(), actor);
    return hecPolicy.redactComplaintForViewer((await Complaint.findOne({ caseId }).lean()) || complaint.toJSON(), actor);
  }
  return hecPolicy.redactComplaintForViewer(complaint.toJSON(), actor);
}

async function addTimelineEntry(caseId, note, actor) {
  const complaint = await Complaint.findOne({ caseId });
  if (!complaint) throw AppError.notFound("Complaint not found.");
  if (actor?.role === ROLES.COMMITTEE_MEMBER) await require("./caseAccess.service").assertCanSeeCase(complaint, actor);

  complaint.timeline.push({ date: new Date(), actor: actor?.name || "System", note });
  await complaint.save();

  await audit.record(actor, "complaint.note_added", "Complaint", complaint.caseId, { note });
  return hecPolicy.redactComplaintForViewer(complaint.toJSON(), actor);
}

/** HEC Sec. 6 — file an appeal within the configured window after resolution. */
async function fileAppeal(caseId, actor, reason) {
  const sla = await settingsService.getSla();
  const complaint = await Complaint.findOne({ caseId });
  if (!complaint) throw AppError.notFound("Complaint not found.");

  // HEC §11: the complainant or the respondent may appeal — nobody else.
  const isComplainant = complaint.filedBy?.user && String(complaint.filedBy.user) === String(actor?.id);
  const isRespondent = complaint.filedAgainst?.user && String(complaint.filedAgainst.user) === String(actor?.id);
  if (!isComplainant && !isRespondent) throw AppError.forbidden("Only the complainant or the respondent can appeal this decision.");

  const decision = hecPolicy.canFileAppeal(complaint, sla);
  if (!decision.allowed) throw AppError.badRequest(decision.reason);

  complaint.status = COMPLAINT_STATUS.APPEAL_IN_REVIEW;
  complaint.appeal = { filed: true, filedAt: new Date(), filedBy: actor?.name, reason };
  complaint.timeline.push({
    date: new Date(),
    actor: actor?.name || "You",
    note: "Filed an appeal against the committee's decision.",
  });
  await complaint.save();

  await audit.record(actor, "complaint.appealed", "Complaint", complaint.caseId, { reason });

  // Senior offices: appeals go to the Vice Chancellor and Registrar.
  await require("./seniorRouting.service").routeComplaint(complaint, { trigger: "appeal", actor });
  return hecPolicy.redactComplaintForViewer(complaint.toJSON(), actor);
}

/** Sec. 5 — sweep run by the scheduled job to flag lapsed cases as Overdue. */
async function sweepOverdueComplaints() {
  const now = new Date();
  const candidates = await Complaint.find({
    status: { $in: [COMPLAINT_STATUS.PENDING_REVIEW, COMPLAINT_STATUS.UNDER_INVESTIGATION] },
    deadline: { $lt: now },
  });

  let count = 0;
  for (const c of candidates) {
    c.status = COMPLAINT_STATUS.OVERDUE;
    c.timeline.push({ date: now, actor: "System", note: "Investigation window elapsed — flagged Overdue per HEC policy." });
    await c.save();
    await audit.record({ name: "System", role: "System" }, "complaint.overdue_flagged", "Complaint", c.caseId);
    // Senior offices: overdue cases go to the Registrar (and the VC if sensitive).
    await require("./seniorRouting.service").routeComplaint(c, { trigger: "overdue" });
    count += 1;
  }
  return count;
}

/**
 * HEC Sec. 5 — daily reminder before the investigation deadline. Emails the
 * members of the assigned committee (and the Registrar) once per deadline,
 * `reminderDays` before it. Emails carry no case content — only the case ID,
 * the date, and a link to sign in. Respects each person's "Deadline
 * reminders" notification setting.
 */
async function sendDeadlineReminders({ now = new Date() } = {}) {
  const sla = await settingsService.getSla();
  const days = Number(sla?.reminderDays) || 5;
  const until = hecPolicy.addDays(now, days);
  const candidates = await Complaint.find({
    status: { $in: [COMPLAINT_STATUS.PENDING_REVIEW, COMPLAINT_STATUS.UNDER_INVESTIGATION] },
    deadline: { $gte: now, $lte: until },
  }).select("caseId committee deadline reminder");

  const due = candidates.filter((c) => !c.reminder?.forDeadline || new Date(c.reminder.forDeadline).getTime() !== new Date(c.deadline).getTime());
  if (!due.length) return { sent: 0, cases: [] };

  const User = require("../models/User");
  const Committee = require("../models/Committee");
  const { sendMail } = require("../utils/mailer");
  const env = require("../config/env");
  const { USER_STATUS } = require("../config/constants");
  const appUrl = (path) => `${String(env.clientOrigin || "").replace(/\/+$/, "")}${path}`;
  const wants = (u) => u && u.email && u.status !== USER_STATUS.SUSPENDED && u.notificationPrefs?.deadlineReminders !== false;

  const admins = (await User.find({ role: ROLES.ADMIN }).select("email status notificationPrefs").lean()).filter(wants);
  let sent = 0;
  for (const c of due) {
    const left = Math.max(0, hecPolicy.daysBetween(now, c.deadline));
    const dateStr = new Date(c.deadline).toISOString().slice(0, 10);
    const assigned = c.committee && c.committee !== UNASSIGNED_COMMITTEE;
    let members = [];
    if (assigned) {
      const committee = await Committee.findOne({ name: c.committee }).select("members.user").lean();
      const ids = (committee?.members || []).map((m) => m.user).filter(Boolean);
      members = ids.length ? (await User.find({ _id: { $in: ids } }).select("email status notificationPrefs").lean()).filter(wants) : [];
    }
    for (const m of members) {
      await sendMail({
        to: m.email,
        subject: `Reminder: case ${c.caseId} is due in ${left} day${left === 1 ? "" : "s"}`,
        text:
          `The inquiry into case ${c.caseId} is due by ${dateStr} (HEC Policy, Sec. 5).\n\n` +
          "For confidentiality, no case details are included in this email.\n" +
          `Sign in to HRS UOK to continue: ${appUrl("/committee/dashboard")}`,
      }).catch(() => null);
      sent += 1;
    }
    for (const a of admins) {
      await sendMail({
        to: a.email,
        subject: `Reminder: case ${c.caseId} is due in ${left} day${left === 1 ? "" : "s"}${assigned ? "" : " — no committee assigned"}`,
        text:
          `Case ${c.caseId} is due by ${dateStr}${assigned ? ` (${c.committee})` : " and has no committee assigned yet"}.\n\n` +
          `Sign in to HRS UOK to follow up: ${appUrl("/admin/complaints")}`,
      }).catch(() => null);
      sent += 1;
    }
    c.set("reminder.sentAt", now);
    c.set("reminder.forDeadline", c.deadline);
    await c.save();
    await audit.record({ name: "System", role: "System" }, "complaint.deadline_reminder", "Complaint", c.caseId, { daysLeft: left, recipients: members.length + admins.length });
  }
  return { sent, cases: due.map((c) => c.caseId) };
}

module.exports = {
  sendDeadlineReminders,
  getComplaints,
  getComplaintById,
  getMyComplaints,
  createComplaint,
  updateComplaint,
  addTimelineEntry,
  fileAppeal,
  sweepOverdueComplaints,
};
