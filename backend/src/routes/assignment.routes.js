const router = require("express").Router();
const { body, param } = require("express-validator");
const ctrl = require("../controllers/assignment.controller");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { ROLES } = require("../config/constants");

// Case assignment service boundary — /api/assignments/*
// Admin assigns cases to individual, registered committee-member accounts;
// those members list what's been assigned to them.
router.use(requireAuth);

const caseId = param("caseId").matches(/^HRS-\d{4}-\d+$/).withMessage("Invalid case reference.");
const assignRules = [
  caseId,
  body("memberIds").isArray({ min: 1, max: 10 }).withMessage("Choose between 1 and 10 committee members."),
  body("memberIds.*").isMongoId().withMessage("Invalid member."),
  body("note").optional({ values: "falsy" }).trim().isLength({ max: 300 }).withMessage("Keep the note under 300 characters."),
];

// Admin
router.get("/committee-members", requireRole(ROLES.ADMIN), ctrl.listCommitteeMembers);
router.get("/cases/:caseId", requireRole(ROLES.ADMIN), [caseId], validate, ctrl.getCaseAssignments);
router.post("/cases/:caseId", requireRole(ROLES.ADMIN), assignRules, validate, ctrl.assignMembers);
router.delete("/cases/:caseId/:memberId", requireRole(ROLES.ADMIN), [caseId, param("memberId").isMongoId()], validate, ctrl.unassignMember);

// Committee member
router.get("/me", requireRole(ROLES.COMMITTEE_MEMBER), ctrl.myAssignedCases);
router.get("/me/count", requireRole(ROLES.COMMITTEE_MEMBER), ctrl.myAssignedCount);

module.exports = router;
