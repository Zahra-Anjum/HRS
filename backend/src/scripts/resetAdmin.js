/**
 * Deletes any existing Registrar account(s), reopening the one-time "Registrar
 * (first-time setup)" option on the Register page.
 *
 * Usage (run from the backend/ folder):
 *   node src/scripts/resetAdmin.js
 */
require("dotenv").config();
const mongoose = require("mongoose");
const env = require("../config/env");
const User = require("../models/User");
const { ROLES } = require("../config/constants");
const logger = require("../utils/logger");

async function main() {
  await mongoose.connect(env.mongoUri);
  await require("../services/roleMigration.service").migrateAdminToRegistrar();
  const result = await User.deleteMany({ role: ROLES.ADMIN });
  await mongoose.disconnect();
  logger.info(`Removed ${result.deletedCount} Registrar account(s). The Register page will offer "Registrar (first-time setup)" again.`);
}

main().catch((err) => {
  logger.error(`resetAdmin failed: ${err.message}`);
  process.exit(1);
});
