const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const analyticsService = require("../services/analytics.service");

const getAdminOverview = asyncHandler(async (_req, res) => {
  const data = await analyticsService.getAdminOverview();
  sendSuccess(res, { data });
});

const getReportsOverview = asyncHandler(async (_req, res) => {
  const data = await analyticsService.getReportsOverview();
  sendSuccess(res, { data });
});

module.exports = { getAdminOverview, getReportsOverview };
