const jwt = require("jsonwebtoken");
const env = require("../config/env");

function signAccessToken(user) {
  return jwt.sign(
    { sub: String(user._id), role: user.role, name: user.name, sv: user.sessionVersion || 0 },
    env.jwt.accessSecret,
    { expiresIn: env.jwt.accessExpiresIn }
  );
}

function signRefreshToken(user) {
  return jwt.sign({ sub: String(user._id), type: "refresh", sv: user.sessionVersion || 0 }, env.jwt.refreshSecret, {
    expiresIn: env.jwt.refreshExpiresIn,
  });
}

function verifyAccessToken(token) {
  return jwt.verify(token, env.jwt.accessSecret, { algorithms: ["HS256"] });
}

function verifyRefreshToken(token) {
  return jwt.verify(token, env.jwt.refreshSecret, { algorithms: ["HS256"] });
}

/** A token issued before "Sign out of all devices" (or deletion) no longer counts. */
function sessionCurrent(payload, user) {
  return (payload?.sv || 0) === (user?.sessionVersion || 0);
}

module.exports = { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken, sessionCurrent };
