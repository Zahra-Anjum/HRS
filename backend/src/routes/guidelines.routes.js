const router = require("express").Router();
const ctrl = require("../controllers/guidelines.controller");
const { requireAuth } = require("../middleware/auth.middleware");

// Content service boundary — /api/content/*
router.get("/inquiry-guidelines", requireAuth, ctrl.getGuidelineSections);
router.get("/inquiry-faq", requireAuth, ctrl.getFaqItems);

module.exports = router;
