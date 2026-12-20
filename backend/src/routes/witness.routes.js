const router = require("express").Router();
const rateLimit = require("express-rate-limit");
const ctrl = require("../controllers/investigation.controller");
const validate = require("../middleware/validate.middleware");
const v = require("../validators/investigation.validator");

// Witness service boundary — /api/witness/*
// PUBLIC: a witness opens the link a committee member sent them and writes
// a statement without an HRS account. The unguessable, single-use,
// expiring token in the URL is the only credential, so these routes get
// their own tighter per-IP limits on top of the global API limit.
const openLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many requests. Please wait a few minutes and try again." },
});

const submitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many statements sent from this connection. Please try again later." },
});

function noStore(_req, res, next) {
  res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  next();
}

router.get("/:token", openLimiter, noStore, v.witnessTokenRules, validate, ctrl.openWitnessInvite);
router.post("/:token", submitLimiter, noStore, v.witnessStatementRules, validate, ctrl.submitWitnessStatement);

module.exports = router;
