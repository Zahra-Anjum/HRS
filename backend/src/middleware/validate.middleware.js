const { validationResult } = require("express-validator");
const AppError = require("../utils/AppError");

/** Run after an express-validator chain; turns failures into a 400 AppError. */
function validate(req, _res, next) {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const details = errors.array().map((e) => ({ field: e.path, message: e.msg }));
    return next(AppError.badRequest("Validation failed.", details));
  }
  next();
}

module.exports = validate;
