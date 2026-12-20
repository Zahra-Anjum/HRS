const crypto = require("crypto");
const env = require("../config/env");

// Wrong guesses allowed per code before it is cancelled (a new code must be requested).
const MAX_OTP_ATTEMPTS = 5;

function generateOtp() {
  return String(crypto.randomInt(100000, 1000000)); // 6-digit code, 100000–999999
}

// Keyed hash: a 6-digit code has only a million values, so a plain SHA-256
// in a leaked database could be reversed instantly. With a server-side key
// it can't be.
function hashOtp(otp) {
  return crypto.createHmac("sha256", `${env.jwt.accessSecret}:otp`).update(String(otp || "").trim()).digest("hex");
}

/** Constant-time comparison of a typed code against the stored hash. */
function otpMatches(otp, storedHash) {
  if (!storedHash) return false;
  const a = Buffer.from(hashOtp(otp), "hex");
  const b = Buffer.from(String(storedHash), "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function otpExpiry() {
  return new Date(Date.now() + env.otp.expiresMin * 60 * 1000);
}

module.exports = { generateOtp, hashOtp, otpMatches, otpExpiry, MAX_OTP_ATTEMPTS };
