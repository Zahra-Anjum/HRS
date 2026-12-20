const router = require("express").Router();
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { ROLES } = require("../config/constants");
const service = require("../services/departmentCases.service");

// Department-wise case overview — /api/department-cases (Admin only).
// The cases inside one department come from GET /api/complaints?department=…
router.use(requireAuth, requireRole(ROLES.ADMIN));

router.get(
  "/",
  asyncHandler(async (_req, res) => {
    sendSuccess(res, { data: await service.getDepartmentSummary() });
  })
);

module.exports = router;
