const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const { body, param } = require("express-validator");
const validate = require("../middleware/validate.middleware");
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const respondent = require("../services/respondent.service");

// Respondent service boundary — /api/respond/*
// PUBLIC: the respondent opens the private link the committee sent, reads
// the statement of charges and sends a written defence (HEC §8.4). The
// unguessable, single-use, expiring token is the only credential, so these
// routes get their own tight per-IP limits.
const openLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false, message: { success: false, message: "Too many requests. Please wait a few minutes and try again." } });
const submitLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false, message: { success: false, message: "Too many submissions from this connection. Please try again later." } });

function noStore(_req, res, next) {
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  next();
}

const tokenRules = [param("token").isString().isLength({ min: 20, max: 100 }).withMessage("This link isn't valid.")];
const defenceRules = [
  ...tokenRules,
  body("name").trim().isLength({ min: 2, max: 120 }).withMessage("Enter your full name."),
  body("defence").trim().isLength({ min: 30, max: 10000 }).withMessage("Write your defence in 30 to 10,000 characters."),
  body("confirm").custom((v) => v === true || v === "true").withMessage("Please confirm that your statement is true."),
];

router.get("/:token", openLimiter, noStore, tokenRules, validate, asyncHandler(async (req, res) => sendSuccess(res, { data: await respondent.open(req.params.token) })));
router.post(
  "/:token",
  submitLimiter,
  noStore,
  defenceRules,
  validate,
  asyncHandler(async (req, res) => sendSuccess(res, { statusCode: 201, message: "Your written defence has been sent to the inquiry committee.", data: await respondent.submitDefence(req.params.token, req.body) }))
);

module.exports = router;
