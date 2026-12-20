const asyncHandler = require("../utils/asyncHandler");
const AppError = require("../utils/AppError");
const { sendSuccess } = require("../utils/apiResponse");
const complaintService = require("../services/complaint.service");
const evidenceService = require("../services/evidence.service");
const documentsService = require("../services/documents.service");
const { ROLES } = require("../config/constants");

const getComplaints = asyncHandler(async (req, res) => {
  const { status, category, department, committee } = req.query;
  const data = await complaintService.getComplaints({ status, category, department, committee }, req.user);
  sendSuccess(res, { data });
});

const getMyComplaints = asyncHandler(async (req, res) => {
  const data = await complaintService.getMyComplaints(req.user.id);
  sendSuccess(res, { data });
});

const getComplaintById = asyncHandler(async (req, res) => {
  const data = await complaintService.getComplaintById(req.params.id, req.user);
  sendSuccess(res, { data });
});

const createComplaint = asyncHandler(async (req, res) => {
  const data = await complaintService.createComplaint(req.body, req.user);
  // Short-lived, case-bound token so the reporter (even an anonymous one)
  // can immediately upload evidence files for the case they just filed.
  data.evidenceUploadToken = evidenceService.issueUploadToken(data.id);
  sendSuccess(res, { statusCode: 201, message: "Complaint submitted.", data });
});

const updateComplaint = asyncHandler(async (req, res) => {
  const data = await complaintService.updateComplaint(req.params.id, req.body, req.user);
  sendSuccess(res, { message: "Complaint updated.", data });
});

const addTimelineEntry = asyncHandler(async (req, res) => {
  const data = await complaintService.addTimelineEntry(req.params.id, req.body.note, req.user);
  sendSuccess(res, { statusCode: 201, message: "Note added.", data });
});

const fileAppeal = asyncHandler(async (req, res) => {
  const data = await complaintService.fileAppeal(req.params.id, req.user, req.body.reason);
  sendSuccess(res, { message: "Appeal filed.", data });
});

/** POST /complaints/:id/evidence — multipart upload of real evidence files. */
const uploadEvidence = asyncHandler(async (req, res) => {
  const token = req.get("X-Evidence-Upload-Token") || req.body?.uploadToken;
  const data = await evidenceService.addEvidenceFiles(req.params.id, req.files, req.user, token);
  sendSuccess(res, { statusCode: 201, message: "Evidence uploaded.", data });
});

/** GET /complaints/:id/evidence/:fileId — stream one decrypted evidence file. */
const downloadEvidence = asyncHandler(async (req, res) => {
  const file = await evidenceService.getEvidenceFile(req.params.id, req.params.fileId, req.user);
  const disposition = req.query.download ? "attachment" : "inline";
  res.set({
    "Content-Type": file.mimeType,
    "Content-Length": file.size,
    "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    "Cache-Control": "private, no-store",
    // Even if opened directly, an evidence file can never run scripts.
    "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    "X-Content-Type-Options": "nosniff",
  });
  res.send(file.buffer);
});

/** GET /complaints/:id/documents/:type — generated PDF (summary | decision-letter). */
const getDocument = asyncHandler(async (req, res) => {
  const builders = {
    summary: documentsService.buildCaseSummary,
    "decision-letter": documentsService.buildDecisionLetter,
  };
  const build = builders[req.params.type];
  if (!build) throw AppError.notFound("Unknown document type.");
  if (req.user?.role !== ROLES.ADMIN) {
    // Committee members: only cases their committee (or review panel) handles.
    const caseAccess = require("../services/caseAccess.service");
    await caseAccess.assertCanSeeCase(await caseAccess.loadCase(req.params.id), req.user);
  }

  const { buffer, filename } = await build(req.params.id, req.user);
  const disposition = req.query.download ? "attachment" : "inline";
  res.set({
    "Content-Type": "application/pdf",
    "Content-Length": buffer.length,
    "Content-Disposition": `${disposition}; filename="${filename}"`,
    "Cache-Control": "private, no-store",
  });
  res.send(buffer);
});

module.exports = {
  getDocument,
  uploadEvidence,
  downloadEvidence,
  getComplaints,
  getMyComplaints,
  getComplaintById,
  createComplaint,
  updateComplaint,
  addTimelineEntry,
  fileAppeal,
};
