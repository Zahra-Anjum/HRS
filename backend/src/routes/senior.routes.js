const router = require("express").Router();
const { body, param } = require("express-validator");
const ctrl = require("../controllers/senior.controller");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { ROLES } = require("../config/constants");

// Senior offices service boundary — /api/senior/*
// Complaints are forwarded here automatically by sensitivity and priority
// (services/seniorRouting.service.js). Each office sees full details only
// for cases forwarded to it.
router.use(requireAuth);

const caseId = param("caseId").matches(/^HRS-\d{4}-\d+$/).withMessage("Invalid case reference.");
// The Vice Chancellor's office. (The Registrar administers HRS and works
// from the administration console, which already shows every case.)
const office = [ROLES.VC];

// Vice Chancellor
router.get("/dashboard", requireRole(...office), ctrl.getDashboard);
router.get("/cases", requireRole(...office), ctrl.listCases);
router.get("/cases/:caseId", requireRole(...office), [caseId], validate, ctrl.getCase);
router.post("/cases/:caseId/acknowledge", requireRole(...office), [caseId], validate, ctrl.acknowledge);
router.post(
  "/cases/:caseId/remarks",
  requireRole(...office),
  [caseId, body("text").trim().isLength({ min: 3, max: 1000 }).withMessage("Write a remark between 3 and 1000 characters.")],
  validate,
  ctrl.addRemark
);
router.get("/rules", requireRole(...office, ROLES.ADMIN), ctrl.getRules);

// Registrar (administrator): see / override forwarding on the case page
router.get("/admin/cases/:caseId", requireRole(ROLES.ADMIN), [caseId], validate, ctrl.getAdminCaseView);
router.post(
  "/admin/cases/:caseId/forward",
  requireRole(ROLES.ADMIN),
  [
    caseId,
    body("office").isIn(["Vice Chancellor"]).withMessage("High-profile cases are forwarded to the Vice Chancellor."),
    body("note").optional({ values: "falsy" }).trim().isLength({ max: 300 }).withMessage("Keep the note under 300 characters."),
  ],
  validate,
  ctrl.forwardManually
);

module.exports = router;
