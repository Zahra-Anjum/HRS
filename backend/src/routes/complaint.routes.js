const router = require("express").Router();
const ctrl = require("../controllers/complaint.controller");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { ROLES, REPORTER_ROLES } = require("../config/constants");
const v = require("../validators/complaint.validator");
const { uploadEvidenceFiles } = require("../middleware/upload.middleware");

// Complaint service boundary — /api/complaints/*
router.use(requireAuth);

router.get("/", requireRole(ROLES.ADMIN, ROLES.COMMITTEE_MEMBER, ROLES.HOD), v.listComplaintsRules, validate, ctrl.getComplaints);
router.get("/me", requireRole(...REPORTER_ROLES), ctrl.getMyComplaints);
router.get("/:id", ctrl.getComplaintById);

router.post("/", requireRole(...REPORTER_ROLES), v.createComplaintRules, validate, ctrl.createComplaint);
router.patch("/:id", requireRole(ROLES.ADMIN, ROLES.COMMITTEE_MEMBER), v.updateComplaintRules, validate, ctrl.updateComplaint);
router.post("/:id/timeline", requireRole(ROLES.ADMIN, ROLES.COMMITTEE_MEMBER), v.timelineEntryRules, validate, ctrl.addTimelineEntry);
router.post("/:id/appeal", v.appealRules, validate, ctrl.fileAppeal);

// Evidence files (photos, PDFs, documents, recordings). Access is checked
// inside evidence.service: Registrar / Committee member / the named reporter
// can view; the reporter (via upload token) or the Registrar can upload.
router.post("/:id/evidence", uploadEvidenceFiles, ctrl.uploadEvidence);
router.get("/:id/evidence/:fileId", ctrl.downloadEvidence);

// Generated case documents (PDF): case summary and decision letter.
router.get("/:id/documents/:type", requireRole(ROLES.ADMIN, ROLES.COMMITTEE_MEMBER), ctrl.getDocument);

module.exports = router;
