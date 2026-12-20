const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const service = require("../services/seniorOffice.service");
const routing = require("../services/seniorRouting.service");

// Vice Chancellor / Registrar
const getDashboard = asyncHandler(async (req, res) => {
  sendSuccess(res, { data: await service.getDashboard(req.user) });
});

const listCases = asyncHandler(async (req, res) => {
  sendSuccess(res, { data: await service.listCases(req.user) });
});

const getCase = asyncHandler(async (req, res) => {
  sendSuccess(res, { data: await service.getCase(req.user, req.params.caseId) });
});

const acknowledge = asyncHandler(async (req, res) => {
  sendSuccess(res, { message: "Marked as reviewed.", data: await service.acknowledge(req.user, req.params.caseId) });
});

const addRemark = asyncHandler(async (req, res) => {
  const data = await service.addRemark(req.user, req.params.caseId, req.body.text);
  sendSuccess(res, { statusCode: 201, message: "Remark added.", data });
});

const getRules = asyncHandler(async (_req, res) => {
  sendSuccess(res, { data: routing.routingRules() });
});

// Admin
const getAdminCaseView = asyncHandler(async (req, res) => {
  sendSuccess(res, { data: await service.getAdminCaseView(req.params.caseId) });
});

const forwardManually = asyncHandler(async (req, res) => {
  const data = await service.forwardManually(req.user, req.params.caseId, req.body.office, req.body.note);
  sendSuccess(res, { message: "Case forwarded.", data });
});

module.exports = { getDashboard, listCases, getCase, acknowledge, addRemark, getRules, getAdminCaseView, forwardManually };
