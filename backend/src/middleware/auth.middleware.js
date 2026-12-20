const AppError = require("../utils/AppError");
const { verifyAccessToken, sessionCurrent } = require("../utils/tokens");
const User = require("../models/User");
const { USER_STATUS } = require("../config/constants");

/** Verifies the bearer token and attaches `req.user = { id, role, name }`. */
async function requireAuth(req, _res, next) {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      throw AppError.unauthorized("Missing or malformed authorization header.");
    }

    const payload = verifyAccessToken(token);

    // Confirm the account still exists and is active on every request —
    // a suspended user's existing token must stop working immediately.
    const user = await User.findById(payload.sub).select("_id role name status department sessionVersion");
    if (!user) throw AppError.unauthorized("Account no longer exists.");
    if (user.status === USER_STATUS.SUSPENDED) throw AppError.forbidden("This account has been suspended.");
    if (!sessionCurrent(payload, user)) throw AppError.unauthorized("You were signed out on all devices. Please sign in again.");

    req.user = { id: String(user._id), role: user.role, name: user.name, department: user.department };
    next();
  } catch (err) {
    if (err.name === "TokenExpiredError") return next(AppError.unauthorized("Session expired. Please sign in again."));
    if (err.name === "JsonWebTokenError") return next(AppError.unauthorized("Invalid session token."));
    next(err instanceof AppError ? err : AppError.unauthorized());
  }
}

/** Restricts a route to a fixed set of roles. Use after requireAuth. */
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(AppError.unauthorized());
    if (!roles.includes(req.user.role)) {
      return next(AppError.forbidden(`This action requires one of these roles: ${roles.join(", ")}.`));
    }
    next();
  };
}

/** Populates req.user if a valid token is present, but never rejects. */
async function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) return next();
  try {
    const payload = verifyAccessToken(token);
    const user = await User.findById(payload.sub).select("_id role name status department sessionVersion");
    if (user && user.status !== USER_STATUS.SUSPENDED && sessionCurrent(payload, user)) {
      req.user = { id: String(user._id), role: user.role, name: user.name, department: user.department };
    }
  } catch {
    // Ignore — treated as anonymous.
  }
  next();
}

module.exports = { requireAuth, requireRole, optionalAuth };
