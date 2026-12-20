// -----------------------------------------------------------------------
// Respondent notice and written defence
// (HEC Policy (Revised 2025) §8.4; AJK Act 2014 s.4(1))
//
//  * A member of the committee handling the case issues a statement of
//    charges. The HEC target is within 3 days of the written complaint;
//    the case page shows that date and whether it was met.
//  * The respondent gets a private, single-use link (no HRS account needed)
//    to read the charges and send a written defence. The defence is due
//    7 days after the charges are issued. A late defence is still accepted
//    for 7 more days and marked late; after the due date the committee may
//    proceed ex parte.
//  * If the respondent has a portal account, the link is also emailed to
//    that account (no case details in the email).
//  * One live notice per case. Withdrawing a notice lets the committee
//    issue a corrected one. The link is shown once, at issue.
//  * The defence is part of the material the AI agent examines.
// -----------------------------------------------------------------------

const crypto = require("crypto");

const RespondentNotice = require("../models/RespondentNotice");
const Complaint = require("../models/Complaint");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const audit = require("./audit.service");
const settingsService = require("./settings.service");
const logger = require("../utils/logger");
const env = require("../config/env");
const { sendMail } = require("../utils/mailer");
const { requireCaseAccess } = require("./caseAccess.service");
const { COMPLAINT_STATUS } = require("../config/constants");

const DAY_MS = 24 * 60 * 60 * 1000;
const CHARGES_WITHIN_DAYS = 3; // HEC §8.4
const DEFENCE_DAYS = 7; // HEC §8.4; AJK s.4(1)
const LATE_GRACE_DAYS = 7;

const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
const newToken = () => crypto.randomBytes(32).toString("base64url");
const appUrl = (path) => `${String(env.clientOrigin || "").replace(/\/+$/, "")}${path}`;

/** "awaiting" | "opened" | "received" | "overdue" | "revoked" | "closed" */
function noticeState(n, now = new Date()) {
  if (n.defence) return "received";
  if (n.revokedAt) return "revoked";
  if (new Date(n.expiresAt).getTime() <= now.getTime()) return "closed";
  if (new Date(n.defenceDueAt).getTime() <= now.getTime()) return "overdue";
  return n.openedAt ? "opened" : "awaiting";
}

function staffView(doc) {
  const n = typeof doc.toObject === "function" ? doc.toObject() : { ...doc };
  return {
    id: String(n._id),
    caseId: n.caseId,
    respondentLabel: n.respondentLabel || null,
    charges: n.charges,
    issuedByName: n.issuedByName,
    issuedAt: n.issuedAt,
    chargesDueBy: n.chargesDueBy || null,
    issuedOnTime: n.chargesDueBy ? new Date(n.issuedAt).getTime() <= new Date(n.chargesDueBy).getTime() : null,
    defenceDueAt: n.defenceDueAt,
    expiresAt: n.expiresAt,
    emailedToAccount: Boolean(n.emailedToAccount),
    openedAt: n.openedAt || null,
    revokedAt: n.revokedAt || null,
    revokedByName: n.revokedByName || null,
    defence: n.defence || null,
    state: noticeState(n),
  };
}

const chargesDueFor = (complaint) => new Date(new Date(complaint.dateFiled || complaint.createdAt || Date.now()).getTime() + CHARGES_WITHIN_DAYS * DAY_MS);

// ---------------------------------------------------------------------
// Committee / admin (authenticated)
// ---------------------------------------------------------------------

/** The case's notices (newest first) plus the HEC dates, for the committee and the Registrar. */
async function getForCase(caseId, actor) {
  const { complaint, as } = await requireCaseAccess(caseId, actor);
  const rows = await RespondentNotice.find({ complaint: complaint._id }).sort({ createdAt: -1 }).lean();
  if (as === "admin" && rows.some((r) => r.defence)) {
    await audit.record(actor, "respondent_defence.viewed", "Complaint", complaint.caseId, {});
  }
  return {
    caseId: complaint.caseId,
    respondentRole: complaint.filedAgainst?.role || null,
    respondentHasAccount: Boolean(complaint.filedAgainst?.user),
    chargesDueBy: chargesDueFor(complaint),
    defenceDays: DEFENCE_DAYS,
    canIssue: as === "committee" && complaint.status !== COMPLAINT_STATUS.RESOLVED && !rows.some((r) => !r.revokedAt && noticeState(r) !== "closed"),
    notices: rows.map(staffView),
  };
}

async function issue(caseId, actor, payload = {}) {
  const { complaint } = await requireCaseAccess(caseId, actor, { allowAdmin: false });
  if (complaint.status === COMPLAINT_STATUS.RESOLVED) throw AppError.badRequest("This case is resolved, so charges can no longer be issued.");

  const live = await RespondentNotice.findOne({ complaint: complaint._id, revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } });
  if (live) throw AppError.badRequest("A statement of charges is already open on this case. Withdraw it first to issue a corrected one.");

  const now = new Date();
  const token = newToken();
  const defenceDueAt = new Date(now.getTime() + DEFENCE_DAYS * DAY_MS);
  const notice = await RespondentNotice.create({
    complaint: complaint._id,
    caseId: complaint.caseId,
    committee: complaint.committee,
    tokenHash: hashToken(token),
    respondentLabel: payload.respondentLabel ? String(payload.respondentLabel).trim() : undefined,
    charges: String(payload.charges).trim(),
    issuedBy: actor.id,
    issuedByName: actor.name,
    issuedAt: now,
    chargesDueBy: chargesDueFor(complaint),
    defenceDueAt,
    expiresAt: new Date(defenceDueAt.getTime() + LATE_GRACE_DAYS * DAY_MS),
  });

  const path = `/respond/${token}`;
  // If the respondent has a portal account, send them the link as well.
  if (complaint.filedAgainst?.user) {
    const u = await User.findById(complaint.filedAgainst.user).select("email").lean();
    if (u?.email) {
      sendMail({
        to: u.email,
        subject: `Statement of charges — inquiry ${complaint.caseId}`,
        text:
          `The Inquiry Committee of the University has issued a statement of charges to you in inquiry ${complaint.caseId}.\n\n` +
          `Read it and send your written defence by ${defenceDueAt.toDateString()} through this private link (it works for you only):\n${appUrl(path)}\n\n` +
          "If no defence is received by then, the inquiry may proceed without it (HEC Policy §8.4).",
      }).catch((err) => logger.error(`Respondent notice email failed: ${err.message}`));
      notice.emailedToAccount = true;
      await notice.save();
    }
  }

  await Complaint.updateOne(
    { _id: complaint._id },
    { $push: { timeline: { date: now, actor: complaint.committee || "Inquiry committee", note: "Statement of charges issued to the respondent; written defence due within 7 days (HEC §8.4)." } } }
  );
  await audit.record(actor, "respondent_notice.issued", "Complaint", complaint.caseId, { noticeId: String(notice._id), defenceDueAt });

  return { notice: staffView(notice), token, path };
}

async function revoke(caseId, noticeId, actor) {
  const { complaint } = await requireCaseAccess(caseId, actor);
  const n = await RespondentNotice.findOne({ _id: noticeId, complaint: complaint._id });
  if (!n) throw AppError.notFound("Notice not found.");
  if (n.defence) throw AppError.badRequest("The respondent has already replied, so this notice can't be withdrawn.");
  if (!n.revokedAt) {
    n.revokedAt = new Date();
    n.revokedByName = actor.name;
    await n.save();
    await audit.record(actor, "respondent_notice.revoked", "Complaint", complaint.caseId, { noticeId: String(n._id) });
  }
  return staffView(n);
}

// ---------------------------------------------------------------------
// Respondent side (public, token only)
// ---------------------------------------------------------------------

const CLOSED = {
  received: "Your written defence has already been received. Each link can be used once.",
  revoked: "This statement of charges was withdrawn by the inquiry committee.",
  closed: "This link has closed.",
  case_closed: "This inquiry has concluded.",
};

async function findOpenOrThrow(token) {
  if (!token || String(token).length < 20 || String(token).length > 100) throw AppError.notFound("This link isn't valid. Check that you copied the whole link.");
  const n = await RespondentNotice.findOne({ tokenHash: hashToken(token) });
  if (!n) throw AppError.notFound("This link isn't valid. Check that you copied the whole link.");
  const state = noticeState(n);
  if (state === "received" || state === "revoked" || state === "closed") {
    throw new AppError(`${CLOSED[state]} If you need help, contact the HRS office.`, 410, "RESPONDENT_LINK_CLOSED", { reason: state });
  }
  const complaint = await Complaint.findById(n.complaint).select("caseId status");
  if (!complaint || complaint.status === COMPLAINT_STATUS.RESOLVED) {
    throw new AppError(`${CLOSED.case_closed} If you need help, contact the HRS office.`, 410, "RESPONDENT_LINK_CLOSED", { reason: "case_closed" });
  }
  return { n, complaint };
}

/** What the respondent sees: the charges and the deadline — never the complainant's identity. */
async function open(token) {
  const { n } = await findOpenOrThrow(token);
  if (!n.openedAt) {
    n.openedAt = new Date();
    await n.save();
    await audit.record({ name: "Respondent (secure link)", role: "Respondent" }, "respondent_notice.opened", "Complaint", n.caseId, { noticeId: String(n._id) });
  }
  const settings = await settingsService.getSettings();
  return {
    caseId: n.caseId,
    committee: n.committee,
    charges: n.charges,
    issuedAt: n.issuedAt,
    defenceDueAt: n.defenceDueAt,
    overdue: noticeState(n) === "overdue",
    institution: settings?.institution?.name || "University of Kotli",
  };
}

async function submitDefence(token, payload) {
  const { n, complaint } = await findOpenOrThrow(token);
  const now = new Date();
  const defence = {
    name: String(payload.name).trim(),
    text: String(payload.defence).trim(),
    submittedAt: now,
    late: now.getTime() > new Date(n.defenceDueAt).getTime(),
  };
  const res = await RespondentNotice.updateOne({ _id: n._id, defence: { $exists: false }, revokedAt: { $exists: false } }, { $set: { defence } });
  if (!res.modifiedCount) throw new AppError(`${CLOSED.received}`, 410, "RESPONDENT_LINK_CLOSED", { reason: "received" });

  await Complaint.updateOne(
    { _id: complaint._id },
    { $push: { timeline: { date: now, actor: "System", note: `The respondent's written defence was received${defence.late ? " (after the 7-day deadline)" : ""}.` } } }
  );
  await audit.record({ name: "Respondent (secure link)", role: "Respondent" }, "respondent_defence.submitted", "Complaint", n.caseId, { noticeId: String(n._id), late: defence.late });

  // Tell the member who issued the charges (no content in the email).
  if (n.issuedBy) {
    User.findById(n.issuedBy)
      .select("email")
      .lean()
      .then((u) =>
        u?.email
          ? sendMail({
              to: u.email,
              subject: `Respondent's defence received — case ${n.caseId}`,
              text: `The respondent has sent a written defence in case ${n.caseId}.\n\nSign in to HRS UOK to read it: ${appUrl("/committee/dashboard")}`,
            })
          : null
      )
      .catch((err) => logger.error(`Defence notice email failed: ${err.message}`));
  }
  return { caseId: n.caseId, submittedAt: now, late: defence.late };
}

/** For the AI agent: the latest defence on a case (or null). */
async function latestDefence(complaintId) {
  const n = await RespondentNotice.findOne({ complaint: complaintId, defence: { $exists: true } }).sort({ "defence.submittedAt": -1 }).lean();
  return n ? { text: n.defence.text, submittedAt: n.defence.submittedAt, late: n.defence.late, charges: n.charges } : null;
}

/** For the AI agent: was the respondent charged, and is the defence overdue (ex parte)? */
async function defenceStatus(complaintId) {
  const rows = await RespondentNotice.find({ complaint: complaintId, revokedAt: { $exists: false } }).sort({ createdAt: -1 }).lean();
  if (!rows.length) return { issued: false };
  const n = rows[0];
  return { issued: true, state: noticeState(n), issuedAt: n.issuedAt, defenceDueAt: n.defenceDueAt };
}

module.exports = {
  CHARGES_WITHIN_DAYS,
  DEFENCE_DAYS,
  getForCase,
  issue,
  revoke,
  open,
  submitDefence,
  latestDefence,
  defenceStatus,
  _noticeState: noticeState,
};
