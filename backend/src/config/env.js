require("dotenv").config();

function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    // Fail fast at boot rather than deep inside a request handler.
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  port: Number(process.env.PORT) || 5000,
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",

  mongoUri: required("MONGO_URI", "mongodb://127.0.0.1:27017/hrs_uok"),

  jwt: {
    accessSecret: required("JWT_ACCESS_SECRET", "dev_access_secret_change_me"),
    refreshSecret: required("JWT_REFRESH_SECRET", "dev_refresh_secret_change_me"),
    accessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || "15m",
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
  },

  hec: {
    investigationDays: Number(process.env.HEC_INVESTIGATION_DAYS) || 30,
    appealDays: Number(process.env.HEC_APPEAL_DAYS) || 30, // HEC Policy (Revised 2025) §11 and AJK Act s.6 allow 30 days
    reminderDays: Number(process.env.HEC_REMINDER_DAYS) || 5,
    minCommitteeMembers: Number(process.env.HEC_MIN_COMMITTEE_MEMBERS) || 3,
  },

  otp: {
    expiresMin: Number(process.env.OTP_EXPIRES_MIN) || 5,
    // Ask for an emailed one-time code at LOGIN too (second factor).
    //   LOGIN_OTP=false (default) — email/registration number + password only;
    //                               the code is used only when creating an account.
    //   LOGIN_OTP=staff           — code required for the accounts that can open
    //                               case files: Registrar, Committee member, Vice
    //                               Chancellor, Registrar. Students/staff filing
    //                               complaints sign in with a password.
    //   LOGIN_OTP=true            — code required for everyone.
    loginMode: process.env.LOGIN_OTP === "true" ? "all" : process.env.LOGIN_OTP === "staff" ? "staff" : "off",
    get onLogin() {
      return this.loginMode === "all";
    },
  },

  // Sign-in protection: after LOGIN_MAX_ATTEMPTS wrong passwords in a row the
  // account is locked for LOGIN_LOCK_MIN minutes (the owner is emailed).
  login: {
    maxAttempts: Number(process.env.LOGIN_MAX_ATTEMPTS) || 5,
    lockMinutes: Number(process.env.LOGIN_LOCK_MIN) || 15,
  },

  // The refresh token is sent as an httpOnly cookie (scripts on the page
  // can't read it). REFRESH_COOKIE_SAMESITE: lax (default — the frontend and
  // API share a site, e.g. localhost:5173 and localhost:5000) or none (they
  // are on different sites; needs HTTPS). REFRESH_TOKEN_IN_BODY=true also
  // returns it in the JSON body, for API clients that don't keep cookies.
  refreshCookie: {
    name: "hrs_rt",
    sameSite: ["strict", "lax", "none"].includes(String(process.env.REFRESH_COOKIE_SAMESITE).toLowerCase())
      ? String(process.env.REFRESH_COOKIE_SAMESITE).toLowerCase()
      : "lax",
    inBody: process.env.REFRESH_TOKEN_IN_BODY === "true",
  },

  // Committee member lists (rosters, "Committee members", case assignment,
  // review panels) show only people who have actually registered or signed
  // in at least once — never unused demo accounts or typed-in names.
  // Set MEMBERS_SIGNED_IN_ONLY=false to list everyone again.
  members: {
    signedInOnly: process.env.MEMBERS_SIGNED_IN_ONLY !== "false",
  },

  // Cases are assigned to committees (case page → Manage this case); the
  // committee's members get them automatically. Giving a case to one person
  // individually is off. INDIVIDUAL_ASSIGNMENT=true turns it back on.
  assignments: {
    individual: process.env.INDIVIDUAL_ASSIGNMENT === "true",
  },

  // Which cases go to the Vice Chancellor. (The Registrar administers HRS
  // and handles every case.)
  // "high-profile" (default): only Critical cases, complaints against an HOD
  // or senior management, and escalations to the Senior Review Panel
  // (supervisor's direction: the VC's schedule is busy). "broad": the
  // earlier, wider VC rules.
  senior: {
    mode: process.env.SENIOR_FORWARDING === "broad" ? "broad" : "high-profile",
  },

  // Optional real email delivery. If SMTP_HOST is unset, the app falls back
  // to printing "[DEV OTP]" lines to the backend console instead — nothing
  // breaks if you never fill these in, but filling them in sends real mail.
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.SMTP_FROM || "HRS-UOK <no-reply@uok.edu.pk>",
  },

  // Email over HTTPS (recommended on Railway Hobby/Trial, which block SMTP
  // ports 25/465/587). When BREVO_API_KEY is set, mail is sent through the
  // Brevo API instead of SMTP. Sender must be verified in Brevo.
  brevo: {
    apiKey: process.env.BREVO_API_KEY || "",
    senderEmail: process.env.BREVO_SENDER_EMAIL || "",
    senderName: process.env.BREVO_SENDER_NAME || "HRS-UOK",
  },

  rateLimit: {
    windowMin: Number(process.env.RATE_LIMIT_WINDOW_MIN) || 15,
    max: Number(process.env.RATE_LIMIT_MAX) || 300,
  },

  // AI (optional) — Google Gemini API. Used by the chatbot and by the AI
  // case-solution agent. With no API key the chatbot keeps working on its
  // built-in answers and case solutions come from the built-in HEC policy
  // rules, so nothing breaks if this is left blank.
  ai: {
    provider: "gemini",
    apiKey: process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || "",
    apiBase: (process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, ""),
    // Chatbot model. An old Claude value left in CHAT_MODEL is ignored.
    model:
      process.env.GEMINI_MODEL ||
      (/^gemini/i.test(process.env.CHAT_MODEL || "") ? process.env.CHAT_MODEL : "") ||
      "gemini-3.5-flash-lite",
    thinkingLevel: process.env.GEMINI_THINKING_LEVEL ?? "low",
    maxTokens: Number(process.env.CHAT_MAX_TOKENS) || 4096,
    timeoutMs: Number(process.env.CHAT_TIMEOUT_MS) || 30000,
    perMinuteLimit: Number(process.env.CHAT_RATE_LIMIT_PER_MIN) || 20,
    // AI case-solution agent (one call per case / revision, so a stronger model).
    solutionModel: process.env.GEMINI_SOLUTION_MODEL || "gemini-3.8-flash",
    solutionThinkingLevel: process.env.GEMINI_SOLUTION_THINKING_LEVEL ?? "medium",
    solutionMaxTokens: Number(process.env.AI_SOLUTION_MAX_TOKENS) || 16384,
    solutionTimeoutMs: Number(process.env.AI_SOLUTION_TIMEOUT_MS) || 90000,
    // Prepare a suggested solution automatically when a complaint is filed.
    autoSolution: process.env.AI_SOLUTION_AUTO !== "false",
    // Send the evidence files themselves (photos, PDFs, documents, audio,
    // video), witness statements and the complainant's replies to Gemini, so
    // the AI decides after examining all of it. false = evidence labels only.
    readEvidence: process.env.AI_READ_EVIDENCE !== "false",
    // Check each "disagree" reason with the AI; valid reasons are added to the decision.
    checkObjections: process.env.AI_CHECK_OBJECTIONS !== "false",
  },

  // Committee review of the AI-suggested solution.
  review: {
    panelSize: Number(process.env.REVIEW_PANEL_SIZE) || 3,
  },

  // Evidence uploads. Files are AES-256-GCM encrypted on disk and are only
  // ever served back through an authenticated API route — never statically.
  evidence: {
    dir: process.env.EVIDENCE_DIR || require("path").join(__dirname, "..", "..", "uploads", "evidence"),
    encryptionKey: process.env.EVIDENCE_ENCRYPTION_KEY || "dev_evidence_key_change_me",
    maxFileMb: Number(process.env.EVIDENCE_MAX_FILE_MB) || 25,
    maxFilesPerUpload: Number(process.env.EVIDENCE_MAX_FILES) || 10,
    maxFilesPerCase: Number(process.env.EVIDENCE_MAX_FILES_PER_CASE) || 20,
    uploadTokenExpiresIn: process.env.EVIDENCE_UPLOAD_TOKEN_EXPIRES_IN || "1h",
  },

  isProd: (process.env.NODE_ENV || "development") === "production",
};

/**
 * Production safety check: the server refuses to start with the built-in
 * development secrets (anyone could forge sign-in tokens or decrypt the
 * evidence with them) or with secrets too short to be safe.
 */
function productionProblems(e = env) {
  if (!e.isProd) return [];
  const problems = [];
  const weak = (v) => !v || /^dev_|change_me/i.test(v) || String(v).length < 32;
  if (weak(e.jwt.accessSecret)) problems.push("JWT_ACCESS_SECRET must be a random value of at least 32 characters");
  if (weak(e.jwt.refreshSecret)) problems.push("JWT_REFRESH_SECRET must be a random value of at least 32 characters");
  if (e.jwt.accessSecret === e.jwt.refreshSecret) problems.push("JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different");
  if (weak(e.evidence.encryptionKey)) problems.push("EVIDENCE_ENCRYPTION_KEY must be a random value of at least 32 characters");
  return problems;
}
env.productionProblems = productionProblems;

if (env.isProd && process.env.ALLOW_UNSAFE_PRODUCTION !== "true") {
  const problems = productionProblems();
  if (problems.length) {
    throw new Error(
      `Refusing to start in production (set ALLOW_UNSAFE_PRODUCTION=true only for a throwaway demo):\n  - ${problems.join("\n  - ")}\n` +
        "Generate secrets with: node -e \"console.log(require('crypto').randomBytes(48).toString('base64url'))\""
    );
  }
}

if (env.isProd && !/^https:\/\//.test(env.clientOrigin)) {
  // eslint-disable-next-line no-console
  console.warn(`[security] CLIENT_ORIGIN is ${env.clientOrigin} — in production the site should be served over https.`);
}

module.exports = env;