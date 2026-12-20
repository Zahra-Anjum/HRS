const router = require("express").Router();
const ctrl = require("../controllers/investigation.controller");
const validate = require("../middleware/validate.middleware");
const { requireAuth } = require("../middleware/auth.middleware");
const v = require("../validators/investigation.validator");

// Messages service boundary — /api/messages/*
// The complainant's inbox of messages from the inquiry committee. The
// service only ever returns messages addressed to the signed-in user, so
// no role restriction is needed here. Replies are also used by committee
// members and the Registrar; the service decides who may reply on a thread.
router.use(requireAuth);

router.get("/me", ctrl.listMyMessages);
router.get("/me/unread-count", ctrl.myUnreadCount);
router.post("/:messageId/read", v.messageIdRules, validate, ctrl.markMessageRead);
router.post("/:messageId/replies", v.replyRules, validate, ctrl.replyToMessage);

module.exports = router;
