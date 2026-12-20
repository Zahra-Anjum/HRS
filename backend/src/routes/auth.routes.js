const router = require("express").Router();
const ctrl = require("../controllers/auth.controller");
const validate = require("../middleware/validate.middleware");
const { requireAuth, optionalAuth } = require("../middleware/auth.middleware");
const { authLimiter } = require("../middleware/rateLimit.middleware");
const v = require("../validators/auth.validator");

// Auth service boundary — POST /api/auth/*
router.get("/admin-exists", ctrl.adminExists);
router.post("/register", authLimiter, v.registerRules, validate, ctrl.registerStart);
router.post("/register/verify-otp", authLimiter, v.registerVerifyRules, validate, ctrl.registerVerifyOtp);
router.post("/login", authLimiter, v.loginStartRules, validate, ctrl.loginStart);
router.post("/login/verify-otp", authLimiter, v.loginVerifyRules, validate, ctrl.loginVerifyOtp);
router.post("/refresh", ctrl.refresh);
router.post("/logout", optionalAuth, ctrl.logout); // works even after the access token has expired
router.post("/sign-out-all", requireAuth, ctrl.signOutAll);
router.post("/password-reset", authLimiter, v.passwordResetRequestRules, validate, ctrl.requestPasswordReset);
router.post("/password-reset/confirm", authLimiter, v.passwordResetRules, validate, ctrl.resetPassword);
router.post("/change-password", requireAuth, v.changePasswordRules, validate, ctrl.changePassword);
router.get("/me", requireAuth, ctrl.me);

module.exports = router;
