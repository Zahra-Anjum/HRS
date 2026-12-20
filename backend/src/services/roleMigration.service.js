// -----------------------------------------------------------------------
// The Registrar replaces the separate Admin account.
//
// Every account that still has the old "Admin" role becomes a Registrar
// account (same email, same password), so it keeps all administrative
// duties. Runs on startup; does nothing once there are no Admin accounts.
// -----------------------------------------------------------------------

const User = require("../models/User");
const logger = require("../utils/logger");
const { ROLES, LEGACY_ADMIN_ROLE } = require("../config/constants");

async function migrateAdminToRegistrar() {
  try {
    // Straight on the collection: "Admin" is no longer a valid role in the schema.
    const users = await User.collection.updateMany({ role: LEGACY_ADMIN_ROLE }, { $set: { role: ROLES.REGISTRAR } });
    const pending = await require("../models/PendingRegistration").collection.updateMany(
      { role: LEGACY_ADMIN_ROLE },
      { $set: { role: ROLES.REGISTRAR } }
    );
    if (users.modifiedCount || pending.modifiedCount) {
      logger.info(`Roles: ${users.modifiedCount} Admin account(s) are now Registrar accounts — the Registrar administers HRS UOK.`);
    }
    return users.modifiedCount;
  } catch (err) {
    logger.error(`Couldn't move Admin accounts to the Registrar role: ${err.message}`);
    return 0;
  }
}

module.exports = { migrateAdminToRegistrar };
