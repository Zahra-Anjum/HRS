const { body } = require("express-validator");

const createCommitteeRules = [
  body("name").trim().notEmpty().withMessage("Committee name is required."),
  body("scope").trim().notEmpty().withMessage("Scope is required."),
  body("chair").trim().notEmpty().withMessage("Chairperson name is required."),
  body("members").optional().isArray({ max: 15 }),
  body("appointmentRef").optional({ values: "falsy" }).trim().isLength({ max: 120 }),
  body("appointmentDate").optional({ values: "falsy" }).isISO8601().withMessage("Enter a valid appointment date."),
  body("members.*.name").optional().trim().isLength({ max: 120 }),
  body("members.*.user").optional().isMongoId().withMessage("Choose each member from the list."),
  body("members.*.role").optional().trim().isLength({ max: 60 }),
  body("members.*.department").optional().trim().isLength({ max: 120 }),
];

const memberRules = [
  body("user").optional().isMongoId().withMessage("Choose the member from the list."),
  body("name")
    .if(body("user").not().exists())
    .trim()
    .notEmpty()
    .withMessage("Choose the member to add.")
    .isLength({ max: 120 }),
  body("role").optional().trim().isLength({ max: 60 }),
  body("department").optional().trim().isLength({ max: 120 }),
];

const outcomeRules = [
  body("outcome")
    .trim()
    .isIn(["in_progress", "decision_pending", "escalate", "upheld", "no_violation"])
    .withMessage("Invalid outcome."),
  body("note").trim().isLength({ min: 3 }).withMessage("A short note is required."),
];

module.exports = { createCommitteeRules, memberRules, outcomeRules };
