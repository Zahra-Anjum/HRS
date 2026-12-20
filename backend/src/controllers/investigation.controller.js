const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const witnessService = require("../services/witness.service");
const messageService = require("../services/caseMessage.service");

// ---------------------------------------------------------------------
// Committee / admin — /api/investigation/cases/:caseId/*
// ---------------------------------------------------------------------

const listWitnessLinks = asyncHandler(async (req, res) => {
  const data = await witnessService.listLinks(req.params.caseId, req.user);
  sendSuccess(res, { data });
});

const createWitnessLink = asyncHandler(async (req, res) => {
  const data = await witnessService.createLink(req.params.caseId, req.user, req.body);
  sendSuccess(res, { statusCode: 201, message: "Witness link created.", data });
});

const revokeWitnessLink = asyncHandler(async (req, res) => {
  const data = await witnessService.revokeLink(req.params.caseId, req.params.linkId, req.user);
  sendSuccess(res, { message: "Witness link withdrawn.", data });
});

const getCaseMessages = asyncHandler(async (req, res) => {
  const data = await messageService.getCaseMessages(req.params.caseId, req.user);
  sendSuccess(res, { data });
});

const markCaseMessagesRead = asyncHandler(async (req, res) => {
  const data = await messageService.markCaseRepliesRead(req.params.caseId, req.user);
  sendSuccess(res, { data });
});

const sendCaseMessage = asyncHandler(async (req, res) => {
  const data = await messageService.sendMessage(req.params.caseId, req.user, req.body);
  const held = data.message.delivery === "held_for_admin";
  sendSuccess(res, {
    statusCode: 201,
    message: held ? "Message saved. The Registrar will forward it to the complainant." : "Message sent to the complainant.",
    data,
  });
});

const forwardHeldMessage = asyncHandler(async (req, res) => {
  const data = await messageService.forwardHeldMessage(req.params.caseId, req.params.messageId, req.user);
  sendSuccess(res, { message: "Message forwarded to the complainant.", data });
});

// ---------------------------------------------------------------------
// Messages — /api/messages/* (complainant inbox + replies)
// ---------------------------------------------------------------------

const listMyMessages = asyncHandler(async (req, res) => {
  const data = await messageService.listMyMessages(req.user, { caseId: req.query.caseId });
  sendSuccess(res, { data });
});

const myUnreadCount = asyncHandler(async (req, res) => {
  const count = await messageService.myUnreadCount(req.user);
  sendSuccess(res, { data: { count } });
});

const markMessageRead = asyncHandler(async (req, res) => {
  const data = await messageService.markRead(req.params.messageId, req.user);
  sendSuccess(res, { data });
});

const replyToMessage = asyncHandler(async (req, res) => {
  const data = await messageService.reply(req.params.messageId, req.user, req.body.body);
  sendSuccess(res, { statusCode: 201, message: "Reply sent.", data });
});

// ---------------------------------------------------------------------
// Witness — /api/witness/:token (public, no account)
// ---------------------------------------------------------------------

const openWitnessInvite = asyncHandler(async (req, res) => {
  const data = await witnessService.openInvite(req.params.token);
  sendSuccess(res, { data });
});

const submitWitnessStatement = asyncHandler(async (req, res) => {
  const data = await witnessService.submitStatement(req.params.token, req.body);
  sendSuccess(res, { statusCode: 201, message: "Statement sent to the inquiry committee.", data });
});

module.exports = {
  listWitnessLinks,
  createWitnessLink,
  revokeWitnessLink,
  getCaseMessages,
  markCaseMessagesRead,
  sendCaseMessage,
  forwardHeldMessage,
  listMyMessages,
  myUnreadCount,
  markMessageRead,
  replyToMessage,
  openWitnessInvite,
  submitWitnessStatement,
};
