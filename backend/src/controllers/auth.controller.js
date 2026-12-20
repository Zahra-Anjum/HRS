const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const authService = require("../services/auth.service");
const env = require("../config/env");

// -----------------------------------------------------------------------
// Refresh token as an httpOnly cookie: scripts on the page (and any XSS)
// can't read it. It is sent only to /api/auth, where refresh and logout live.
// -----------------------------------------------------------------------
function durationMs(value) {
  const m = /^(\d+)\s*([smhd])?$/.exec(String(value || "").trim());
  if (!m) return 7 * 24 * 3600 * 1000;
  const n = Number(m[1]);
  return n * { s: 1000, m: 60000, h: 3600000, d: 86400000 }[m[2] || "s"];
}
function cookieOptions() {
  const sameSite = env.refreshCookie.sameSite;
  return {
    httpOnly: true,
    secure: env.isProd || sameSite === "none",
    sameSite,
    path: "/api/auth",
    maxAge: durationMs(env.jwt.refreshExpiresIn),
  };
}
/** Puts the refresh token in the cookie and (unless configured) out of the JSON. */
function withSessionCookie(res, result) {
  if (!result || !result.refreshToken) return result;
  res.cookie(env.refreshCookie.name, result.refreshToken, cookieOptions());
  if (env.refreshCookie.inBody) return result;
  const { refreshToken: _omit, ...rest } = result;
  return rest;
}
function clearSessionCookie(res) {
  const { maxAge: _m, ...opts } = cookieOptions();
  res.clearCookie(env.refreshCookie.name, opts);
}

const registerStart = asyncHandler(async (req, res) => {
  const result = await authService.registerStart(req.body);
  sendSuccess(res, { statusCode: 201, message: "Verification code sent.", data: result });
});

const registerVerifyOtp = asyncHandler(async (req, res) => {
  const result = await authService.registerVerifyOtp(req.body);
  sendSuccess(res, { message: "Registration successful.", data: withSessionCookie(res, result) });
});

const loginStart = asyncHandler(async (req, res) => {
  const result = await authService.loginStart(req.body);
  sendSuccess(res, { message: result.requiresOtp ? "Verification code sent." : "Login successful.", data: withSessionCookie(res, result) });
});

const loginVerifyOtp = asyncHandler(async (req, res) => {
  const result = await authService.loginVerifyOtp(req.body);
  sendSuccess(res, { message: "Login successful.", data: withSessionCookie(res, result) });
});

const refresh = asyncHandler(async (req, res) => {
  // Cookie first; a refresh token in the body still works for API clients.
  const token = req.cookies?.[env.refreshCookie.name] || req.body?.refreshToken;
  try {
    const result = await authService.refreshSession(token);
    sendSuccess(res, { message: "Session refreshed.", data: withSessionCookie(res, result) });
  } catch (err) {
    clearSessionCookie(res);
    throw err;
  }
});

const logout = asyncHandler(async (_req, res) => {
  // Clears the refresh-token cookie; the browser discards its access token.
  // (To end every session, use /auth/sign-out-all.)
  clearSessionCookie(res);
  sendSuccess(res, { message: "Logged out." });
});

const signOutAll = asyncHandler(async (req, res) => {
  const result = await authService.signOutEverywhere(req.user);
  sendSuccess(res, { message: "Signed out of all other devices.", data: withSessionCookie(res, result) });
});

const requestPasswordReset = asyncHandler(async (req, res) => {
  const result = await authService.requestPasswordReset(req.body.email);
  sendSuccess(res, { message: "If an account exists for that email, a reset code has been sent.", data: result });
});

const resetPassword = asyncHandler(async (req, res) => {
  const result = await authService.resetPassword(req.body);
  sendSuccess(res, { message: "Password updated.", data: result });
});

const changePassword = asyncHandler(async (req, res) => {
  const result = await authService.changePassword(req.user.id, req.body);
  sendSuccess(res, { message: "Password changed. Other devices were signed out.", data: withSessionCookie(res, result) });
});

const me = asyncHandler(async (req, res) => {
  sendSuccess(res, { data: req.user });
});

const adminExists = asyncHandler(async (_req, res) => {
  const result = await authService.adminExists();
  sendSuccess(res, { data: result });
});

module.exports = {
  registerStart,
  registerVerifyOtp,
  loginStart,
  loginVerifyOtp,
  refresh,
  logout,
  signOutAll,
  requestPasswordReset,
  resetPassword,
  changePassword,
  me,
  adminExists,
};
