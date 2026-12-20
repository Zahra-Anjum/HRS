const { body, param } = require("express-validator");

const caseIdParam = param("caseId").matches(/^HRS-\d{4}-\d+$/).withMessage("Invalid case reference.");
const mongoIdParam = (name) => param(name).isMongoId().withMessage("Invalid id.");

// ---------------------------------------------------------------------
// Witness links (committee)
// ---------------------------------------------------------------------

const createWitnessLinkRules = [
  caseIdParam,
  body("witnessLabel").optional({ values: "falsy" }).trim().isLength({ max: 120 }).withMessage("Keep the label under 120 characters."),
  body("note").optional({ values: "falsy" }).trim().isLength({ max: 600 }).withMessage("Keep the note to the witness under 600 characters."),
  body("expiresInDays").optional().isIn([3, 7, 14, 30, "3", "7", "14", "30"]).withMessage("Choose 3, 7, 14 or 30 days."),
];

const caseOnlyRules = [caseIdParam];
const revokeWitnessLinkRules = [caseIdParam, mongoIdParam("linkId")];

// ---------------------------------------------------------------------
// Witness statement (public)
// ---------------------------------------------------------------------

const witnessTokenRules = [param("token").isString().isLength({ min: 20, max: 100 }).withMessage("This witness link isn't valid.")];

const witnessStatementRules = [
  ...witnessTokenRules,
  body("name").trim().isLength({ min: 2, max: 120 }).withMessage("Enter your full name."),
  body("contact").optional({ values: "falsy" }).trim().isLength({ max: 120 }).withMessage("Keep contact details under 120 characters."),
  body("relation").optional({ values: "falsy" }).trim().isLength({ max: 60 }),
  body("statement")
    .trim()
    .isLength({ min: 30, max: 6000 })
    .withMessage("Write your statement in at least 30 characters (up to 6,000)."),
  body("confirm").custom((v) => v === true || v === "true").withMessage("Confirm that your statement is true before sending."),
];

// ---------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------

const sendMessageRules = [
  caseIdParam,
  body("kind").optional().isIn(["info_request", "hearing_notice", "update", "general"]).withMessage("Invalid message type."),
  body("subject").trim().isLength({ min: 3, max: 150 }).withMessage("Add a subject (3–150 characters)."),
  body("body").trim().isLength({ min: 10, max: 4000 }).withMessage("Write a message of at least 10 characters (up to 4,000)."),
  body("hearingDate").optional({ values: "falsy" }).isISO8601().withMessage("Enter a valid hearing date and time."),
  body("hearingLocation").optional({ values: "falsy" }).trim().isLength({ max: 200 }),
  body("respondBy").optional({ values: "falsy" }).isISO8601().withMessage("Enter a valid reply-by date."),
];

const forwardMessageRules = [caseIdParam, mongoIdParam("messageId")];
const messageIdRules = [mongoIdParam("messageId")];

const replyRules = [
  mongoIdParam("messageId"),
  body("body").trim().isLength({ min: 2, max: 4000 }).withMessage("Write a reply (up to 4,000 characters)."),
];

const myMessagesQueryRules = [];

module.exports = {
  createWitnessLinkRules,
  caseOnlyRules,
  revokeWitnessLinkRules,
  witnessTokenRules,
  witnessStatementRules,
  sendMessageRules,
  forwardMessageRules,
  messageIdRules,
  replyRules,
  myMessagesQueryRules,
};
