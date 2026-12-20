// -----------------------------------------------------------------------
// Witness links
//
//  * A committee member assigned to a case creates a link for one witness.
//    The witness opens it — no HRS account needed — and writes a statement.
//  * Each link is single-use and expires (3–30 days, default 14). The
//    committee can withdraw ("revoke") a link at any time.
//  * Only a SHA-256 hash of the token is stored. The full link is returned
//    once, at creation, for the committee member to copy or share.
//  * The witness sees only the case reference, the committee's name and
//    the committee's short note — never the complaint, the complainant or
//    the respondent.
//  * Statements are visible to the assigned committee and the Registrar only.
// -----------------------------------------------------------------------

const crypto = require("crypto");

const WitnessLink = require("../models/WitnessLink");
const Complaint = require("../models/Complaint");
const AppError = require("../utils/AppError");
const audit = require("./audit.service");
const settingsService = require("./settings.service");
const notify = require("./investigationNotify.service");
const { requireCaseAccess } = require("./caseAccess.service");
const { COMPLAINT_STATUS } = require("../config/constants");

const DAY_MS = 24 * 60 * 60 * 1000;
const ALLOWED_TTL_DAYS = [3, 7, 14, 30];
const DEFAULT_TTL_DAYS = 14;
const MAX_OPEN_LINKS_PER_CASE = 20;

const hashToken = (token) => crypto.createHash("sha256").update(String(token)).digest("hex");
const newToken = () => crypto.randomBytes(32).toString("base64url");

/** "active" | "opened" | "submitted" | "revoked" | "expired" */
function linkState(link, now = new Date()) {
  if (link.statement) return "submitted";
  if (link.revokedAt) return "revoked";
  if (new Date(link.expiresAt).getTime() <= now.getTime()) return "expired";
  return link.openedAt ? "opened" : "active";
}

function toStaffView(linkDoc) {
  const link = typeof linkDoc.toJSON === "function" ? linkDoc.toJSON() : { ...linkDoc };
  if (link._id) {
    link.id = String(link._id);
    delete link._id;
  }
  delete link.tokenHash;
  delete link.__v;
  delete link.complaint;
  if (link.createdBy) link.createdBy = String(link.createdBy);
  return { ...link, state: linkState(link) };
}

// ---------------------------------------------------------------------
// Committee side (authenticated)
// ---------------------------------------------------------------------

async function createLink(caseId, actor, payload = {}) {
  const { complaint } = await requireCaseAccess(caseId, actor, { allowAdmin: false });
  if (complaint.status === COMPLAINT_STATUS.RESOLVED) {
    throw AppError.badRequest("This case has been resolved, so witness statements are no longer being collected.");
  }

  const now = new Date();
  const openCount = await WitnessLink.countDocuments({
    complaint: complaint._id,
    statement: { $exists: false },
    revokedAt: { $exists: false },
    expiresAt: { $gt: now },
  });
  if (openCount >= MAX_OPEN_LINKS_PER_CASE) {
    throw AppError.badRequest(`This case already has ${MAX_OPEN_LINKS_PER_CASE} open witness links. Withdraw unused ones first.`);
  }

  const days = ALLOWED_TTL_DAYS.includes(Number(payload.expiresInDays)) ? Number(payload.expiresInDays) : DEFAULT_TTL_DAYS;
  const token = newToken();

  const link = await WitnessLink.create({
    complaint: complaint._id,
    caseId: complaint.caseId,
    committee: complaint.committee,
    tokenHash: hashToken(token),
    witnessLabel: payload.witnessLabel ? String(payload.witnessLabel).trim() : undefined,
    note: payload.note ? String(payload.note).trim() : undefined,
    createdBy: actor.id,
    createdByName: actor.name,
    expiresAt: new Date(now.getTime() + days * DAY_MS),
  });

  // Never log the token itself.
  await audit.record(actor, "witness_link.created", "Complaint", complaint.caseId, {
    linkId: String(link._id),
    expiresAt: link.expiresAt,
  });

  return { link: toStaffView(link), token, path: `/witness/${token}` };
}

async function listLinks(caseId, actor) {
  const { complaint, as } = await requireCaseAccess(caseId, actor);
  const rows = await WitnessLink.find({ complaint: complaint._id }).sort({ createdAt: -1 }).lean();

  const statementCount = rows.filter((r) => r.statement).length;
  if (as === "admin" && statementCount > 0) {
    await audit.record(actor, "witness_statements.viewed", "Complaint", complaint.caseId, { count: statementCount });
  }
  return rows.map(toStaffView);
}

async function revokeLink(caseId, linkId, actor) {
  const { complaint } = await requireCaseAccess(caseId, actor);
  const link = await WitnessLink.findOne({ _id: linkId, complaint: complaint._id });
  if (!link) throw AppError.notFound("Witness link not found.");
  if (link.statement) throw AppError.badRequest("This link has already been used, so there is nothing to withdraw.");
  if (link.revokedAt) return toStaffView(link);

  link.revokedAt = new Date();
  link.revokedByName = actor.name;
  await link.save();

  await audit.record(actor, "witness_link.revoked", "Complaint", complaint.caseId, { linkId: String(link._id) });
  return toStaffView(link);
}

// ---------------------------------------------------------------------
// Witness side (public, token only)
// ---------------------------------------------------------------------

const CLOSED_MESSAGES = {
  submitted: "A statement has already been sent with this link. Each link can only be used once.",
  revoked: "This link was withdrawn by the inquiry committee.",
  expired: "This link has expired.",
  case_closed: "This inquiry has concluded, so statements are no longer being collected.",
};

function closedError(reason) {
  return new AppError(
    `${CLOSED_MESSAGES[reason]} If you still need to give a statement, contact the person who sent you the link.`,
    410,
    "WITNESS_LINK_CLOSED",
    { reason }
  );
}

async function findOpenLinkOrThrow(token) {
  if (!token || String(token).length < 20 || String(token).length > 100) {
    throw AppError.notFound("This witness link isn't valid. Check that you copied the whole link.");
  }
  const link = await WitnessLink.findOne({ tokenHash: hashToken(token) });
  if (!link) throw AppError.notFound("This witness link isn't valid. Check that you copied the whole link.");

  const state = linkState(link);
  if (state === "submitted" || state === "revoked" || state === "expired") throw closedError(state);

  const complaint = await Complaint.findById(link.complaint).select("caseId status");
  if (!complaint || complaint.status === COMPLAINT_STATUS.RESOLVED) throw closedError("case_closed");

  return { link, complaint };
}

/** What a witness sees when they open the link. Deliberately minimal. */
async function openInvite(token) {
  const { link } = await findOpenLinkOrThrow(token);

  if (!link.openedAt) {
    link.openedAt = new Date();
    await link.save();
  }

  const settings = await settingsService.getSettings();
  return {
    caseId: link.caseId,
    committee: link.committee,
    note: link.note || null,
    requestedBy: link.createdByName,
    expiresAt: link.expiresAt,
    institution: settings?.institution?.name || "University of Kotli",
  };
}

async function submitStatement(token, payload) {
  const { link, complaint } = await findOpenLinkOrThrow(token);

  const statement = {
    name: String(payload.name).trim(),
    contact: payload.contact ? String(payload.contact).trim() : undefined,
    relation: payload.relation ? String(payload.relation).trim() : undefined,
    text: String(payload.statement).trim(),
    submittedAt: new Date(),
  };

  // Conditional update so two simultaneous submits can't both succeed.
  const res = await WitnessLink.updateOne(
    { _id: link._id, statement: { $exists: false }, revokedAt: { $exists: false } },
    { $set: { statement } }
  );
  if (!res.modifiedCount) throw closedError("submitted");

  await Complaint.updateOne(
    { _id: complaint._id },
    {
      $push: {
        timeline: { date: new Date(), actor: "System", note: "A witness statement was received through a secure witness link." },
      },
    }
  );

  await audit.record({ name: "Witness (secure link)", role: "Witness" }, "witness_statement.submitted", "Complaint", link.caseId, {
    linkId: String(link._id),
  });

  notify.notifyWitnessStatementReceived(link.createdBy, link.caseId);
  return { caseId: link.caseId, submittedAt: statement.submittedAt };
}

module.exports = {
  ALLOWED_TTL_DAYS,
  DEFAULT_TTL_DAYS,
  createLink,
  listLinks,
  revokeLink,
  openInvite,
  submitStatement,
  // exported for tests
  _hashToken: hashToken,
  _linkState: linkState,
};
