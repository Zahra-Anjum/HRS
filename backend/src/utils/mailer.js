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
 * Sends one email through the Brevo HTTPS API. Used when BREVO_API_KEY is set,
 * because hosts such as Railway Hobby/Trial block outbound SMTP ports.
 */
async function sendViaBrevo({ to, subject, text, html }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.brevo.apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: { email: env.brevo.senderEmail, name: env.brevo.senderName },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html || undefined,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Brevo API ${res.status}: ${detail.slice(0, 200)}`);
    }
    return { delivered: true, mode: "brevo" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Sends an email if a provider is configured (Brevo API first, then SMTP);
 * otherwise logs it to the console exactly like the old "[DEV OTP]" lines did,
 * so nothing in local dev breaks for anyone who hasn't set up credentials.
 * @param {{to: string, subject: string, text: string, html?: string}} message
 */
async function sendMail({ to, subject, text, html }) {
  if (env.brevo.apiKey && env.brevo.senderEmail) {
    try {
      return await sendViaBrevo({ to, subject, text, html });
    } catch (err) {
      if (env.isProd) {
        logger.error(`Email send failed (Brevo): to ${maskAddress(to)} — "${subject}": ${err.message}`);
        return { delivered: false, mode: "none", error: err.message };
      }
      logger.error(`Brevo send failed, falling back to console: ${err.message}`);
      logger.info(`[DEV EMAIL — send failed] To: ${to} | Subject: ${subject}\n${text}`);
      return { delivered: false, mode: "console", error: err.message };
    }
  }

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