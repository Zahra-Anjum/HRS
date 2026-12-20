const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const guidelinesService = require("../services/guidelines.service");

const getGuidelineSections = asyncHandler(async (_req, res) => {
  const data = await guidelinesService.getGuidelineSections();
  sendSuccess(res, { data });
});

const getFaqItems = asyncHandler(async (_req, res) => {
  const data = await guidelinesService.getFaqItems();
  sendSuccess(res, { data });
});

module.exports = { getGuidelineSections, getFaqItems };
