/**
 * Operational error thrown deliberately by services/controllers.
 * The global error middleware knows how to render these safely,
 * as opposed to unexpected programming errors.
 */
class AppError extends Error {
  constructor(message, statusCode = 500, code = "INTERNAL_ERROR", details = undefined) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message, details) {
    return new AppError(message, 400, "BAD_REQUEST", details);
  }
  static unauthorized(message = "Authentication required.") {
    return new AppError(message, 401, "UNAUTHORIZED");
  }
  static forbidden(message = "You do not have permission to perform this action.") {
    return new AppError(message, 403, "FORBIDDEN");
  }
  static notFound(message = "Resource not found.") {
    return new AppError(message, 404, "NOT_FOUND");
  }
  static conflict(message) {
    return new AppError(message, 409, "CONFLICT");
  }
}

module.exports = AppError;
