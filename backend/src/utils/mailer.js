const env = require("../config/env");
const logger = require("./logger");

let transporter = null;
let attemptedInit = false;

/**
 * Lazily creates the SMTP transporter the first time it's needed, so a dev
 * environment with no SMTP_* variables never even loads nodemailer's
 * connection logic. Returns null if SMTP isn't configured.
 */
function getTransporter() {
  if (attemptedInit) return transporter;
  attemptedInit = true;

  if (!env.smtp.host) {
    return null;
  }

  // Required only when SMTP is actually configured, so `npm install`
  // without it never fails and the dev-console fallback keeps working.
  const nodemailer = require("nodemailer");
  transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    // A local dev catcher (MailDev, Mailhog, etc.) needs no auth at all —
    // only attach credentials when both were actually supplied, otherwise
    // nodemailer's AUTH LOGIN handshake fails against a server that never
    // asked for one.
    auth: env.smtp.user && env.smtp.pass ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
  });
  return transporter;
}

/**
 * Sends an email if SMTP is configured; otherwise logs it to the console
 * exactly like the old "[DEV OTP]" lines did, so nothing in local dev
 * breaks for anyone who hasn't set up real SMTP credentials.
 * @param {{to: string, subject: string, text: string, html?: string}} message
 */
async function sendMail({ to, subject, text, html }) {
  const mailer = getTransporter();

  if (!mailer) {
    // In production an email body can hold a sign-in code: never write it to the logs.
    if (env.isProd) {
      logger.error(`Email not sent (SMTP is not configured): to ${maskAddress(to)} — "${subject}"`);
      return { delivered: false, mode: "none" };
    }
    logger.info(`[DEV EMAIL — no SMTP configured] To: ${to} | Subject: ${subject}\n${text}`);
    return { delivered: false, mode: "console" };
  }

  try {
    await mailer.sendMail({ from: env.smtp.from, to, subject, text, html: html || undefined });
    return { delivered: true, mode: "smtp" };
  } catch (err) {
    // Never let a broken mail server take down a request — fall back to
    // logging so the OTP is still recoverable during testing.
    if (env.isProd) {
      logger.error(`Email send failed: to ${maskAddress(to)} — "${subject}": ${err.message}`);
      return { delivered: false, mode: "none", error: err.message };
    }
    logger.error(`Email send failed, falling back to console: ${err.message}`);
    logger.info(`[DEV EMAIL — send failed] To: ${to} | Subject: ${subject}\n${text}`);
    return { delivered: false, mode: "console", error: err.message };
  }
}

/** "ayesha.raza@uok.edu.pk" → "ay***@uok.edu.pk" (for production logs). */
function maskAddress(address) {
  const [local, domain] = String(address || "").split("@");
  return domain ? `${local.slice(0, 2)}***@${domain}` : "***";
}

module.exports = { sendMail, maskAddress };
