const { body, query } = require("express-validator");
const { ALL_COMPLAINT_STATUSES, PRIORITY } = require("../config/constants");

const createComplaintRules = [
  body("category").trim().notEmpty().withMessage("Category is required."),
  body("department").trim().notEmpty().withMessage("Department is required."),
  body("description").trim().isLength({ min: 20 }).withMessage("Please provide a description of at least 20 characters."),
  body("filedAgainst.role").trim().notEmpty().withMessage("Respondent role is required."),
  body("anonymous").optional().isBoolean(),
  body("evidence").optional().isArray(),
];

const listComplaintsRules = [
  query("status").optional().isIn(ALL_COMPLAINT_STATUSES),
  query("category").optional().isString(),
  query("department").optional().isString(),
  query("committee").optional().isString(),
];

const updateComplaintRules = [
  body("status").optional().isIn(ALL_COMPLAINT_STATUSES),
  body("priority").optional().isIn(Object.values(PRIORITY)),
  body("committee").optional().isString(),
  body("outcome").optional().isString(),
  body("caseOutcomeCode").optional().isIn(["in_progress", "decision_pending", "escalate", "upheld", "no_violation"]),
];

const timelineEntryRules = [body("note").trim().isLength({ min: 3 }).withMessage("Note is required.")];

const appealRules = [body("reason").trim().isLength({ min: 10 }).withMessage("Please explain the grounds for appeal.")];

module.exports = {
  createComplaintRules,
  listComplaintsRules,
  updateComplaintRules,
  timelineEntryRules,
  appealRules,
};
