const router = require("express").Router();
const { body, param, query } = require("express-validator");
const asyncHandler = require("../utils/asyncHandler");
const { sendSuccess } = require("../utils/apiResponse");
const validate = require("../middleware/validate.middleware");
const { requireAuth, requireRole } = require("../middleware/auth.middleware");
const { ROLES } = require("../config/constants");
const reviewService = require("../services/committeeReview.service");
const solutionPdf = require("../services/solutionPdf.service");

// AI-suggested solution + 3-member committee review — /api/reviews/*
//   Admin: sees every case's suggestion and review, starts/restarts the panel, revises.
//   Committee member: sees only reviews they sit on, votes, and (as panel
//   Chairperson) can revise the proposal.
router.use(requireAuth);

const caseId = param("caseId").matches(/^HRS-\d{4}-\d+$/).withMessage("Invalid case reference.");
const staff = requireRole(ROLES.ADMIN, ROLES.COMMITTEE_MEMBER);

// Committee member
router.get(
  "/me",
  requireRole(ROLES.COMMITTEE_MEMBER),
  asyncHandler(async (req, res) => sendSuccess(res, { data: await reviewService.myReviews(req.user) }))
);
router.get(
  "/me/count",
  requireRole(ROLES.COMMITTEE_MEMBER),
  asyncHandler(async (req, res) => sendSuccess(res, { data: { count: await reviewService.myPendingCount(req.user) } }))
);

// Admin + panel members
router.get(
  "/cases/:caseId",
  staff,
  [caseId],
  validate,
  asyncHandler(async (req, res) => sendSuccess(res, { data: await reviewService.getCaseReview(req.params.caseId, req.user) }))
);

router.get(
  "/cases/:caseId/pdf",
  staff,
  [caseId, query("round").optional().isInt({ min: 1, max: 100 })],
  validate,
  asyncHandler(async (req, res) => {
    const { buffer, filename } = await solutionPdf.buildSolutionPdf(req.params.caseId, req.user, req.query.round);
    res.set({
      "Content-Type": "application/pdf",
      "Content-Length": buffer.length,
      "Content-Disposition": `${req.query.download ? "attachment" : "inline"}; filename="${filename}"`,
      "Cache-Control": "private, no-store",
    });
    res.send(buffer);
  })
);

// Admin
router.post(
  "/cases/:caseId/start",
  requireRole(ROLES.ADMIN),
  [caseId, body("memberIds").optional().isArray({ max: 10 }), body("memberIds.*").isMongoId().withMessage("Invalid member.")],
  validate,
  asyncHandler(async (req, res) => {
    await reviewService.startReview(req.params.caseId, req.user, { memberIds: req.body.memberIds });
    sendSuccess(res, { statusCode: 201, message: "Sent to the review panel.", data: await reviewService.getCaseReview(req.params.caseId, req.user) });
  })
);

router.post(
  "/cases/:caseId/solution",
  requireRole(ROLES.ADMIN),
  [caseId, body("instructions").optional({ values: "falsy" }).isString().trim().isLength({ max: 1000 })],
  validate,
  asyncHandler(async (req, res) => {
    const data = await reviewService.regenerateSolution(req.params.caseId, req.user, { instructions: req.body.instructions });
    sendSuccess(res, { statusCode: 202, message: "The AI agent is preparing a suggestion.", data });
  })
);

// Panel members
router.post(
  "/cases/:caseId/vote",
  requireRole(ROLES.COMMITTEE_MEMBER),
  [
    caseId,
    body("decision").isIn(["agree", "disagree"]).withMessage('Choose "agree" or "disagree".'),
    body("reason").optional({ values: "falsy" }).isString().trim().isLength({ max: 2000 }).withMessage("Please keep your reason under 2000 characters."),
  ],
  validate,
  asyncHandler(async (req, res) => {
    const data = await reviewService.vote(req.params.caseId, req.user, req.body);
    sendSuccess(res, { message: data.review?.status === "agreed" ? "All members agreed — the final decision has been recorded." : "Your response has been recorded.", data });
  })
);

// Admin, or the panel's Chairperson
router.post(
  "/cases/:caseId/revise",
  staff,
  [
    caseId,
    body("mode").isIn(["ai", "manual"]).withMessage('Choose "ai" or "manual".'),
    body("instructions").optional({ values: "falsy" }).isString().trim().isLength({ max: 1000 }),
    body("content").optional().isObject(),
    body("content.proposedResolution").optional().isString().isLength({ max: 4000 }),
    body("content.recommendedOutcome").optional().isIn(["upheld", "no_violation", "escalate"]),
  ],
  validate,
  asyncHandler(async (req, res) => {
    const data = await reviewService.revise(req.params.caseId, req.user, req.body);
    sendSuccess(res, { message: req.body.mode === "ai" ? "The AI agent is revising the proposal." : "Revised proposal sent to the panel.", data });
  })
);

// Admin, or the panel's Chairperson: accept a "disagree" reason the AI agent
// didn't accept — it is then added to the decision and the panel votes again.
router.post(
  "/cases/:caseId/objections/:memberId/accept",
  staff,
  [caseId, param("memberId").isMongoId().withMessage("Invalid member."), body("note").optional({ values: "falsy" }).isString().trim().isLength({ max: 500 })],
  validate,
  asyncHandler(async (req, res) => {
    const data = await reviewService.acceptObjection(req.params.caseId, req.user, req.params.memberId, req.body.note);
    sendSuccess(res, { message: "Reason accepted — the AI agent is adding it to the proposal.", data });
  })
);

// Admin, or the panel's Chairperson: record a majority decision (HEC §8.7)
// when every member has voted, a majority agrees and the dissenting reason
// was checked and not accepted. The dissent is kept with the decision.
router.post(
  "/cases/:caseId/majority",
  staff,
  [caseId, body("note").optional({ values: "falsy" }).isString().trim().isLength({ max: 500 })],
  validate,
  asyncHandler(async (req, res) => {
    const data = await reviewService.recordMajority(req.params.caseId, req.user, req.body.note);
    sendSuccess(res, { message: "Majority decision recorded; the dissent is kept with it.", data });
  })
);

module.exports = router;
