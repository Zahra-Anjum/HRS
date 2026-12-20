const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const service = require("../services/caseAssignment.service");

const listCommitteeMembers = asyncHandler(async (req, res) => {
  // ?summary=1 → { members, hiddenCount, hiddenNote }; otherwise the plain list (as before).
  sendSuccess(res, { data: await service.listRegisteredCommitteeMembers({ withHiddenCount: req.query.summary === "1" }) });
});

const getCaseAssignments = asyncHandler(async (req, res) => {
  sendSuccess(res, { data: await service.getCaseAssignments(req.params.caseId) });
});

const assignMembers = asyncHandler(async (req, res) => {
  const data = await service.assignMembers(req.params.caseId, req.body.memberIds, req.user, req.body.note);
  sendSuccess(res, { statusCode: 201, message: "Case assigned.", data });
});

const unassignMember = asyncHandler(async (req, res) => {
  const data = await service.unassignMember(req.params.caseId, req.params.memberId, req.user);
  sendSuccess(res, { message: "Member removed from this case.", data });
});

const myAssignedCases = asyncHandler(async (req, res) => {
  sendSuccess(res, { data: await service.myAssignedCases(req.user) });
});

const myAssignedCount = asyncHandler(async (req, res) => {
  sendSuccess(res, { data: { count: await service.myOpenAssignedCount(req.user) } });
});

module.exports = { listCommitteeMembers, getCaseAssignments, assignMembers, unassignMember, myAssignedCases, myAssignedCount };
