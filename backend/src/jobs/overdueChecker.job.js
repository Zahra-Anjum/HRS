const cron = require("node-cron");
const logger = require("../utils/logger");
const complaintService = require("../services/complaint.service");

/**
 * Runs once a day at 00:15:
 *   1. flags complaints past their HEC Sec. 5 deadline as Overdue;
 *   2. emails a reminder to the assigned committee and the Registrar for cases
 *      due within the "reminder" window (Settings → SLA, default 5 days).
 */
function startOverdueChecker() {
  cron.schedule("15 0 * * *", async () => {
    try {
      const count = await complaintService.sweepOverdueComplaints();
      if (count) logger.info(`Overdue sweep: flagged ${count} complaint(s).`);
    } catch (err) {
      logger.error(`Overdue sweep failed: ${err.message}`);
    }
    try {
      const { sent, cases } = await complaintService.sendDeadlineReminders();
      if (cases.length) logger.info(`Deadline reminders: ${sent} email(s) for ${cases.join(", ")}.`);
    } catch (err) {
      logger.error(`Deadline reminders failed: ${err.message}`);
    }
  });
  logger.info("Overdue-complaint scheduler started (daily at 00:15, with deadline reminders).");
}

module.exports = { startOverdueChecker };
