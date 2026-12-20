const router = require("express").Router();
const ctrl = require("../controllers/analytics.controller");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { ROLES } = require("../config/constants");

// Analytics service boundary — /api/analytics/*
router.use(requireAuth, requireRole(ROLES.ADMIN));

router.get("/admin-overview", ctrl.getAdminOverview);
router.get("/reports-overview", ctrl.getReportsOverview);

module.exports = router;
