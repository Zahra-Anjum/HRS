const router = require("express").Router();
const ctrl = require("../controllers/investigation.controller");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { ROLES } = require("../config/constants");
const v = require("../validators/investigation.validator");

// Investigation tools service boundary — /api/investigation/*
// Committee members (assigned to the case) create witness links and message
// the complainant; the Registrar can see both for oversight and forwards
// messages that are held by the complainant's privacy setting. The
// per-case "is this member on the assigned committee?" check happens in
// services/caseAccess.service.js.
router.use(requireAuth, requireRole(ROLES.COMMITTEE_MEMBER, ROLES.ADMIN));

router.get("/cases/:caseId/witness-links", v.caseOnlyRules, validate, ctrl.listWitnessLinks);
router.post("/cases/:caseId/witness-links", requireRole(ROLES.COMMITTEE_MEMBER), v.createWitnessLinkRules, validate, ctrl.createWitnessLink);
router.delete("/cases/:caseId/witness-links/:linkId", v.revokeWitnessLinkRules, validate, ctrl.revokeWitnessLink);

router.get("/cases/:caseId/messages", v.caseOnlyRules, validate, ctrl.getCaseMessages);
router.post("/cases/:caseId/messages/read", v.caseOnlyRules, validate, ctrl.markCaseMessagesRead);
router.post("/cases/:caseId/messages", requireRole(ROLES.COMMITTEE_MEMBER), v.sendMessageRules, validate, ctrl.sendCaseMessage);
router.post("/cases/:caseId/messages/:messageId/forward", requireRole(ROLES.ADMIN), v.forwardMessageRules, validate, ctrl.forwardHeldMessage);

// Statement of charges to the respondent and their written defence (HEC §8.4).
const { body, param } = require("express-validator");
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const respondent = require("../services/respondent.service");
const caseParam = param("caseId").matches(/^HRS-\d{4}-\d+$/).withMessage("Invalid case reference.");
router.get("/cases/:caseId/respondent", [caseParam], validate, asyncHandler(async (req, res) => sendSuccess(res, { data: await respondent.getForCase(req.params.caseId, req.user) })));
router.post(
  "/cases/:caseId/respondent",
  requireRole(ROLES.COMMITTEE_MEMBER),
  [
    caseParam,
    body("respondentLabel").optional({ values: "falsy" }).trim().isLength({ max: 120 }),
    body("charges").trim().isLength({ min: 30, max: 4000 }).withMessage("Write the statement of charges in 30 to 4,000 characters."),
  ],
  validate,
  asyncHandler(async (req, res) => sendSuccess(res, { statusCode: 201, message: "Statement of charges issued.", data: await respondent.issue(req.params.caseId, req.user, req.body) }))
);
router.delete(
  "/cases/:caseId/respondent/:noticeId",
  [caseParam, param("noticeId").isMongoId()],
  validate,
  asyncHandler(async (req, res) => sendSuccess(res, { message: "Statement of charges withdrawn.", data: await respondent.revoke(req.params.caseId, req.params.noticeId, req.user) }))
);

module.exports = router;
