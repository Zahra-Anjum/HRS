const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const committeeService = require("../services/committee.service");

const getCommittees = asyncHandler(async (_req, res) => {
  const data = await committeeService.getCommittees();
  sendSuccess(res, { data });
});

const getEligibleChairs = asyncHandler(async (_req, res) => {
  const data = await committeeService.getEligibleChairs();
  sendSuccess(res, { data });
});

const createCommittee = asyncHandler(async (req, res) => {
  const data = await committeeService.createCommittee(req.user, req.body);
  sendSuccess(res, { statusCode: 201, message: "Committee created.", data });
});

const addMember = asyncHandler(async (req, res) => {
  const data = await committeeService.addMember(req.user, req.params.id, req.body);
  sendSuccess(res, { statusCode: 201, message: "Member added.", data });
});

const removeMember = asyncHandler(async (req, res) => {
  const data = await committeeService.removeMember(req.user, req.params.id, req.params.memberName);
  sendSuccess(res, { message: "Member removed.", data });
});

const getAssignedCases = asyncHandler(async (req, res) => {
  const data = await committeeService.getAssignedCases(req.user);
  sendSuccess(res, { data });
});

const updateCaseOutcome = asyncHandler(async (req, res) => {
  const { outcome, note } = req.body;
  const complaintService = require("../services/complaint.service");
  const data = await complaintService.updateComplaint(
    req.params.caseId,
    { caseOutcomeCode: outcome, status: mapOutcomeToStatus(outcome) },
    req.user
  );
  let withNote = await complaintService.addTimelineEntry(req.params.caseId, note, req.user);

  // Record who made the decision (one member, with designation) — or clear it
  // if the case is back in progress.
  const decisionRecord = require("../services/decisionRecord.service");
  if (["upheld", "no_violation", "escalate"].includes(outcome)) {
    const decidedBy = await decisionRecord.record(req.params.caseId, {
      people: [{ user: req.user.id, name: req.user.name }],
      committee: data?.committee,
      method: "member-report",
    });
    if (decidedBy) withNote = await complaintService.addTimelineEntry(req.params.caseId, decisionRecord.decidedByText(decidedBy), req.user);
  } else {
    await decisionRecord.clear(req.params.caseId);
  }
  sendSuccess(res, { message: "Case outcome updated.", data: withNote || data });
});

function mapOutcomeToStatus(outcome) {
  const { COMPLAINT_STATUS } = require("../config/constants");
  switch (outcome) {
    case "upheld":
    case "no_violation":
      return COMPLAINT_STATUS.RESOLVED;
    case "escalate":
      return COMPLAINT_STATUS.UNDER_INVESTIGATION;
    case "decision_pending":
    case "in_progress":
    default:
      return COMPLAINT_STATUS.UNDER_INVESTIGATION;
  }
}

module.exports = { getCommittees, getEligibleChairs, createCommittee, addMember, removeMember, getAssignedCases, updateCaseOutcome };
