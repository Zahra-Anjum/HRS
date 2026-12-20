// -----------------------------------------------------------------------
// Who has actually used the portal.
//
// An account counts as "signed in" once it has created itself (register)
// or logged in at least once — both are written to the audit log by
// auth.service. Demo accounts created by the seed script that nobody has
// used, and names typed into a committee without an account, never have
// such an entry, so committee member lists can show real people only.
//
// MEMBERS_SIGNED_IN_ONLY=false turns the filter off (everyone is listed).
// -----------------------------------------------------------------------

const { Types } = require("mongoose");
const AuditLog = require("../models/AuditLog");
const env = require("../config/env");

const SIGN_IN_ACTIONS = ["user.login", "user.registered"];

/** True when member lists should hide people who have never signed in. */
function filterOn() {
  return env.members?.signedInOnly !== false;
}

/**
 * Last sign-in (or registration) time for each of the given user ids.
 * @param {Array<string|import("mongoose").Types.ObjectId>} userIds
 * @returns {Promise<Map<string, Date>>} only ids that have signed in appear
 */
async function lastSignIns(userIds) {
  const ids = [...new Set((userIds || []).filter(Boolean).map(String))].filter((id) => Types.ObjectId.isValid(id));
  if (!ids.length) return new Map();
  const rows = await AuditLog.aggregate([
    { $match: { action: { $in: SIGN_IN_ACTIONS }, actor: { $in: ids.map((id) => new Types.ObjectId(id)) } } },
    { $group: { _id: "$actor", last: { $max: "$createdAt" } } },
  ]);
  return new Map(rows.map((r) => [String(r._id), r.last]));
}

/** Plain-words note for hidden people, e.g. "2 members aren't shown — they haven't signed in to the portal yet". */
function hiddenNote(count, noun = "member", why = "demo accounts and names typed in without an account are hidden") {
  if (!count) return null;
  return `${count} ${noun}${count === 1 ? " isn't" : "s aren't"} shown — they haven't registered or signed in to the portal yet (${why}).`;
}

module.exports = { SIGN_IN_ACTIONS, filterOn, lastSignIns, hiddenNote };
