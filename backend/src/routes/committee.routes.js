const router = require("express").Router();
const ctrl = require("../controllers/committee.controller");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { ROLES } = require("../config/constants");
const v = require("../validators/committee.validator");

// Committee service boundary — /api/committees/*
router.use(requireAuth);

// Committee lists (with member names) are for the Registrar and committee members only.
router.get("/", requireRole(ROLES.ADMIN, ROLES.COMMITTEE_MEMBER), ctrl.getCommittees);

// Who is on each committee (members, designations, portal accounts, conflict flags).
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const roster = require("../services/committeeRoster.service");
router.get(
  "/roster",
  requireRole(ROLES.ADMIN, ROLES.VC, ROLES.REGISTRAR),
  asyncHandler(async (req, res) => sendSuccess(res, { data: await roster.allRosters(req.user, req.query.caseId) }))
);
router.get(
  "/mine",
  requireRole(ROLES.COMMITTEE_MEMBER),
  asyncHandler(async (req, res) => sendSuccess(res, { data: await roster.myRosters(req.user) }))
);
router.get("/eligible-chairs", requireRole(ROLES.ADMIN), ctrl.getEligibleChairs);
// Signed-in committee-member accounts the Registrar can put on a committee.
const committeeService = require("../services/committee.service");
router.get(
  "/member-accounts",
  requireRole(ROLES.ADMIN),
  asyncHandler(async (_req, res) => sendSuccess(res, { data: await committeeService.getMemberAccounts() }))
);
// The signed-in committee member's own caseload (Profile page).
router.get(
  "/me/summary",
  requireRole(ROLES.COMMITTEE_MEMBER),
  asyncHandler(async (req, res) => sendSuccess(res, { data: await require("../services/caseAssignment.service").myCaseSummary(req.user) }))
);
router.post("/", requireRole(ROLES.ADMIN), v.createCommitteeRules, validate, ctrl.createCommittee);
router.post("/:id/members", requireRole(ROLES.ADMIN), v.memberRules, validate, ctrl.addMember);
router.delete("/:id/members/:memberName", requireRole(ROLES.ADMIN), ctrl.removeMember);
// Admin records the Vice Chancellor's appointment order (HEC §7.2).
const { body: vBody, param: vParam } = require("express-validator");
router.patch(
  "/:id/appointment",
  requireRole(ROLES.ADMIN),
  [
    vParam("id").isMongoId(),
    vBody("appointmentRef").optional({ values: "falsy" }).trim().isLength({ max: 120 }),
    vBody("appointmentDate").optional({ values: "falsy" }).isISO8601().withMessage("Enter a valid appointment date."),
  ],
  validate,
  asyncHandler(async (req, res) => sendSuccess(res, { message: "Appointment recorded.", data: await committeeService.updateAppointment(req.user, req.params.id, req.body) }))
);

// Admin deletes a committee (refused while it has cases that aren't resolved).
router.delete(
  "/:id",
  requireRole(ROLES.ADMIN),
  asyncHandler(async (req, res) =>
    sendSuccess(res, { message: "Committee deleted.", data: await committeeService.deleteCommittee(req.user, req.params.id) })
  )
);

router.get("/me/cases", requireRole(ROLES.COMMITTEE_MEMBER), ctrl.getAssignedCases);
router.patch("/me/cases/:caseId", requireRole(ROLES.COMMITTEE_MEMBER), v.outcomeRules, validate, ctrl.updateCaseOutcome);

module.exports = router;
