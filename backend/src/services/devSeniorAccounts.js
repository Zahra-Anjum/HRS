// -----------------------------------------------------------------------
// Development convenience: when the backend starts in development mode and
// there is no Vice Chancellor account yet, create one so the VC dashboard
// can be opened straight away:
//
//   vc@uok.edu.pk         / Password123!
//
// (The Registrar is the system administrator. That account comes from the
// seed data or the one-time "Registrar (first-time setup)" on the Register
// page, so it is not created here.)
//
// Never runs when NODE_ENV=production, never touches an account that
// already exists, and can be switched off with DEV_SENIOR_ACCOUNTS=false.
// For a real deployment, the Registrar creates the VC account under Users → Invite.
// -----------------------------------------------------------------------

const env = require("../config/env");
const logger = require("../utils/logger");
const User = require("../models/User");
const { ROLES, USER_STATUS } = require("../config/constants");
const DEV_PASSWORD = process.env.DEV_SENIOR_PASSWORD || "ChangeMe_Dev_Only_1";
const ACCOUNTS = [
  { name: "Vice Chancellor", email: "vc@uok.edu.pk", role: ROLES.VC, department: "Vice Chancellor's Office", designation: "Vice Chancellor" },
];

async function ensureDevSeniorAccounts() {
  if (env.isProd || process.env.DEV_SENIOR_ACCOUNTS === "false") return;
  try {
    for (const a of ACCOUNTS) {
      if (await User.exists({ role: a.role })) continue; // the office already has an account
      if (await User.exists({ email: a.email })) continue; // email used by someone else — leave it alone
      await User.create({ ...a, passwordHash: await User.hashPassword(DEV_PASSWORD), status: USER_STATUS.ACTIVE });
      logger.warn(`[DEV] Created the ${a.role} account: ${a.email} / ${DEV_PASSWORD} (development only — change it, or set DEV_SENIOR_ACCOUNTS=false).`);
    }
  } catch (err) {
    logger.error(`Couldn't create the development VC account: ${err.message}`);
  }
}

module.exports = { ensureDevSeniorAccounts };
