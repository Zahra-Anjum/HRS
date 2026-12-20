const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const userService = require("../services/user.service");

const getUsers = asyncHandler(async (req, res) => {
  const { role, search } = req.query;
  const data = await userService.getUsers({ role, search });
  sendSuccess(res, { data });
});

const inviteUser = asyncHandler(async (req, res) => {
  const data = await userService.inviteUser(req.user, req.body);
  sendSuccess(res, { statusCode: 201, message: "Invitation sent.", data });
});

const setUserStatus = asyncHandler(async (req, res) => {
  const data = await userService.setUserStatus(req.user, req.params.id, req.body.status);
  sendSuccess(res, { message: "User status updated.", data });
});

const getMyProfile = asyncHandler(async (req, res) => {
  const data = await userService.getProfile(req.user.id);
  sendSuccess(res, { data });
});

const updateMyProfile = asyncHandler(async (req, res) => {
  const data = await userService.updateProfile(req.user.id, req.body);
  sendSuccess(res, { message: "Profile updated.", data });
});

const getMyNotificationPrefs = asyncHandler(async (req, res) => {
  const user = await userService.getProfile(req.user.id);
  sendSuccess(res, { data: user.notificationPrefs });
});

const updateMyNotificationPrefs = asyncHandler(async (req, res) => {
  const data = await userService.updateNotificationPrefs(req.user.id, req.body);
  sendSuccess(res, { message: "Notification preferences updated.", data });
});

const getMyPrivacyPrefs = asyncHandler(async (req, res) => {
  const user = await userService.getProfile(req.user.id);
  sendSuccess(res, { data: user.privacyPrefs });
});

const updateMyPrivacyPrefs = asyncHandler(async (req, res) => {
  const data = await userService.updatePrivacyPrefs(req.user.id, req.body);
  sendSuccess(res, { message: "Privacy preferences updated.", data });
});

const getMyDeletion = asyncHandler(async (req, res) => {
  const user = await require("../models/User").findById(req.user.id);
  sendSuccess(res, { data: userService.deletionView(user || {}) });
});

const requestMyDeletion = asyncHandler(async (req, res) => {
  const data = await userService.requestDeletion(req.user, req.body?.reason);
  sendSuccess(res, { message: "Deletion request sent to the Registrar.", data });
});

const cancelMyDeletion = asyncHandler(async (req, res) => {
  const data = await userService.cancelDeletion(req.user);
  sendSuccess(res, { message: "Deletion request withdrawn.", data });
});

const anonymiseUser = asyncHandler(async (req, res) => {
  const data = await userService.anonymise(req.user, req.params.id);
  sendSuccess(res, { message: "Account deleted. Case records were kept.", data });
});

module.exports = {
  getMyDeletion,
  requestMyDeletion,
  cancelMyDeletion,
  anonymiseUser,
  getUsers,
  inviteUser,
  setUserStatus,
  getMyProfile,
  updateMyProfile,
  getMyNotificationPrefs,
  updateMyNotificationPrefs,
  getMyPrivacyPrefs,
  updateMyPrivacyPrefs,
};
