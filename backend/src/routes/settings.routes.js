const router = require("express").Router();
const { body } = require("express-validator");
const ctrl = require("../controllers/settings.controller");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { ROLES } = require("../config/constants");

// Settings service boundary — /api/settings/*
router.use(requireAuth, requireRole(ROLES.ADMIN));

router.get("/", ctrl.getSettings);
router.patch("/categories", [body("categories").isArray()], validate, ctrl.updateCategories);
router.patch("/departments", [body("departments").isArray()], validate, ctrl.updateDepartments);
router.patch(
  "/sla",
  [
    body("investigationDays").optional().isInt({ min: 1 }),
    body("appealDays").optional().isInt({ min: 1 }),
    body("reminderDays").optional().isInt({ min: 1 }),
  ],
  validate,
  ctrl.updateSla
);
router.patch("/notifications", ctrl.updateNotifications);
router.patch("/institution", ctrl.updateInstitution);

module.exports = router;
