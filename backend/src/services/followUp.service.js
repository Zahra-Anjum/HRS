// -----------------------------------------------------------------------
// Anonymous follow-up
//
// A report filed anonymously has no account behind it (by design — HEC
// Policy §9 confidentiality), so the reporter is given a follow-up code
// when they file. With the case ID and that code they can:
//   * see where the case stands (status, deadline, outcome), and
//   * read the committee's messages and reply,
// without revealing who they are. Only a hash of the code is stored; the
// code itself is shown once, on the success screen.
// -----------------------------------------------------------------------

const crypto = require("crypto");
const Complaint = require("../models/Complaint");
const CaseMessage = require("../models/CaseMessage");
const AppError = require("../utils/AppError");
const audit = require("./audit.service");
const notify = require("./investigationNotify.service");
const { COMPLAINT_STATUS, UNASSIGNED_COMMITTEE } = require("../config/constants");

// No 0/O/1/I/L — easy to read back and type.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

function newCode() {
  const bytes = crypto.randomBytes(12);
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

function normalise(code) {
  return String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function hashCode(code) {
  return crypto.createHash("sha256").update(`hrs-follow-up:${normalise(code)}`).digest("hex");
}

/** Called while filing an anonymous report. Returns the code to show once. */
function issue() {
  const code = newCode();
  return { code, codeHash: hashCode(code), issuedAt: new Date() };
}

const ANON_NAME = "Anonymous complainant";

async function findCase(caseId, code) {
  const id = String(caseId || "").trim().toUpperCase();
  const norm = normalise(code);
  // Same answer for a wrong case ID and a wrong code — nothing to enumerate.
  const invalid = () => AppError.notFound("That case ID and follow-up code don't match a report. Check both and try again.");
  if (!id || norm.length !== 12) throw invalid();
  const complaint = await Complaint.findOne({ caseId: id, "filedBy.anonymous": true }).select("+followUp.codeHash");
  if (!complaint || !complaint.followUp?.codeHash) throw invalid();
  const a = Buffer.from(complaint.followUp.codeHash, "hex");
  const b = Buffer.from(hashCode(norm), "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw invalid();
  return complaint;
}

function messageView(m) {
  const from = m.forwardedByName ? `Registrar's office, on behalf of ${m.committee}` : `${m.senderName}, ${m.committee}`;
  return {
    id: String(m._id),
    from,
    kind: m.kind,
    kindLabel: { info_request: "Request for information", hearing_notice: "Hearing notice", update: "Investigation update" }[m.kind] || "Message",
    subject: m.subject,
    body: m.body,
    hearing: m.hearing?.date || m.hearing?.location ? m.hearing : null,
    respondBy: m.respondBy || null,
    sentAt: m.deliveredAt || m.createdAt,
    unread: Boolean(m.unreadByComplainant),
    replies: (m.replies || []).map((r) => ({
      from: r.from,
      name: r.from === "complainant" ? "You" : r.from === "admin" ? "Registrar's office" : `${r.name}, ${m.committee}`,
      body: r.body,
      date: r.date,
    })),
  };
}

function statusView(c) {
  const open = [COMPLAINT_STATUS.PENDING_REVIEW, COMPLAINT_STATUS.UNDER_INVESTIGATION, COMPLAINT_STATUS.OVERDUE].includes(c.status);
  return {
    caseId: c.caseId,
    category: c.category,
    department: c.department,
    status: c.status,
    dateFiled: c.dateFiled,
    deadline: c.deadline,
    committeeAssigned: Boolean(c.committee && c.committee !== UNASSIGNED_COMMITTEE),
    open,
    outcome: c.status === COMPLAINT_STATUS.RESOLVED ? c.outcome || "A decision has been recorded." : null,
    decisionDate: c.decisionDate || null,
    // Timeline notes only, oldest first — the same entries a signed-in complainant sees.
    timeline: (c.timeline || []).map((t) => ({ date: t.date, note: t.note })),
  };
}

/** Public: the case's progress and the committee's messages. */
async function lookup({ caseId, code }) {
  const complaint = await findCase(caseId, code);
  const messages = await CaseMessage.find({ complaint: complaint._id, toAnonymous: true, delivery: "delivered" }).sort({ deliveredAt: -1, createdAt: -1 });
  await Complaint.updateOne({ _id: complaint._id }, { $set: { "followUp.lastUsedAt": new Date() } });
  // Opening the page counts as reading the messages.
  await CaseMessage.updateMany(
    { complaint: complaint._id, toAnonymous: true, delivery: "delivered", unreadByComplainant: true },
    { $set: { unreadByComplainant: false }, $min: { firstReadAt: new Date() } }
  );
  return { report: statusView(complaint), messages: messages.map(messageView) };
}

/** Public: the anonymous reporter replies to a committee message. */
async function reply({ caseId, code, messageId, body }) {
  const complaint = await findCase(caseId, code);
  const text = String(body || "").trim();
  if (!text) throw AppError.badRequest("Write a reply first.");
  if (text.length > 5000) throw AppError.badRequest("Keep the reply under 5,000 characters.");
  const message = await CaseMessage.findOne({ _id: messageId, complaint: complaint._id, toAnonymous: true, delivery: "delivered" });
  if (!message) throw AppError.notFound("Message not found.");
  message.replies.push({ from: "complainant", name: ANON_NAME, body: text, date: new Date() });
  message.unreadByCommittee = true;
  message.unreadByComplainant = false;
  if (!message.firstReadAt) message.firstReadAt = new Date();
  await message.save();
  await audit.record({ name: ANON_NAME, role: "Anonymous" }, "case_message.replied", "Complaint", complaint.caseId, {
    messageId: String(message._id),
    from: "anonymous-complainant",
  });
  notify.notifyCommitteeOfReply(message.sender, complaint.caseId);
  return messageView(message);
}

module.exports = { issue, hashCode, normalise, lookup, reply, ANON_NAME };
