const router = require("express").Router();

// Each of these corresponds to one "service" in the layered architecture:
// auth, users, complaints, committees, analytics, settings, content, assistant.
router.use("/auth", require("./auth.routes"));
router.use("/users", require("./user.routes"));
router.use("/complaints", require("./complaint.routes"));
router.use("/committees", require("./committee.routes"));
router.use("/analytics", require("./analytics.routes"));
router.use("/settings", require("./settings.routes"));
router.use("/content", require("./guidelines.routes"));
router.use("/assistant", require("./chat.routes"));

// Investigation tools: witness links + committee messages to the complainant.
router.use("/investigation", require("./investigation.routes"));
router.use("/messages", require("./messages.routes"));
router.use("/witness", require("./witness.routes")); // public, token-based
router.use("/respond", require("./respond.routes")); // public, token-based (respondent's written defence)
router.use("/follow-up", require("./followUp.routes")); // public: anonymous reporters, case ID + follow-up code

// Assigning cases to individual, registered committee-member accounts.
router.use("/assignments", require("./assignment.routes"));

// Department-wise case overview for the Registrar.
router.use("/department-cases", require("./departmentCases.routes"));

// AI-suggested solution per case + 3-member committee review (agree/disagree).
router.use("/reviews", require("./review.routes"));

// Vice Chancellor & Registrar: auto-forwarded sensitive / high-priority cases + dashboards.
router.use("/senior", require("./senior.routes"));

module.exports = router;
