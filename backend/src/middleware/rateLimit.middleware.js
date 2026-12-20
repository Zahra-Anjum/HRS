const rateLimit = require("express-rate-limit");
const env = require("../config/env");

const apiLimiter = rateLimit({
  windowMs: env.rateLimit.windowMin * 60 * 1000,
  max: env.rateLimit.max,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please slow down and try again shortly." },
});

// Tighter limit on auth endpoints to blunt credential-stuffing / OTP brute force.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many attempts. Please try again in a few minutes." },
});

// Chatbot: each message can call a paid AI API, so cap it per IP.
const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: env.ai.perMinuteLimit,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "You're sending messages quickly — please wait a moment and try again." },
});

module.exports = { apiLimiter, authLimiter, chatLimiter };
