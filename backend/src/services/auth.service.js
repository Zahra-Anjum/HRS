const bcrypt = require("bcryptjs");
const User = require("../models/User");
const PendingRegistration = require("../models/PendingRegistration");
const AppError = require("../utils/AppError");
const { signAccessToken, signRefreshToken, verifyRefreshToken, sessionCurrent } = require("../utils/tokens");
const { generateOtp, hashOtp, otpMatches, otpExpiry, MAX_OTP_ATTEMPTS } = require("../utils/otp");
const { sendMail } = require("../utils/mailer");
const audit = require("./audit.service");
const env = require("../config/env");
const { USER_STATUS, ROLES } = require("../config/constants");

/**
 * Step 1 of registration: validate the details, hash the password, and
 * park everything in PendingRegistration behind a one-time emailed code —
 * no User document exists yet. Mirrors loginStart()'s "send a code first"
 * shape so the frontend can reuse the same OTP-entry pattern.
 * @param {{name, email, password, role, department, regNumber, phone}} payload
 */
async function registerStart(payload) {
  const { name, email, password, role, department, regNumber, phone } = payload;
  const normalizedEmail = email.toLowerCase();

  if (role === ROLES.ADMIN) {
    const adminAlreadyExists = await User.exists({ role: ROLES.ADMIN });
    if (adminAlreadyExists) {
      throw AppError.forbidden(
        "A Registrar account already exists for HRS-UOK. Ask the Registrar to invite you under Users."
      );
    }
  }

  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) throw AppError.conflict("An account with this email already exists.");

  const passwordHash = await User.hashPassword(password);
  const otp = generateOtp();

  // Upsert: registering again with the same (still-unverified) email just
  // refreshes the pending details and issues a new code, rather than
  // erroring — handy if the first code expired or the person mistyped a
  // field the first time round.
  await PendingRegistration.findOneAndUpdate(
    { email: normalizedEmail },
    {
      email: normalizedEmail,
      name,
      passwordHash,
      role,
      department: department || "—",
      regNumber: regNumber || "—",
      phone,
      otpHash: hashOtp(otp),
      otpExpires: otpExpiry(),
      otpAttempts: 0,
      createdAt: new Date(),
    },
    { upsert: true, setDefaultsOnInsert: true }
  );

  await sendMail({
    to: normalizedEmail,
    subject: "Verify your HRS-UOK account",
    text: `Your verification code is ${otp}. It expires in ${env.otp.expiresMin} minutes. Enter it on the registration page to finish creating your HRS-UOK account. If you didn't request this, you can ignore this email.`,
  });

  return { requiresOtp: true, identifier: normalizedEmail, otpExpiresInMin: env.otp.expiresMin };
}

/**
 * Step 2 of registration: verify the code, promote the parked details into
 * a real User, and sign the person straight in — same as login's second
 * step, just creating the account instead of finding an existing one.
 * @param {{identifier: string, otp: string}} args
 */
async function registerVerifyOtp({ identifier, otp }) {
  const normalizedEmail = (identifier || "").toLowerCase();
  const pending = await PendingRegistration.findOne({ email: normalizedEmail });

  if (!pending) throw AppError.unauthorized("Start the registration process again.");
  if (pending.otpExpires.getTime() < Date.now()) {
    throw AppError.unauthorized("This code has expired. Please register again to get a new one.");
  }
  if ((pending.otpAttempts || 0) >= MAX_OTP_ATTEMPTS) {
    await PendingRegistration.deleteOne({ _id: pending._id });
    throw AppError.unauthorized("Too many incorrect codes. Please register again to get a new code.");
  }
  if (!otpMatches(otp, pending.otpHash)) {
    await PendingRegistration.updateOne({ _id: pending._id }, { $inc: { otpAttempts: 1 } });
    throw AppError.unauthorized(wrongCodeMessage((pending.otpAttempts || 0) + 1));
  }

  // Re-check for a race: two tabs verifying the same Registrar signup at once,
  // or someone else claiming the email in the meantime.
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    await PendingRegistration.deleteOne({ _id: pending._id });
    throw AppError.conflict("An account with this email already exists.");
  }
  if (pending.role === ROLES.ADMIN) {
    const adminAlreadyExists = await User.exists({ role: ROLES.ADMIN });
    if (adminAlreadyExists) {
      await PendingRegistration.deleteOne({ _id: pending._id });
      throw AppError.forbidden("A Registrar account already exists for HRS-UOK.");
    }
  }

  const user = await User.create({
    name: pending.name,
    email: pending.email,
    passwordHash: pending.passwordHash,
    role: pending.role,
    department: pending.department,
    regNumber: pending.regNumber,
    phone: pending.phone,
  });
  await PendingRegistration.deleteOne({ _id: pending._id });

  await audit.record({ id: user.id, name: user.name, role: user.role }, "user.registered", "User", user.id);

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);

  await audit.record({ id: user.id, name: user.name, role: user.role }, "user.login", "User", user.id);

  return {
    accessToken,
    refreshToken,
    user: { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department, status: user.status },
  };
}

/**
 * Step 1 of login: verify email/regNumber + password, then issue a
 * one-time code instead of a session token (second factor required).
 * @param {{identifier: string, password: string}} credentials
 */
// ---------------------------------------------------------------------
// Brute-force protection
// ---------------------------------------------------------------------

let dummyHashPromise = null;
/** A real bcrypt hash to compare against when the account doesn't exist. */
function dummyHash() {
  if (!dummyHashPromise) dummyHashPromise = bcrypt.hash(require("crypto").randomBytes(16).toString("hex"), 12);
  return dummyHashPromise;
}

function lockMessage(until) {
  const mins = Math.max(1, Math.ceil((new Date(until).getTime() - Date.now()) / 60000));
  return `Too many wrong passwords. This account is locked for ${mins} more minute${mins === 1 ? "" : "s"}. You can also reset your password.`;
}

function assertNotLocked(user) {
  if (user.lockUntil && new Date(user.lockUntil).getTime() > Date.now()) {
    throw new AppError(lockMessage(user.lockUntil), 429, "ACCOUNT_LOCKED");
  }
}

/** Counts a wrong password; locks the account after too many in a row and tells the owner. */
async function recordFailedLogin(user) {
  const max = env.login.maxAttempts;
  const updated = await User.findOneAndUpdate({ _id: user._id }, { $inc: { failedLogins: 1 } }, { returnDocument: "after" }).select("+failedLogins");
  const count = updated?.failedLogins || 0;
  await audit.record({ id: user.id, name: user.name, role: user.role }, "user.login_failed", "User", user.id, { attempt: count });
  if (count >= max) {
    const until = new Date(Date.now() + env.login.lockMinutes * 60000);
    await User.updateOne({ _id: user._id }, { $set: { lockUntil: until, failedLogins: 0 } });
    await audit.record({ id: user.id, name: user.name, role: user.role }, "user.locked", "User", user.id, { minutes: env.login.lockMinutes });
    sendMail({
      to: user.email,
      subject: "HRS-UOK: your account was locked after several wrong passwords",
      text:
        `Someone entered a wrong password ${max} times in a row for your HRS-UOK account, so sign-in is locked for ${env.login.lockMinutes} minutes.\n\n` +
        "If this was you, wait and try again, or reset your password. If it wasn't you, reset your password and tell the Registrar's office.",
    }).catch(() => null);
  }
}

function wrongCodeMessage(attempt) {
  const left = MAX_OTP_ATTEMPTS - attempt;
  return left > 0
    ? `Incorrect verification code. ${left} attempt${left === 1 ? "" : "s"} left.`
    : "Incorrect verification code. That code is now cancelled — request a new one.";
}

/** Checks a typed one-time code: expiry, attempt limit, constant-time match. */
async function checkCode(user, otp, { asBadRequest = false } = {}) {
  const fail = (msg) => (asBadRequest ? AppError.badRequest(msg) : AppError.unauthorized(msg));
  if (user.otpExpires.getTime() < Date.now()) throw fail("This code has expired. Please request a new one.");
  if ((user.otpAttempts || 0) >= MAX_OTP_ATTEMPTS) {
    await User.updateOne({ _id: user._id }, { $unset: { otpHash: 1, otpExpires: 1, otpPurpose: 1 } });
    throw fail("Too many incorrect codes. Please request a new one.");
  }
  if (!otpMatches(otp, user.otpHash)) {
    const attempt = (user.otpAttempts || 0) + 1;
    const update = attempt >= MAX_OTP_ATTEMPTS ? { $set: { otpAttempts: attempt }, $unset: { otpHash: 1, otpExpires: 1, otpPurpose: 1 } } : { $inc: { otpAttempts: 1 } };
    await User.updateOne({ _id: user._id }, update);
    throw fail(wrongCodeMessage(attempt));
  }
}

// Accounts that can open case files (LOGIN_OTP=staff asks these for a code).
const STAFF_ROLES = new Set([ROLES.ADMIN, ROLES.COMMITTEE_MEMBER, ROLES.VC, ROLES.REGISTRAR]);
function loginNeedsCode(role) {
  if (env.otp.loginMode === "all") return true;
  if (env.otp.loginMode === "staff") return STAFF_ROLES.has(role);
  return false;
}

async function loginStart({ identifier, password }) {
  if (!identifier || !password) throw AppError.badRequest("Enter your email/registration number and password.");
  identifier = String(identifier).trim();

  const user = await User.findOne({
    $or: [{ email: identifier.toLowerCase() }, { regNumber: identifier }],
  }).select("+passwordHash +failedLogins +lockUntil");

  // Same generic error whether the account is missing or the password is
  // wrong, so login can't be used to enumerate registered accounts. A
  // missing account still costs one bcrypt comparison, so the response
  // time doesn't give it away either.
  const invalid = () => AppError.unauthorized("Invalid credentials.");
  if (!user) {
    await bcrypt.compare(String(password), await dummyHash());
    throw invalid();
  }
  assertNotLocked(user);

  const ok = await user.comparePassword(String(password));
  if (!ok) {
    await recordFailedLogin(user);
    throw invalid();
  }
  // Only someone who knows the password learns the account is suspended.
  if (user.status === USER_STATUS.SUSPENDED) throw AppError.forbidden("This account has been suspended. Contact the Registrar's office.");
  if (user.failedLogins || user.lockUntil) await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0 }, $unset: { lockUntil: 1 } });

  // No one-time code at login (LOGIN_OTP is off, or "staff" and this isn't a
  // staff account): the password signs you in. The code is still required
  // when creating an account.
  if (!loginNeedsCode(user.role)) {
    await audit.record({ id: user.id, name: user.name, role: user.role }, "user.login", "User", user.id);
    return {
      requiresOtp: false,
      accessToken: signAccessToken(user),
      refreshToken: signRefreshToken(user),
      user: { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department },
    };
  }

  const otp = generateOtp();
  user.otpHash = hashOtp(otp);
  user.otpExpires = otpExpiry();
  user.otpPurpose = "login";
  user.otpAttempts = 0;
  await user.save();

  // Sends real mail if SMTP is configured (see backend/.env); otherwise
  // prints "[DEV OTP]" to the console so the flow is demonstrable without
  // a mail server.
  await sendMail({
    to: user.email,
    subject: "Your HRS-UOK sign-in code",
    text: `Your one-time verification code is ${otp}. It expires in ${env.otp.expiresMin} minutes. If you didn't request this, you can ignore this email.`,
  });

  return { requiresOtp: true, identifier: user.email, otpExpiresInMin: Math.round((user.otpExpires - Date.now()) / 60000) };
}

/** Step 2 of login: verify OTP and issue real session tokens. */
async function loginVerifyOtp({ identifier, otp }) {
  const user = await User.findOne({
    $or: [{ email: identifier.toLowerCase() }, { regNumber: identifier }],
  }).select("+otpHash +otpExpires +otpPurpose +otpAttempts +lockUntil");

  if (!user || !user.otpHash || !user.otpExpires || user.otpPurpose !== "login") throw AppError.unauthorized("Start the login process again.");
  if (user.status === USER_STATUS.SUSPENDED) throw AppError.forbidden("This account has been suspended. Contact the Registrar's office.");
  await checkCode(user, otp);

  user.otpHash = undefined;
  user.otpExpires = undefined;
  user.otpPurpose = undefined;
  user.otpAttempts = 0;
  await user.save();

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);

  await audit.record({ id: user.id, name: user.name, role: user.role }, "user.login", "User", user.id);

  return {
    accessToken,
    refreshToken,
    user: { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department },
  };
}

async function refreshSession(refreshToken) {
  if (!refreshToken) throw AppError.unauthorized("Missing refresh token.");
  let payload;
  try {
    payload = verifyRefreshToken(refreshToken);
  } catch {
    throw AppError.unauthorized("Invalid or expired refresh token.");
  }
  const user = await User.findById(payload.sub);
  if (!user || user.status === USER_STATUS.SUSPENDED) throw AppError.unauthorized("Session no longer valid.");
  if (payload.type !== "refresh" || !sessionCurrent(payload, user)) throw AppError.unauthorized("Session no longer valid.");

  return {
    accessToken: signAccessToken(user),
    refreshToken: signRefreshToken(user),
    user: { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department },
  };
}

/** "Sign out of all devices": every token issued so far stops working. */
async function signOutEverywhere(actor) {
  const user = await User.findByIdAndUpdate(actor.id, { $inc: { sessionVersion: 1 } }, { returnDocument: "after" });
  if (!user) throw AppError.notFound("User not found.");
  await audit.record(actor, "user.signed_out_everywhere", "User", user.id);
  // A fresh session for the device that asked, so it stays signed in.
  return {
    accessToken: signAccessToken(user),
    refreshToken: signRefreshToken(user),
    user: { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department },
  };
}

async function requestPasswordReset(email) {
  const user = await User.findOne({ email: (email || "").toLowerCase() });
  // Always resolve the same way regardless of whether the account exists,
  // to avoid leaking which emails are registered.
  if (user && user.status !== USER_STATUS.SUSPENDED) {
    const otp = generateOtp();
    user.otpHash = hashOtp(otp);
    user.otpExpires = otpExpiry();
    user.otpPurpose = "reset";
    user.otpAttempts = 0;
    await user.save();
    await sendMail({
      to: user.email,
      subject: "Reset your HRS-UOK password",
      text: `Your password reset code is ${otp}. It expires in ${env.otp.expiresMin} minutes. If you didn't request this, you can ignore this email.`,
    });
  }
  return { sent: true, email };
}

async function resetPassword({ email, otp, newPassword }) {
  const user = await User.findOne({ email: String(email || "").toLowerCase() }).select("+otpHash +otpExpires +otpPurpose +otpAttempts +passwordHash");
  if (!user || !user.otpHash || !user.otpExpires || user.otpPurpose !== "reset") throw AppError.badRequest("Request a password reset code first.");
  await checkCode(user, otp, { asBadRequest: true });

  user.passwordHash = await User.hashPassword(newPassword);
  user.otpHash = undefined;
  user.otpExpires = undefined;
  user.otpPurpose = undefined;
  user.otpAttempts = 0;
  // A successful reset also lifts a lockout.
  user.failedLogins = 0;
  user.lockUntil = undefined;
  // A reset password signs out every device that was signed in before.
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  await user.save();

  await audit.record({ id: user.id, name: user.name, role: user.role }, "user.password_reset", "User", user.id);
  return { changed: true };
}

async function changePassword(userId, { current, next }) {
  if (!current || !next) throw AppError.badRequest("Both current and new password are required.");
  const user = await User.findById(userId).select("+passwordHash");
  if (!user) throw AppError.notFound("User not found.");

  const ok = await user.comparePassword(current);
  if (!ok) throw AppError.badRequest("Current password is incorrect.");
  if (current === next) throw AppError.badRequest("Choose a new password that is different from the current one.");

  user.passwordHash = await User.hashPassword(next);
  // Every other device is signed out; this one gets a fresh session.
  user.sessionVersion = (user.sessionVersion || 0) + 1;
  await user.save();
  await audit.record({ id: user.id, name: user.name, role: user.role }, "user.password_changed", "User", user.id);
  return {
    changed: true,
    accessToken: signAccessToken(user),
    refreshToken: signRefreshToken(user),
    user: { id: user.id, name: user.name, email: user.email, role: user.role, department: user.department },
  };
}

/** Lets the Register page know whether the one-time Registrar signup slot is still open. */
async function adminExists() {
  const exists = await User.exists({ role: ROLES.ADMIN });
  return { exists: Boolean(exists) };
}

module.exports = {
  registerStart,
  registerVerifyOtp,
  loginStart,
  loginVerifyOtp,
  refreshSession,
  signOutEverywhere,
  loginNeedsCode,
  requestPasswordReset,
  resetPassword,
  changePassword,
  adminExists,
};
