const router = require("express").Router();
const ctrl = require("../controllers/chat.controller");
const validate = require("../middleware/validate.middleware");
const { optionalAuth } = require("../middleware/auth.middleware");
const { chatLimiter } = require("../middleware/rateLimit.middleware");

// Conversational assistant service boundary — /api/assistant/*
// Public: the chat widget appears on the pre-login marketing pages too.
router.post("/messages", chatLimiter, optionalAuth, ctrl.sendMessageRules, validate, ctrl.sendMessage);

module.exports = router;
