// -----------------------------------------------------------------------
// Messages from the inquiry committee to the complainant
//
//  * Only a member of the committee assigned to the case can start a
//    message. The recipient is always the person who filed the case —
//    the committee never types an address, so a message can't go astray.
//  * Anonymous reports have no account attached (by design), so they
//    can't be messaged. The API says so plainly instead of failing.
//  * Respects the complainant's "Allow the committee to contact me
//    directly" privacy setting: if it's off, the message is held until
//    the Registrar forwards it, and the committee can't reply on the thread.
//  * The complainant gets an in-portal notification (Messages, with an
//    unread count) and a content-free email notice.
// -----------------------------------------------------------------------

const CaseMessage = require("../models/CaseMessage");
const Complaint = require("../models/Complaint");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const audit = require("./audit.service");
const notify = require("./investigationNotify.service");
const { requireCaseAccess, isAssignedCommitteeMember } = require("./caseAccess.service");
const { ROLES, USER_STATUS } = require("../config/constants");

const { DELIVERY, MESSAGE_KINDS } = CaseMessage;

const KIND_LABELS = {
  [MESSAGE_KINDS.INFO_REQUEST]: "Request for information",
  [MESSAGE_KINDS.HEARING_NOTICE]: "Hearing notice",
  [MESSAGE_KINDS.UPDATE]: "Investigation update",
  [MESSAGE_KINDS.GENERAL]: "Message",
};

// ---------------------------------------------------------------------
// Shapes sent over the wire
// ---------------------------------------------------------------------

function plain(doc) {
  const m = typeof doc.toJSON === "function" ? doc.toJSON() : { ...doc };
  if (m._id) {
    m.id = String(m._id);
    delete m._id;
  }
  delete m.__v;
  return m;
}

/** What the committee/admin see — everything, including delivery state. */
function toStaffView(doc) {
  const m = plain(doc);
  return {
    id: m.id,
    caseId: m.caseId,
    committee: m.committee,
    senderName: m.senderName,
    senderRole: m.senderRole,
    kind: m.kind,
    kindLabel: KIND_LABELS[m.kind] || "Message",
    subject: m.subject,
    body: m.body,
    hearing: m.hearing?.date || m.hearing?.location ? m.hearing : null,
    respondBy: m.respondBy || null,
    delivery: m.delivery,
    deliveredAt: m.deliveredAt || null,
    forwardedByName: m.forwardedByName || null,
    seenAt: m.firstReadAt || null,
    unreadByCommittee: Boolean(m.unreadByCommittee),
    replies: m.replies || [],
    toAnonymous: Boolean(m.toAnonymous),
    createdAt: m.createdAt,
  };
}

/** What the complainant sees — no internal ids, no delivery mechanics. */
function toComplainantView(doc) {
  const m = plain(doc);
  const from = m.forwardedByName ? `Registrar's office, on behalf of ${m.committee}` : `${m.senderName}, ${m.committee}`;
  return {
    id: m.id,
    caseId: m.caseId,
    from,
    kind: m.kind,
    kindLabel: KIND_LABELS[m.kind] || "Message",
    subject: m.subject,
    body: m.body,
    hearing: m.hearing?.date || m.hearing?.location ? m.hearing : null,
    respondBy: m.respondBy || null,
    sentAt: m.deliveredAt || m.createdAt,
    unread: Boolean(m.unreadByComplainant),
    // Replies from committee members are labelled with their committee;
    // replies via the Registrar's office are labelled as such.
    replies: (m.replies || []).map((r) => ({
      from: r.from,
      name: r.from === "complainant" ? "You" : r.from === "admin" ? "Registrar's office" : `${r.name}, ${m.committee}`,
      body: r.body,
      date: r.date,
    })),
  };
}

// ---------------------------------------------------------------------
// Who is the complainant, and can they be messaged?
// ---------------------------------------------------------------------

async function recipientFor(complaint) {
  if (complaint.filedBy?.anonymous || !complaint.filedBy?.user) {
    // Anonymous reports filed with a follow-up code can still be messaged:
    // the reporter reads and replies on the follow-up page.
    const withCode = complaint.followUp?.issuedAt
      ? true
      : Boolean(await Complaint.exists({ _id: complaint._id, "followUp.issuedAt": { $exists: true } }));
    if (withCode) {
      return {
        available: true,
        anonymous: true,
        id: null,
        name: "Anonymous complainant",
        directContactAllowed: true,
        note: "Filed anonymously. The complainant reads messages on the follow-up page with their case ID and code — they get no email, so give a reasonable time to respond.",
      };
    }
    return {
      available: false,
      anonymous: true,
      reason: "This report was filed anonymously before follow-up codes existed, so there is no way to message the complainant.",
    };
  }
  const user = await User.findById(complaint.filedBy.user).select("name status privacyPrefs").lean();
  if (!user) {
    return { available: false, anonymous: false, reason: "The complainant's account no longer exists." };
  }
  if (user.status === USER_STATUS.SUSPENDED) {
    return { available: false, anonymous: false, name: user.name, reason: "The complainant's account is suspended." };
  }
  const directContactAllowed = user.privacyPrefs?.allowCommitteeContact !== false;
  return { available: true, anonymous: false, id: String(user._id), name: user.name, directContactAllowed };
}

function publicRecipient(r) {
  const { id, ...rest } = r;
  return rest;
}

// ---------------------------------------------------------------------
// Committee / admin side
// ---------------------------------------------------------------------

async function getCaseMessages(caseId, actor) {
  const { complaint, as } = await requireCaseAccess(caseId, actor);
  const recipient = await recipientFor(complaint);
  const rows = await CaseMessage.find({ complaint: complaint._id }).sort({ createdAt: -1 });

  // Reading never changes anything; the panel calls markCaseRepliesRead()
  // separately, so a repeated or concurrent load can't hide "New reply".
  return { recipient: publicRecipient(recipient), viewerAs: as, messages: rows.map(toStaffView) };
}

/** Committee member opened the panel: the complainant's replies count as read. */
async function markCaseRepliesRead(caseId, actor) {
  const { complaint, as } = await requireCaseAccess(caseId, actor);
  if (as !== "committee") return { updated: 0 };
  const res = await CaseMessage.updateMany({ complaint: complaint._id, unreadByCommittee: true }, { $set: { unreadByCommittee: false } });
  return { updated: res.modifiedCount || 0 };
}

async function sendMessage(caseId, actor, payload) {
  const { complaint } = await requireCaseAccess(caseId, actor, { allowAdmin: false });
  const recipient = await recipientFor(complaint);
  if (!recipient.available) throw AppError.badRequest(recipient.reason);

  const kind = Object.values(MESSAGE_KINDS).includes(payload.kind) ? payload.kind : MESSAGE_KINDS.GENERAL;
  const held = !recipient.directContactAllowed;
  const now = new Date();

  const message = await CaseMessage.create({
    complaint: complaint._id,
    caseId: complaint.caseId,
    committee: complaint.committee,
    recipient: recipient.id || null,
    toAnonymous: Boolean(recipient.anonymous),
    sender: actor.id,
    senderName: actor.name,
    senderRole: actor.role,
    kind,
    subject: String(payload.subject).trim(),
    body: String(payload.body).trim(),
    hearing:
      kind === MESSAGE_KINDS.HEARING_NOTICE
        ? { date: payload.hearingDate ? new Date(payload.hearingDate) : undefined, location: payload.hearingLocation?.trim() || undefined }
        : undefined,
    respondBy: payload.respondBy ? new Date(payload.respondBy) : undefined,
    delivery: held ? DELIVERY.HELD_FOR_ADMIN : DELIVERY.DELIVERED,
    deliveredAt: held ? undefined : now,
    unreadByComplainant: !held,
  });

  await audit.record(actor, "case_message.sent", "Complaint", complaint.caseId, {
    messageId: String(message._id),
    kind,
    delivery: message.delivery,
  });

  if (held) notify.notifyAdminsOfHeldMessage(complaint.caseId);
  else if (recipient.id) notify.notifyComplainant(recipient.id, complaint.caseId);

  return { message: toStaffView(message), recipient: publicRecipient(recipient) };
}

/** Admin passes on a message that was held because of the complainant's privacy setting. */
async function forwardHeldMessage(caseId, messageId, actor) {
  if (actor?.role !== ROLES.ADMIN) throw AppError.forbidden("Only the Registrar can forward held messages.");
  const complaint = await Complaint.findOne({ caseId: String(caseId) }).select("_id caseId");
  if (!complaint) throw AppError.notFound("Complaint not found.");

  const message = await CaseMessage.findOne({ _id: messageId, complaint: complaint._id });
  if (!message) throw AppError.notFound("Message not found.");
  if (message.delivery !== DELIVERY.HELD_FOR_ADMIN) throw AppError.badRequest("This message has already been delivered.");

  message.delivery = DELIVERY.DELIVERED;
  message.deliveredAt = new Date();
  message.forwardedByName = actor.name;
  message.unreadByComplainant = true;
  await message.save();

  await audit.record(actor, "case_message.forwarded", "Complaint", complaint.caseId, { messageId: String(message._id) });
  notify.notifyComplainant(message.recipient, complaint.caseId);
  return toStaffView(message);
}

// ---------------------------------------------------------------------
// Complainant side
// ---------------------------------------------------------------------

async function listMyMessages(user, { caseId } = {}) {
  const query = { recipient: user.id, delivery: DELIVERY.DELIVERED };
  if (caseId) query.caseId = String(caseId);
  const rows = await CaseMessage.find(query).sort({ deliveredAt: -1, createdAt: -1 });
  return rows.map(toComplainantView);
}

async function myUnreadCount(user) {
  return CaseMessage.countDocuments({ recipient: user.id, delivery: DELIVERY.DELIVERED, unreadByComplainant: true });
}

async function markRead(messageId, user) {
  const message = await CaseMessage.findOne({ _id: messageId, recipient: user.id, delivery: DELIVERY.DELIVERED });
  if (!message) throw AppError.notFound("Message not found.");
  if (message.unreadByComplainant || !message.firstReadAt) {
    message.unreadByComplainant = false;
    if (!message.firstReadAt) message.firstReadAt = new Date();
    await message.save();
  }
  return toComplainantView(message);
}

// ---------------------------------------------------------------------
// Replies (complainant, assigned committee, or the Registrar)
// ---------------------------------------------------------------------

async function reply(messageId, actor, bodyText) {
  const message = await CaseMessage.findById(messageId);
  if (!message) throw AppError.notFound("Message not found.");
  const body = String(bodyText || "").trim();

  // 1) The complainant replying.
  if (message.recipient && String(message.recipient) === String(actor.id)) {
    if (message.delivery !== DELIVERY.DELIVERED) throw AppError.notFound("Message not found.");
    message.replies.push({ from: "complainant", name: actor.name, body, date: new Date() });
    message.unreadByCommittee = true;
    message.unreadByComplainant = false;
    if (!message.firstReadAt) message.firstReadAt = new Date();
    await message.save();
    await audit.record(actor, "case_message.replied", "Complaint", message.caseId, { messageId: String(message._id), from: "complainant" });
    notify.notifyCommitteeOfReply(message.sender, message.caseId);
    return { as: "complainant", message: toComplainantView(message) };
  }

  const complaint = await Complaint.findById(message.complaint).select("caseId committee filedBy");
  if (!complaint) throw AppError.notFound("Message not found.");

  // 2) A member of the committee currently assigned to the case.
  if (await isAssignedCommitteeMember(complaint, actor)) {
    if (message.delivery !== DELIVERY.DELIVERED) {
      throw AppError.badRequest("This message is still waiting for the Registrar to forward it.");
    }
    const recipient = await recipientFor(complaint);
    if (recipient.available && !recipient.directContactAllowed) {
      throw AppError.forbidden(
        "The complainant asked that all communication go through the Registrar. Send a new message instead — the Registrar will pass it on."
      );
    }
    message.replies.push({ from: "committee", name: actor.name, body, date: new Date() });
    message.unreadByComplainant = true;
    message.unreadByCommittee = false;
    await message.save();
    await audit.record(actor, "case_message.replied", "Complaint", message.caseId, { messageId: String(message._id), from: "committee" });
    if (message.recipient) notify.notifyComplainant(message.recipient, message.caseId);
    return { as: "committee", message: toStaffView(message) };
  }

  // 3) The Registrar.
  if (actor.role === ROLES.ADMIN) {
    if (message.delivery !== DELIVERY.DELIVERED) throw AppError.badRequest("Forward this message to the complainant before replying.");
    message.replies.push({ from: "admin", name: actor.name, body, date: new Date() });
    message.unreadByComplainant = true;
    await message.save();
    await audit.record(actor, "case_message.replied", "Complaint", message.caseId, { messageId: String(message._id), from: "admin" });
    if (message.recipient) notify.notifyComplainant(message.recipient, message.caseId);
    return { as: "admin", message: toStaffView(message) };
  }

  throw AppError.notFound("Message not found.");
}

module.exports = {
  KIND_LABELS,
  getCaseMessages,
  markCaseRepliesRead,
  sendMessage,
  forwardHeldMessage,
  listMyMessages,
  myUnreadCount,
  markRead,
  reply,
};
