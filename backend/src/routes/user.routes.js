const router = require("express").Router();
const { body, param, query } = require("express-validator");
const ctrl = require("../controllers/user.controller");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { ROLES, USER_STATUS, ALL_ROLES } = require("../config/constants");

// User service boundary — /api/users/*
router.use(requireAuth);

// Admin: directory management
router.get("/", requireRole(ROLES.ADMIN), [query("role").optional().isString(), query("search").optional().isString()], validate, ctrl.getUsers);
router.post(
  "/invite",
  requireRole(ROLES.ADMIN),
  [
    body("name").trim().notEmpty(),
    body("email").isEmail(),
    body("role").isIn(ALL_ROLES),
    body("department").trim().notEmpty(),
  ],
  validate,
  ctrl.inviteUser
);
router.patch(
  "/:id/status",
  requireRole(ROLES.ADMIN),
  [param("id").isMongoId(), body("status").isIn(Object.values(USER_STATUS))],
  validate,
  ctrl.setUserStatus
);

// Admin: delete (anonymise) an account — case records are kept.
router.post("/:id/anonymise", requireRole(ROLES.ADMIN), [param("id").isMongoId()], validate, ctrl.anonymiseUser);

// Self-service: account deletion request
router.get("/me/deletion", ctrl.getMyDeletion);
router.post("/me/deletion", [body("reason").optional().isString().isLength({ max: 500 })], validate, ctrl.requestMyDeletion);
router.delete("/me/deletion", ctrl.cancelMyDeletion);

// Self-service: signed-in user's own profile/preferences
router.get("/me", ctrl.getMyProfile);
router.patch("/me", ctrl.updateMyProfile);
router.get("/me/notifications", ctrl.getMyNotificationPrefs);
router.patch("/me/notifications", ctrl.updateMyNotificationPrefs);
router.get("/me/privacy", ctrl.getMyPrivacyPrefs);
router.patch("/me/privacy", ctrl.updateMyPrivacyPrefs);

module.exports = router;
