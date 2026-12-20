const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const env = require("../config/env");

function notFoundHandler(req, _res, next) {
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  let error = err;

  // Translate common Mongoose errors into clean AppErrors.
  if (err.name === "ValidationError") {
    const details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    error = AppError.badRequest("Validation failed.", details);
  } else if (err.name === "CastError") {
    error = AppError.badRequest(`Invalid value for field "${err.path}".`);
  } else if (err.code === 11000) {
    const field = Object.keys(err.keyValue || {})[0] || "field";
    error = AppError.conflict(`A record with that ${field} already exists.`);
  } else if (!err.isOperational) {
    logger.error(err.stack || err.message);
    error = new AppError("Something went wrong. Please try again.", 500, "INTERNAL_ERROR");
  }

  const statusCode = error.statusCode || 500;
  const body = {
    success: false,
    message: error.message,
    code: error.code || "INTERNAL_ERROR",
  };
  if (error.details) body.details = error.details;
  if (!env.isProd && err.stack && statusCode === 500) body.stack = err.stack;

  res.status(statusCode).json(body);
}

module.exports = { notFoundHandler, errorHandler };
