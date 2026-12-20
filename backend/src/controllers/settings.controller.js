const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const settingsService = require("../services/settings.service");

const getSettings = asyncHandler(async (_req, res) => {
  const data = await settingsService.getSettings();
  sendSuccess(res, { data });
});

const updateCategories = asyncHandler(async (req, res) => {
  const data = await settingsService.updateCategories(req.body.categories);
  sendSuccess(res, { message: "Categories updated.", data });
});

const updateDepartments = asyncHandler(async (req, res) => {
  const data = await settingsService.updateDepartments(req.body.departments);
  sendSuccess(res, { message: "Departments updated.", data });
});

const updateSla = asyncHandler(async (req, res) => {
  const data = await settingsService.updateSla(req.body);
  sendSuccess(res, { message: "SLA settings updated.", data });
});

const updateNotifications = asyncHandler(async (req, res) => {
  const data = await settingsService.updateNotifications(req.body);
  sendSuccess(res, { message: "Notification settings updated.", data });
});

const updateInstitution = asyncHandler(async (req, res) => {
  const data = await settingsService.updateInstitution(req.body);
  sendSuccess(res, { message: "Institution details updated.", data });
});

module.exports = { getSettings, updateCategories, updateDepartments, updateSla, updateNotifications, updateInstitution };
