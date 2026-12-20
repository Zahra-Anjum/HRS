const { Schema, model } = require("mongoose");

// A self-registration isn't a real User yet — it's parked here with its
// password already hashed and a one-time code sent to the given email.
// Only registerVerifyOtp() (auth.service.js) promotes it into an actual
// User document, once the code checks out. The TTL index below quietly
// cleans up anyone who never finishes verifying.
const pendingRegistrationSchema = new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true },
  passwordHash: { type: String, required: true },
  role: { type: String, required: true },
  department: { type: String, default: "—" },
  regNumber: { type: String, default: "—" },
  phone: { type: String },

  otpHash: { type: String, required: true },
  otpExpires: { type: Date, required: true },
  otpAttempts: { type: Number, default: 0 },

  // TTL: Mongo removes this document 30 minutes after `createdAt`,
  // regardless of whether the OTP itself was ever verified.
  createdAt: { type: Date, default: Date.now, expires: 60 * 30 },
});

module.exports = model("PendingRegistration", pendingRegistrationSchema);
