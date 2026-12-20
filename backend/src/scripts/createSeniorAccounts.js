/**
 * Creates (or resets the password of) the Vice Chancellor and Registrar
 * accounts — nothing else in the database is touched.
 *
 * Usage (from the project folder):
 *   npm run create-senior --prefix backend
 *   npm run create-senior --prefix backend -- --password "YourPass123!"
 *
 * Defaults: vc@uok.edu.pk and registrar@uok.edu.pk, password Password123!
 * Optional: --vc-email, --registrar-email, --password
 */
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", "..", ".env") });
const mongoose = require("mongoose");
const env = require("../config/env");
const User = require("../models/User");
const { ROLES, USER_STATUS } = require("../config/constants");

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

async function main() {
  if (!ROLES.VC || !ROLES.REGISTRAR) {
    console.error(
      "\nThis is the OLD project code — it has no Vice Chancellor / Registrar roles.\n" +
        "Run this from the new project folder (the one from hrs-uok-fullstack-ai-evidence-vc-registrar.zip).\n"
    );
    process.exit(1);
  }
const password = arg("password", process.env.SEED_PASSWORD || "ChangeMe_Demo_1");
  if (password.length < 8) {
    console.error("The password must be at least 8 characters.");
    process.exit(1);
  }
  const accounts = [
    { name: "Vice Chancellor", email: arg("vc-email", "vc@uok.edu.pk"), role: ROLES.VC, department: "Vice Chancellor's Office", designation: "Vice Chancellor" },
    { name: "Registrar", email: arg("registrar-email", "registrar@uok.edu.pk"), role: ROLES.REGISTRAR, department: "Registrar Office", designation: "Registrar" },
  ];

  await mongoose.connect(env.mongoUri);
  const passwordHash = await User.hashPassword(password);

  console.log(`\nDatabase: ${mongoose.connection.name} (${env.mongoUri.replace(/\/\/[^@]*@/, "//***@")})`);
  for (const a of accounts) {
    const email = a.email.toLowerCase();
    const existing = await User.findOne({ email }).select("role").lean();
    if (existing && ![ROLES.VC, ROLES.REGISTRAR].includes(existing.role)) {
      console.log(`Skipped ${email}: it already belongs to a "${existing.role}" account.`);
      continue;
    }
    await User.findOneAndUpdate(
      { email },
      { $set: { ...a, email, passwordHash, status: USER_STATUS.ACTIVE } },
      { upsert: true, setDefaultsOnInsert: true, runValidators: true }
    );
    console.log(`${existing ? "Password reset" : "Created"}: ${email}  (${a.role})`);
  }
  console.log(`Password: ${password}\n`);

  // Forward the open cases that should already be with these offices.
  await require("../services/seniorRouting.service").backfillOpenCases();

  await mongoose.disconnect();
  console.log("Done. Sign in at http://localhost:5173/login — the 6-digit code appears in the backend terminal.\n");
  process.exit(0);
}

main().catch((err) => {
  console.error(`Failed: ${err.message}`);
  process.exit(1);
});
