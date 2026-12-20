/**
 * Creates or resets the HRS-UOK Registrar account directly, without going
 * through the one-time self-registration slot. Useful for local setup,
 * or for recovering Registrar access if you've lost the password/email.
 *
 * Usage (run from the backend/ folder):
 *   node src/scripts/createAdmin.js --email you@uok.edu.pk --password "Something123!" --name "Your Name"
 *
 * If a Registrar account already exists, this UPDATES it (email/name/password)
 * rather than creating a second one — the app only ever expects one Admin.
 */
require("dotenv").config();
const mongoose = require("mongoose");
const env = require("../config/env");
const User = require("../models/User");
const { ROLES } = require("../config/constants");
const logger = require("../utils/logger");

function parseArgs() {
  const args = {};
  for (let i = 2; i < process.argv.length; i += 1) {
    const arg = process.argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const value = process.argv[i + 1];
      args[key] = value;
      i += 1;
    }
  }
  return args;
}

async function main() {
  const { email, password, name } = parseArgs();

  if (!email || !password) {
    logger.error('Usage: node src/scripts/createAdmin.js --email you@uok.edu.pk --password "Something123!" --name "Your Name"');
    process.exit(1);
  }
  if (!require("../validators/auth.validator").STRONG_PASSWORD.test(password)) {
    logger.error(require("../validators/auth.validator").STRONG_PASSWORD_MSG);
    process.exit(1);
  }

  await mongoose.connect(env.mongoUri);
  await require("../services/roleMigration.service").migrateAdminToRegistrar();

  const passwordHash = await User.hashPassword(password);
  const existingAdmin = await User.findOne({ role: ROLES.ADMIN });

  if (existingAdmin) {
    existingAdmin.email = email.toLowerCase();
    existingAdmin.passwordHash = passwordHash;
    if (name) existingAdmin.name = name;
    existingAdmin.otpHash = undefined;
    existingAdmin.otpExpires = undefined;
    await existingAdmin.save();
    logger.info(`Updated the existing Registrar account (${existingAdmin.id}) to email: ${email}`);
  } else {
    const emailTaken = await User.findOne({ email: email.toLowerCase() });
    if (emailTaken) {
      logger.error(`A non-Registrar account already uses ${email}. Choose a different email, or delete that account first.`);
      process.exit(1);
    }
    const admin = await User.create({
      name: name || "System Administrator",
      email: email.toLowerCase(),
      passwordHash,
      role: ROLES.ADMIN,
      department: "Administration",
    });
    logger.info(`Created a new Registrar account (${admin.id}) with email: ${email}`);
  }

  await mongoose.disconnect();
  logger.info("Done. Log in at /login with this email and password (you'll still get an OTP step).");
}

main().catch((err) => {
  logger.error(`createAdmin failed: ${err.message}`);
  process.exit(1);
});
