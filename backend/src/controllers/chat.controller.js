const { body } = require("express-validator");
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const chatService = require("../services/chat.service");

const sendMessageRules = [
  body("message")
    .trim()
    .notEmpty()
    .withMessage("Message is required.")
    .isLength({ max: 2000 })
    .withMessage("Please keep messages under 2000 characters."),
  // Optional recent conversation so the assistant can follow up on earlier turns.
  body("history").optional().isArray({ max: 20 }).withMessage("History must be a list of up to 20 messages."),
];

const sendMessage = asyncHandler(async (req, res) => {
  const data = await chatService.smartReply({
    message: req.body.message,
    history: req.body.history,
    user: req.user,
  });
  sendSuccess(res, { data });
});

module.exports = { sendMessageRules, sendMessage };
