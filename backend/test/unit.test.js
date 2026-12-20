// Unit tests for the rules the system enforces. No database needed.
// Run with:  npm test
process.env.AI_SOLUTION_AUTO = "false";
process.env.GEMINI_API_KEY = "";

const test = require("node:test");
const assert = require("node:assert/strict");

const env = require("../src/config/env");
const routing = require("../src/services/seniorRouting.service");
const law = require("../src/utils/harassmentLaw");
const { builtInCheck } = require("../src/services/objectionCheck.service");
const { _majorityState: majorityState } = require("../src/services/committeeReview.service");
const { _noticeState: noticeState } = require("../src/services/respondent.service");
const auth = require("../src/services/auth.service");
const followUp = require("../src/services/followUp.service");

// ---------------------------------------------------------------------
// The Registrar administers HRS; high-profile cases go to the VC
// ---------------------------------------------------------------------
test("roles: the Registrar is the administrator and there is no Admin role", () => {
  const { ROLES, ALL_ROLES } = require("../src/config/constants");
  assert.equal(ROLES.ADMIN, ROLES.REGISTRAR);
  assert.ok(!ALL_ROLES.includes("Admin"));
  assert.equal(new Set(ALL_ROLES).size, ALL_ROLES.length);
});

test("routing: ordinary and sensitive cases stay with the Registrar", () => {
  const ordinary = { status: "Pending review", priority: "Medium", filedAgainst: { role: "Fellow student" } };
  assert.deepEqual(routing.decideOffices(ordinary, { level: "Standard", score: 1 }), []);
  assert.deepEqual(routing.decideOffices(ordinary, { level: "Sensitive", score: 4 }), []);
  // High priority or an appeal alone doesn't make a case high-profile.
  assert.deepEqual(routing.decideOffices({ ...ordinary, priority: "High" }, { level: "Sensitive", score: 4 }), []);
  assert.deepEqual(routing.decideOffices({ ...ordinary, status: "Appeal in review" }, { level: "Standard", score: 1 }), []);
});

test("routing: high-profile cases go to the Vice Chancellor only", () => {
  const base = { status: "Under investigation", priority: "Medium", filedAgainst: { role: "Fellow student" } };
  const critical = routing.decideOffices(base, { level: "Critical", score: 9 });
  assert.deepEqual(critical.map((d) => d.office), ["Vice Chancellor"]);
  assert.match(critical[0].reason, /Critical/);

  const hod = routing.decideOffices({ ...base, filedAgainst: { role: "HOD" } }, { level: "Standard", score: 2 });
  assert.deepEqual(hod.map((d) => d.office), ["Vice Chancellor"]);
  assert.match(hod[0].reason, /Head of Department/);

  const dean = routing.decideOffices({ ...base, filedAgainst: { role: "Dean of Sciences" } }, { level: "Standard", score: 1 });
  assert.deepEqual(dean.map((d) => d.office), ["Vice Chancellor"]);

  const escalated = routing.decideOffices({ ...base, caseOutcomeCode: "escalate" }, { level: "Standard", score: 1 });
  assert.deepEqual(escalated.map((d) => d.office), ["Vice Chancellor"]);
});

test("routing: a resolved case is never forwarded", () => {
  const resolved = { status: "Resolved", filedAgainst: { role: "HOD" } };
  assert.deepEqual(routing.decideOffices(resolved, { level: "Critical", score: 9 }), []);
});

// ---------------------------------------------------------------------
// Committee composition (HEC §7.2; AJK Act s.3)
// ---------------------------------------------------------------------
const panel = [
  { name: "Dr. A", committeeRole: "Chairperson", designation: "Associate Professor", gender: "Female" },
  { name: "Ms. B", committeeRole: "Member", designation: "Deputy Registrar (Student Affairs)", gender: "Female" },
  { name: "Mr. C", committeeRole: "Member", designation: "Assistant Professor", gender: "Male" },
];
const statusOf = (checks, rx) => checks.find((c) => rx.test(c.rule)).status;

test("composition: a complete panel meets every rule", () => {
  const checks = law.compositionChecks(panel);
  for (const c of checks) assert.equal(c.status, "met", c.rule);
});

test("composition: the woman-member rule uses recorded gender", () => {
  const men = panel.map((m) => ({ ...m, gender: "Male" }));
  assert.equal(statusOf(law.compositionChecks(men), /woman/), "not met");
  const unknown = panel.map((m) => ({ ...m, gender: m.gender === "Female" ? "" : m.gender }));
  assert.equal(statusOf(law.compositionChecks(unknown), /woman/), "confirm");
});

test("composition: too few members, no chair, no senior post", () => {
  const checks = law.compositionChecks([{ name: "X", designation: "Lecturer" }, { name: "Y" }]);
  assert.equal(statusOf(checks, /Three members/), "not met");
  assert.equal(statusOf(checks, /Chairperson/), "not met");
  assert.equal(statusOf(checks, /senior management/), "confirm");
});

test("appeal window: the law allows 30 days and the default matches", () => {
  assert.equal(law.LEGAL_APPEAL_DAYS, 30);
  assert.ok(env.hec.appealDays >= 30, "HEC_APPEAL_DAYS default should be 30");
});

// ---------------------------------------------------------------------
// Reasons for disagreeing with a proposal (built-in check, no AI)
// ---------------------------------------------------------------------
test("objection check: an empty or generic reason is not valid", () => {
  assert.equal(builtInCheck("I disagree").verdict, "not_valid");
  assert.equal(builtInCheck("I don't agree with this").verdict, "not_valid");
});

test("objection check: irrelevant factors are not valid", () => {
  assert.equal(builtInCheck("She waited too long to report it, so the complaint should be dismissed entirely.").verdict, "not_valid");
  assert.equal(builtInCheck("There was a delay in reporting of three months, which makes the account doubtful.").verdict, "not_valid");
});

test("objection check: a reason grounded in the evidence is valid", () => {
  const r = builtInCheck("Witness statement W1 contradicts the timeline in E2: the meeting was on 12 March, not 14 March, so the finding on the second incident is not supported.");
  assert.equal(r.verdict, "valid");
});

// ---------------------------------------------------------------------
// Majority decision (HEC §8.7)
// ---------------------------------------------------------------------
function review(votes, status = "voting") {
  return {
    status,
    members: [
      { user: "u1", name: "Chair", committeeRole: "Chairperson" },
      { user: "u2", name: "Two", committeeRole: "Member" },
      { user: "u3", name: "Three", committeeRole: "Member" },
    ],
    rounds: [{ votes }],
  };
}

test("majority: available when two agree and the dissent was checked", () => {
  const r = review([
    { user: "u1", decision: "agree" },
    { user: "u2", decision: "agree" },
    { user: "u3", decision: "disagree", aiCheck: { status: "not_valid" } },
  ]);
  const chair = majorityState(r, { id: "u1", role: "Committee member" });
  assert.equal(chair.available, true);
  assert.equal(chair.allowed, true);
  assert.equal(chair.needed, 2);
  assert.equal(majorityState(r, { id: "u2", role: "Committee member" }).allowed, false);
  assert.equal(majorityState(r, { id: "x", role: "Registrar" }).allowed, true);
});

test("majority: blocked while a vote is missing, without a majority, or when the dissent was accepted", () => {
  const missing = majorityState(review([{ user: "u1", decision: "agree" }, { user: "u2", decision: "agree" }]), { id: "u1" });
  assert.equal(missing.available, false);
  const minority = majorityState(
    review([
      { user: "u1", decision: "agree" },
      { user: "u2", decision: "disagree", aiCheck: { status: "not_valid" } },
      { user: "u3", decision: "disagree", aiCheck: { status: "not_valid" } },
    ]),
    { id: "u1" }
  );
  assert.equal(minority.available, false);
  const accepted = majorityState(
    review([
      { user: "u1", decision: "agree" },
      { user: "u2", decision: "agree" },
      { user: "u3", decision: "disagree", aiCheck: { status: "valid" } },
    ]),
    { id: "u1" }
  );
  assert.equal(accepted.available, false);
});

// ---------------------------------------------------------------------
// Respondent notice (HEC §8.4)
// ---------------------------------------------------------------------
test("respondent notice: state follows the dates", () => {
  const now = new Date("2026-05-10T12:00:00Z");
  const n = { issuedAt: new Date("2026-05-01"), defenceDueAt: new Date("2026-05-08"), expiresAt: new Date("2026-05-15") };
  assert.equal(noticeState({ ...n, defenceDueAt: new Date("2026-05-12") }, now), "awaiting");
  assert.equal(noticeState({ ...n, defenceDueAt: new Date("2026-05-12"), openedAt: new Date("2026-05-02") }, now), "opened");
  assert.equal(noticeState(n, now), "overdue");
  assert.equal(noticeState({ ...n, expiresAt: new Date("2026-05-09") }, now), "closed");
  assert.equal(noticeState({ ...n, revokedAt: new Date("2026-05-03") }, now), "revoked");
  assert.equal(noticeState({ ...n, defence: { text: "…" } }, now), "received");
});

// ---------------------------------------------------------------------
// Login codes and anonymous follow-up codes
// ---------------------------------------------------------------------
test("login codes: off by default; 'staff' covers the accounts that open case files", () => {
  const saved = env.otp.loginMode;
  try {
    env.otp.loginMode = "off";
    assert.equal(auth.loginNeedsCode("Registrar"), false);
    env.otp.loginMode = "staff";
    for (const role of ["Committee member", "Vice Chancellor", "Registrar"]) assert.equal(auth.loginNeedsCode(role), true, role);
    for (const role of ["Student", "Faculty", "HOD"]) assert.equal(auth.loginNeedsCode(role), false, role);
    env.otp.loginMode = "all";
    assert.equal(auth.loginNeedsCode("Student"), true);
  } finally {
    env.otp.loginMode = saved;
  }
});

test("follow-up codes: readable format, case-insensitive, only the hash is kept", () => {
  const { code, codeHash } = followUp.issue();
  assert.match(code, /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  assert.notEqual(codeHash, code);
  assert.equal(followUp.hashCode(code.toLowerCase().replace(/-/g, " ")), codeHash);
  assert.notEqual(followUp.issue().code, code);
});

// ---------------------------------------------------------------------
// Security helpers
// ---------------------------------------------------------------------
test("uploads: file contents must match the type", () => {
  const { contentMatches } = require("../src/utils/fileSignature");
  assert.equal(contentMatches(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]), "image/jpeg"), true);
  assert.equal(contentMatches(Buffer.from("<html><script>x</script>"), "image/jpeg"), false);
  assert.equal(contentMatches(Buffer.from("%PDF-1.7 ..."), "application/pdf"), true);
  assert.equal(contentMatches(Buffer.from("<!doctype html><p>hi"), "text/plain"), false);
  assert.equal(contentMatches(Buffer.from("Statement: it happened on 12 March."), "text/plain"), true);
  assert.equal(contentMatches(Buffer.alloc(0), "image/png"), false);
  assert.equal(contentMatches(Buffer.from("anything"), "application/x-msdownload"), false);
});

test("production refuses the built-in development secrets", () => {
  const weak = env.productionProblems({ ...env, isProd: true, jwt: { accessSecret: "dev_access_secret_change_me", refreshSecret: "short" }, evidence: { encryptionKey: "dev_evidence_key_change_me" } });
  assert.equal(weak.length, 3);
  const strong = "x".repeat(20) + "Strong-Secret-Value-1234567890";
  const ok = env.productionProblems({ ...env, isProd: true, jwt: { accessSecret: strong, refreshSecret: strong + "2" }, evidence: { encryptionKey: strong + "3" } });
  assert.deepEqual(ok, []);
});

test("one-time codes: keyed hash and constant-time match", () => {
  const otp = require("../src/utils/otp");
  const code = otp.generateOtp();
  assert.match(code, /^\d{6}$/);
  const stored = otp.hashOtp(code);
  assert.notEqual(stored, require("crypto").createHash("sha256").update(code).digest("hex"), "must not be a plain SHA-256");
  assert.equal(otp.otpMatches(code, stored), true);
  assert.equal(otp.otpMatches("000000", stored), code === "000000");
  assert.equal(otp.MAX_OTP_ATTEMPTS, 5);
});
