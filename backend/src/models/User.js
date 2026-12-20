const { Schema, model } = require("mongoose");
const bcrypt = require("bcryptjs");
const { ALL_ROLES, USER_STATUS } = require("../config/constants");

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    personalEmail: { type: String, trim: true, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ALL_ROLES, required: true },
    regNumber: { type: String, default: "—" },
    department: { type: String, default: "—" },
    designation: { type: String },
    // Optional. Used only to check that a committee/panel includes at least
    // one woman (HEC Policy §7.2; AJK Act s.3). Never shown on cases.
    gender: { type: String, enum: ["Female", "Male", "Other", "Prefer not to say"] },
    phone: { type: String },
    language: { type: String, default: "English" },
    status: { type: String, enum: Object.values(USER_STATUS), default: USER_STATUS.ACTIVE },
    joined: { type: Date, default: Date.now },

    // Bumped by "Sign out of all devices" and by account deletion: tokens
    // carry the version they were issued under and stop working once it changes.
    sessionVersion: { type: Number, default: 0 },

    // Account deletion: the user asks, the Registrar anonymises the account.
    // Case records stay (the university must retain them); the login and the
    // personal profile details are removed.
    deletion: {
      requestedAt: { type: Date },
      reason: { type: String, maxlength: 500 },
      completedAt: { type: Date },
      completedByName: { type: String },
    },

    // Second factor for login (OTP emailed/texted at sign-in time).
    otpHash: { type: String, select: false },
    otpExpires: { type: Date, select: false },
    otpPurpose: { type: String, enum: ["login", "reset"], select: false }, // a reset code can't sign you in, and vice versa
    otpAttempts: { type: Number, default: 0, select: false },

    // Wrong passwords in a row; the account is locked for a while after too many.
    failedLogins: { type: Number, default: 0, select: false },
    lockUntil: { type: Date, select: false },

    notificationPrefs: {
      statusUpdates: { type: Boolean, default: true },
      deadlineReminders: { type: Boolean, default: true },
      anonymousByDefault: { type: Boolean, default: false },
      smsAlerts: { type: Boolean, default: false },
      newAssignment: { type: Boolean, default: true },
      digestEmail: { type: Boolean, default: false },
    },
    privacyPrefs: {
      hideNameFromRespondent: { type: Boolean, default: true },
      allowCommitteeContact: { type: Boolean, default: true },
      shareWithCounselling: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.passwordHash);
};

userSchema.statics.hashPassword = function hashPassword(plain) {
  return bcrypt.hash(plain, 12);
};

userSchema.set("toJSON", {
  transform(_doc, ret) {
    delete ret.passwordHash;
    delete ret.otpHash;
    delete ret.otpExpires;
    delete ret.otpPurpose;
    delete ret.otpAttempts;
    delete ret.failedLogins;
    delete ret.lockUntil;
    delete ret.sessionVersion;
    delete ret.__v;
    return ret;
  },
});

module.exports = model("User", userSchema);
