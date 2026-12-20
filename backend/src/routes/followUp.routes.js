const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const { body, param } = require("express-validator");
const validate = require("../middleware/validate.middleware");
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const followUp = require("../services/followUp.service");

// Follow-up service boundary — /api/follow-up/*
// PUBLIC: someone who filed anonymously checks progress and answers the
// committee using their case ID + follow-up code. The code travels in the
// POST body (never the URL), and guesses are rate-limited per IP.
const lookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many attempts. Please wait 15 minutes and try again." },
});
const replyLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many replies from this connection. Please try again later." },
});

function noStore(_req, res, next) {
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  next();
}

const credentialRules = [
  body("caseId").isString().trim().isLength({ min: 6, max: 30 }).withMessage("Enter the case ID, e.g. HRS-2026-0131."),
  body("code").isString().trim().isLength({ min: 12, max: 20 }).withMessage("Enter the 12-character follow-up code."),
];

router.post(
  "/",
  lookupLimiter,
  noStore,
  credentialRules,
  validate,
  asyncHandler(async (req, res) => sendSuccess(res, { data: await followUp.lookup(req.body) }))
);

router.post(
  "/messages/:messageId/reply",
  replyLimiter,
  noStore,
  [param("messageId").isMongoId(), ...credentialRules, body("body").isString().trim().isLength({ min: 1, max: 5000 }).withMessage("Write a reply (up to 5,000 characters).")],
  validate,
  asyncHandler(async (req, res) =>
    sendSuccess(res, { message: "Reply sent to the committee.", data: await followUp.reply({ ...req.body, messageId: req.params.messageId }) })
  )
);

module.exports = router;
