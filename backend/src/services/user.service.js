const crypto = require("crypto");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const audit = require("./audit.service");
const { ROLES, USER_STATUS } = require("../config/constants");

/** @param {{role?: string, search?: string}} filters */
async function getUsers(filters = {}) {
  const query = {};
  if (filters.role && filters.role !== "All") query.role = filters.role;
  if (filters.search) {
    const q = filters.search.trim();
    const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
    query.$or = [{ name: rx }, { email: rx }, { department: rx }];
  }
  const rows = await User.find(query).sort({ createdAt: -1 }).lean();
  return rows.map(withId);
}

function withId(doc) {
  if (!doc) return doc;
  // eslint-disable-next-line no-unused-vars
  const { _id, __v, passwordHash, otpHash, otpExpires, otpPurpose, otpAttempts, failedLogins, lockUntil, sessionVersion, ...rest } = doc;
  return { id: String(_id), ...rest };
}

async function getUserById(id) {
  const user = await User.findById(id).lean();
  if (!user) throw AppError.notFound("User not found.");
  return withId(user);
}

/** Admin invites a new account; a temporary password is generated and logged/emailed. */
async function inviteUser(actor, payload) {
  const { name, email, role, department } = payload;
  if (!Object.values(ROLES).includes(role)) throw AppError.badRequest("Invalid role.");

  const existing = await User.findOne({ email: email.toLowerCase() });
  if (existing) throw AppError.conflict("A user with this email already exists.");

  // No password is ever shown, logged or emailed: the account gets a random
  // one nobody knows, and the invitee sets their own with "Forgot password".
  const tempPassword = crypto.randomBytes(24).toString("base64url");
  const passwordHash = await User.hashPassword(tempPassword);

  const user = await User.create({
    name,
    email: email.toLowerCase(),
    role,
    department,
    passwordHash,
    regNumber: role === ROLES.STUDENT ? "Pending" : "—",
  });

  const env = require("../config/env");
  const link = `${String(env.clientOrigin || "").replace(/\/+$/, "")}/forgot-password`;
  await require("../utils/mailer")
    .sendMail({
      to: user.email,
      subject: "Your HRS-UOK account",
      text:
        `The Registrar's office created an HRS-UOK account for you (${role}).\n\n` +
        `To choose your password, open ${link}, enter this email address, and follow the steps.\n\n` +
        "If you weren't expecting this, you can ignore this email.",
    })
    .catch(() => null);

  await audit.record(actor, "user.invited", "User", user.id, { role, department });
  return user.toJSON();
}

async function setUserStatus(actor, id, status) {
  if (!Object.values(USER_STATUS).includes(status)) throw AppError.badRequest("Invalid status.");
  const user = await User.findById(id);
  if (!user) throw AppError.notFound("User not found.");
  if (user.deletion?.completedAt) throw AppError.badRequest("This account was deleted at the user's request and can't be reactivated.");

  user.status = status;
  await user.save();

  await audit.record(actor, "user.status_changed", "User", user.id, { status });
  return user.toJSON();
}

async function getProfile(id) {
  return getUserById(id);
}

async function updateProfile(id, patch) {
  // The login email isn't self-editable: changing it without verification
  // would let someone with a stolen session take the account over (then
  // reset its password). An HOD can't move themselves to another department
  // either — that would open another department's cases.
  const current = await User.findById(id).select("email role department").lean();
  if (!current) throw AppError.notFound("User not found.");
  if (patch.email !== undefined && String(patch.email).trim().toLowerCase() !== current.email) {
    throw AppError.badRequest("Your sign-in email can't be changed here. Ask the Registrar's office.");
  }
  if (current.role === ROLES.HOD && patch.department !== undefined && patch.department !== current.department) {
    throw AppError.badRequest("An HOD's department is set by the Registrar's office.");
  }
  const allowed = ["name", "personalEmail", "phone", "language", "department", "designation", "gender"];
  for (const key of ["name", "personalEmail", "phone", "designation", "department"]) {
    if (patch[key] !== undefined && patch[key] !== null && (typeof patch[key] !== "string" || patch[key].length > 200)) {
      throw AppError.badRequest(`Check the ${key === "personalEmail" ? "personal email" : key} field.`);
    }
  }
  if (patch.gender !== undefined && patch.gender !== null && !["Female", "Male", "Other", "Prefer not to say", ""].includes(patch.gender)) {
    throw AppError.badRequest("Choose a valid option for gender.");
  }
  const clearGender = patch.gender === "" || patch.gender === null;
  const update = {};
  for (const key of allowed) if (patch[key] !== undefined && !(key === "gender" && clearGender)) update[key] = patch[key];
  if (clearGender) update.$unset = { gender: 1 };

  const user = await User.findByIdAndUpdate(id, update, { returnDocument: "after", runValidators: true });
  if (!user) throw AppError.notFound("User not found.");
  return user.toJSON();
}

async function updateNotificationPrefs(id, patch) {
  const user = await User.findByIdAndUpdate(
    id,
    { $set: Object.fromEntries(Object.entries(patch).map(([k, v]) => [`notificationPrefs.${k}`, v])) },
    { returnDocument: "after" }
  );
  if (!user) throw AppError.notFound("User not found.");
  return user.notificationPrefs;
}

async function updatePrivacyPrefs(id, patch) {
  const user = await User.findByIdAndUpdate(
    id,
    { $set: Object.fromEntries(Object.entries(patch).map(([k, v]) => [`privacyPrefs.${k}`, v])) },
    { returnDocument: "after" }
  );
  if (!user) throw AppError.notFound("User not found.");
  return user.privacyPrefs;
}

// -----------------------------------------------------------------------
// Account deletion. The user asks; the Registrar anonymises the account.
// Case records (complaints, statements, decisions, the audit log) are kept,
// because the university must retain them (HEC Policy §12 record-keeping);
// what goes is the login and the personal profile details.
// -----------------------------------------------------------------------

async function requestDeletion(actor, reason = "") {
  const user = await User.findById(actor.id);
  if (!user) throw AppError.notFound("User not found.");
  if (user.role === ROLES.ADMIN) throw AppError.badRequest("A Registrar account can't be deleted from Settings. Hand over to another Registrar account first; it can delete this one under Users.");
  if (!user.deletion?.requestedAt) {
    user.set("deletion.requestedAt", new Date());
    user.set("deletion.reason", String(reason || "").trim().slice(0, 500) || undefined);
    await user.save();
    await audit.record(actor, "user.deletion_requested", "User", user.id);
  }
  return deletionView(user);
}

async function cancelDeletion(actor) {
  const user = await User.findById(actor.id);
  if (!user) throw AppError.notFound("User not found.");
  if (user.deletion?.requestedAt && !user.deletion?.completedAt) {
    user.set("deletion", undefined);
    await user.save();
    await audit.record(actor, "user.deletion_cancelled", "User", user.id);
  }
  return deletionView(user);
}

function deletionView(user) {
  return {
    requested: Boolean(user.deletion?.requestedAt),
    requestedAt: user.deletion?.requestedAt || null,
    completed: Boolean(user.deletion?.completedAt),
  };
}

/** Admin: anonymise an account (after the user asked, or on the Registrar's own decision). */
async function anonymise(actor, id) {
  const user = await User.findById(id);
  if (!user) throw AppError.notFound("User not found.");
  if (String(user._id) === String(actor.id)) throw AppError.badRequest("You can't delete your own account.");
  if (user.deletion?.completedAt) throw AppError.badRequest("This account has already been deleted.");
  if (user.role === ROLES.ADMIN) {
    const admins = await User.countDocuments({ role: ROLES.ADMIN, status: USER_STATUS.ACTIVE, _id: { $ne: user._id } });
    if (!admins) throw AppError.badRequest("This is the only active Registrar account.");
  }
  // A committee seat needs a real person behind it: remove them first.
  const Committee = require("../models/Committee");
  const seats = await Committee.find({ "members.user": user._id }).select("name").lean();
  if (seats.length) {
    throw AppError.badRequest(`Remove ${user.name} from ${seats.map((c) => c.name).join(", ")} under Committees first.`);
  }

  const before = { role: user.role, onRequest: Boolean(user.deletion?.requestedAt) };
  const tag = String(user._id).slice(-6).toUpperCase();
  user.name = `Deleted user ${tag}`;
  user.email = `deleted-${String(user._id)}@deleted.invalid`;
  user.personalEmail = undefined;
  user.phone = undefined;
  user.designation = undefined;
  user.gender = undefined;
  if (user.regNumber && user.regNumber !== "—") user.regNumber = "—";
  user.passwordHash = await User.hashPassword(crypto.randomBytes(24).toString("base64url"));
  user.status = USER_STATUS.SUSPENDED;
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  user.set("deletion.requestedAt", user.deletion?.requestedAt || new Date());
  user.set("deletion.completedAt", new Date());
  user.set("deletion.completedByName", actor.name);
  await user.save();

  // The audit entry records that it happened, not who it was.
  await audit.record(actor, "user.anonymised", "User", user.id, { role: before.role, onRequest: before.onRequest });
  return withId(user.toObject());
}

module.exports = {
  requestDeletion,
  cancelDeletion,
  deletionView,
  anonymise,
  getUsers,
  getUserById,
  inviteUser,
  setUserStatus,
  getProfile,
  updateProfile,
  updateNotificationPrefs,
  updatePrivacyPrefs,
};
