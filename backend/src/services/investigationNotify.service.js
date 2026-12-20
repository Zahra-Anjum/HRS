// -----------------------------------------------------------------------
// Email notices for committee messages and witness statements.
//
// Emails deliberately carry NO case content — only the case reference and
// a link to sign in — because a harassment complaint must not sit in
// someone's inbox in plain text (HEC Sec. 7, confidentiality). The full
// message is only ever readable inside the portal.
//
// Uses the existing utils/mailer.js, so with no SMTP configured these are
// printed to the backend console, exactly like the login codes are.
// Sending is fire-and-forget: a mail problem never fails the API request.
// -----------------------------------------------------------------------

const env = require("../config/env");
const User = require("../models/User");
const logger = require("../utils/logger");
const { sendMail } = require("../utils/mailer");
const { ROLES, USER_STATUS } = require("../config/constants");

const appUrl = (path) => `${String(env.clientOrigin || "").replace(/\/+$/, "")}${path}`;

function fireAndForget(promise) {
  Promise.resolve(promise).catch((err) => logger.error(`Notification email failed: ${err.message}`));
}

async function emailOf(userId) {
  if (!userId) return null;
  const u = await User.findById(userId).select("email status").lean();
  if (!u || u.status === USER_STATUS.SUSPENDED) return null;
  return u.email || null;
}

/** Complainant: the committee (or the Registrar) sent a message or replied. */
function notifyComplainant(recipientId, caseId) {
  fireAndForget(
    (async () => {
      const to = await emailOf(recipientId);
      if (!to) return;
      await sendMail({
        to,
        subject: `New message about your case ${caseId}`,
        text:
          `The inquiry committee handling your case ${caseId} has sent you a message.\n\n` +
          "For your privacy, the message itself is not included in this email.\n" +
          `Sign in to HRS UOK to read and reply: ${appUrl("/messages")}\n\n` +
          "If you did not file a report with HRS UOK, please ignore this email.",
      });
    })()
  );
}

/** Committee member: the complainant replied to their message. */
function notifyCommitteeOfReply(senderId, caseId) {
  fireAndForget(
    (async () => {
      const to = await emailOf(senderId);
      if (!to) return;
      await sendMail({
        to,
        subject: `Complainant replied — case ${caseId}`,
        text:
          `The complainant has replied to your message on case ${caseId}.\n\n` +
          `Sign in to HRS UOK to read it: ${appUrl("/committee/dashboard")}`,
      });
    })()
  );
}

/** Admins: a committee message is waiting to be forwarded (complainant opted out of direct contact). */
function notifyAdminsOfHeldMessage(caseId) {
  fireAndForget(
    (async () => {
      const admins = await User.find({ role: ROLES.ADMIN, status: { $ne: USER_STATUS.SUSPENDED } }).select("email").lean();
      for (const a of admins) {
        if (!a.email) continue;
        await sendMail({
          to: a.email,
          subject: `Committee message waiting for you to forward — case ${caseId}`,
          text:
            `The inquiry committee wrote to the complainant on case ${caseId}, but the complainant asked that all ` +
            "communication be routed through the Registrar.\n\n" +
            `Review and forward it from the case page: ${appUrl(`/admin/complaints/${caseId}`)}`,
        });
      }
    })()
  );
}

/** Committee member who created a witness link: a statement arrived. */
function notifyWitnessStatementReceived(creatorId, caseId) {
  fireAndForget(
    (async () => {
      const to = await emailOf(creatorId);
      if (!to) return;
      await sendMail({
        to,
        subject: `Witness statement received — case ${caseId}`,
        text:
          `A witness has sent a statement through a link you created for case ${caseId}.\n\n` +
          `Sign in to HRS UOK to read it: ${appUrl("/committee/dashboard")}`,
      });
    })()
  );
}

module.exports = { notifyComplainant, notifyCommitteeOfReply, notifyAdminsOfHeldMessage, notifyWitnessStatementReceived };
