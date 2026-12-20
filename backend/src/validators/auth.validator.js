const { body } = require("express-validator");
const { ROLES } = require("../config/constants");

// Self-registration is open to everyone. The Registrar (the system
// administrator) is included so the very first Registrar account can be
// created from the Register page during initial setup — auth.service.js
// rejects this role once a Registrar exists, so it's a one-time bootstrap,
// not an open door.
const SELF_REGISTER_ROLES = [ROLES.STUDENT, ROLES.FACULTY, ROLES.HOD, ROLES.COMMITTEE_MEMBER, ROLES.ADMIN];

// Same rule the Register and Profile pages show: at least 8 characters with
// an upper-case letter, a number and a symbol. (72 is bcrypt's limit.)
const STRONG_PASSWORD = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;
const STRONG_PASSWORD_MSG = "Use 8–72 characters, including an upper-case letter, a number and a symbol.";
const strongPassword = (field) => body(field).isString().matches(STRONG_PASSWORD).withMessage(STRONG_PASSWORD_MSG);

const REG_NUMBER_RULE = /^[A-Za-z0-9](?:[A-Za-z0-9-/]){3,19}$/;

// Mirrors the Register page's per-role domain rules. The frontend already
// enforces these so the form itself never lets someone submit a mismatched
// email — but that check lives in browser JS, so anyone calling the API
// directly (Postman, curl, a script) could otherwise skip it entirely.
// Re-checking here means "@uok.edu.pk-only for Faculty" etc. is a real rule
// of the system, not just a UI suggestion.
const ROLE_EMAIL_DOMAIN = {
  [ROLES.FACULTY]: /^[^\s@]+@uok\.edu\.pk$/i,
  [ROLES.HOD]: /^[^\s@]+@hod\.uok\.edu\.pk$/i,
  [ROLES.COMMITTEE_MEMBER]: /^[^\s@]+@committee\.uok\.edu\.pk$/i,
  [ROLES.ADMIN]: /^[^\s@]+@uok\.edu\.pk$/i,
};

const registerRules = [
  body("name").trim().notEmpty().withMessage("Name is required."),
  body("email").isEmail().withMessage("A valid email is required.").normalizeEmail(),
  strongPassword("password"),
  body("role").isIn(SELF_REGISTER_ROLES).withMessage(`Role must be one of: ${SELF_REGISTER_ROLES.join(", ")}`),
  body("department").optional({ checkFalsy: true }).trim(),
  body("regNumber")
    .if((_value, { req }) => req.body.role === ROLES.STUDENT)
    .trim()
    .matches(REG_NUMBER_RULE)
    .withMessage("Enter a valid registration number (letters, numbers, and dashes, at least 4 characters)."),
  body("email").custom((value, { req }) => {
    const domainRule = ROLE_EMAIL_DOMAIN[req.body.role];
    if (domainRule && !domainRule.test(String(value || "").toLowerCase())) {
      const domainByRole = {
        [ROLES.FACULTY]: "@uok.edu.pk",
        [ROLES.HOD]: "@hod.uok.edu.pk",
        [ROLES.COMMITTEE_MEMBER]: "@committee.uok.edu.pk",
        [ROLES.ADMIN]: "@uok.edu.pk",
      };
      throw new Error(`This role requires an official ${domainByRole[req.body.role]} email address.`);
    }
    return true;
  }),
];

const registerVerifyRules = [
  body("identifier").trim().notEmpty().withMessage("Email is required."),
  body("otp").trim().isLength({ min: 6, max: 6 }).withMessage("Enter the 6-digit code."),
];

const loginStartRules = [
  body("identifier").trim().notEmpty().withMessage("Email or registration number is required."),
  body("password").notEmpty().withMessage("Password is required."),
];

const loginVerifyRules = [
  body("identifier").trim().notEmpty(),
  body("otp").trim().isLength({ min: 6, max: 6 }).withMessage("Enter the 6-digit code."),
];

const passwordResetRequestRules = [body("email").isEmail().withMessage("A valid email is required.")];

const passwordResetRules = [
  body("email").isEmail(),
  body("otp").isLength({ min: 6, max: 6 }),
  strongPassword("newPassword"),
];

const changePasswordRules = [
  body("current").notEmpty().withMessage("Current password is required."),
  strongPassword("next"),
];

module.exports = {
  STRONG_PASSWORD,
  STRONG_PASSWORD_MSG,
  registerRules,
  registerVerifyRules,
  loginStartRules,
  loginVerifyRules,
  passwordResetRequestRules,
  passwordResetRules,
  changePasswordRules,
};
