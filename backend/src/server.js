const app = require("./app");
const env = require("./config/env");
const logger = require("./utils/logger");
const { connectDB } = require("./config/db");
const { startOverdueChecker } = require("./jobs/overdueChecker.job");

async function main() {
  await connectDB();
  // The Registrar administers HRS UOK: old "Admin" accounts become Registrar accounts.
  await require("./services/roleMigration.service").migrateAdminToRegistrar();
  startOverdueChecker();

  // Development only: create vc@uok.edu.pk / registrar@uok.edu.pk
  // (Password123!) if those offices have no account yet.
  await require("./services/devSeniorAccounts").ensureDevSeniorAccounts();

  // Forward any existing open case that should already be with the
  // Vice Chancellor / Registrar (quiet, idempotent, runs in the background).
  require("./services/seniorRouting.service").backfillOpenCases();

  const server = app.listen(env.port, () => {
    logger.info(`HRS-UOK API listening on port ${env.port} [${env.nodeEnv}]`);
  });

  const shutdown = (signal) => {
    logger.info(`${signal} received. Shutting down gracefully...`);
    server.close(() => {
      logger.info("HTTP server closed.");
      process.exit(0);
    });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  process.on("unhandledRejection", (err) => {
    logger.error(`Unhandled rejection: ${err.message}`);
    server.close(() => process.exit(1));
  });
}

main().catch((err) => {
  logger.error(`Fatal startup error: ${err.message}`);
  process.exit(1);
});
