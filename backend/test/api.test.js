// API tests against a throwaway MongoDB database. Skipped (not failed) when
// MongoDB isn't running. Uses MONGO_TEST_URI, default
// mongodb://127.0.0.1:27017/hrs_uok_test — that database is dropped.
const TEST_URI = process.env.MONGO_TEST_URI || "mongodb://127.0.0.1:27017/hrs_uok_test";
process.env.MONGO_URI = TEST_URI;
process.env.NODE_ENV = "test";
process.env.AI_SOLUTION_AUTO = "false";
process.env.GEMINI_API_KEY = "";
process.env.LOGIN_OTP = "false";
process.env.SMTP_HOST = process.env.SMTP_HOST || "";
process.env.AUTH_RATE_LIMIT_MAX = "1000";
process.env.RATE_LIMIT_MAX = "5000";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

let server;
let base;
let skip = false;

test.before(async () => {
  try {
    await mongoose.connect(TEST_URI, { serverSelectionTimeoutMS: 1500 });
  } catch {
    skip = "MongoDB is not running — API tests skipped.";
    return;
  }
  if (!/test/i.test(mongoose.connection.name)) throw new Error(`Refusing to use database "${mongoose.connection.name}" (name must contain "test").`);
  await mongoose.connection.dropDatabase();
  const User = require("../src/models/User");
  const passwordHash = await User.hashPassword("Password123!");
  await User.create([
    { name: "Test Registrar", email: "registrar@test.uok.edu.pk", role: "Registrar", department: "Registrar Office", passwordHash },
    { name: "Test Student", email: "student@test.uok.edu.pk", role: "Student", regNumber: "UOK-CS-26-001", department: "Computer Science", passwordHash },
  ]);
  const app = require("../src/app");
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}/api`;
});

test.after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (mongoose.connection.readyState === 1) {
    await mongoose.connection.dropDatabase().catch(() => {});
    await mongoose.disconnect();
  }
});

async function call(path, { method = "GET", token, body, cookie } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(`${base}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => null);
  return { status: res.status, json, cookie: res.headers.get("set-cookie") || "" };
}

async function login(identifier) {
  const r = await call("/auth/login", { method: "POST", body: { identifier, password: "Password123!" } });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r;
}

test("login keeps the refresh token in an httpOnly cookie", async (t) => {
  if (skip) return t.skip(skip);
  const r = await login("student@test.uok.edu.pk");
  assert.ok(r.json.data.accessToken);
  assert.equal(r.json.data.refreshToken, undefined, "refresh token must not be in the JSON body");
  assert.match(r.cookie, /hrs_rt=/);
  assert.match(r.cookie, /HttpOnly/i);
  assert.match(r.cookie, /Path=\/api\/auth/);

  const cookie = r.cookie.split(";")[0];
  const refreshed = await call("/auth/refresh", { method: "POST", cookie });
  assert.equal(refreshed.status, 200);
  assert.ok(refreshed.json.data.accessToken);

  const noCookie = await call("/auth/refresh", { method: "POST" });
  assert.equal(noCookie.status, 401);
});

test("sign out of all devices ends older sessions", async (t) => {
  if (skip) return t.skip(skip);
  const first = await login("student@test.uok.edu.pk");
  const second = await login("student@test.uok.edu.pk");
  const out = await call("/auth/sign-out-all", { method: "POST", token: second.json.data.accessToken });
  assert.equal(out.status, 200);
  assert.equal((await call("/auth/me", { token: first.json.data.accessToken })).status, 401);
  assert.equal((await call("/auth/me", { token: out.json.data.accessToken })).status, 200);
});

test("anonymous report: follow-up code works, wrong code doesn't", async (t) => {
  if (skip) return t.skip(skip);
  const { json } = await login("student@test.uok.edu.pk");
  const filed = await call("/complaints", {
    method: "POST",
    token: json.data.accessToken,
    body: {
      category: "Verbal harassment",
      department: "Computer Science",
      description: "API test: repeated inappropriate remarks in class over several weeks.",
      anonymous: true,
      filedAgainst: { role: "Fellow student" },
    },
  });
  assert.equal(filed.status, 201, JSON.stringify(filed.json));
  const { id: caseId, followUpCode, filedBy } = filed.json.data;
  assert.match(followUpCode, /^\w{4}-\w{4}-\w{4}$/);
  assert.equal(filedBy.name, null);

  const ok = await call("/follow-up", { method: "POST", body: { caseId, code: followUpCode } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json.data.report.caseId, caseId);
  assert.deepEqual(ok.json.data.messages, []);

  const wrong = await call("/follow-up", { method: "POST", body: { caseId, code: "AAAA-BBBB-CCCC" } });
  assert.equal(wrong.status, 404);

  // The code never comes back from the API, and nothing else identifies the reporter.
  const admin = await login("registrar@test.uok.edu.pk");
  const view = await call(`/complaints/${caseId}`, { token: admin.json.data.accessToken });
  assert.equal(view.status, 200);
  assert.equal(view.json.data.followUpCode, undefined);
  assert.equal(view.json.data.followUp?.codeHash, undefined);
});

test("old Admin accounts become Registrar accounts", async (t) => {
  if (skip) return t.skip(skip);
  const User = require("../src/models/User");
  await User.collection.insertOne({ name: "Old Admin", email: "old.admin@test.uok.edu.pk", role: "Admin", department: "Administration", passwordHash: "x", status: "Active" });
  await require("../src/services/roleMigration.service").migrateAdminToRegistrar();
  const moved = await User.findOne({ email: "old.admin@test.uok.edu.pk" }).lean();
  assert.equal(moved.role, "Registrar");
  assert.equal(await User.countDocuments({ role: "Admin" }), 0);
  await User.deleteOne({ _id: moved._id });
});

test("the Registrar does the administrator's work", async (t) => {
  if (skip) return t.skip(skip);
  const reg = await login("registrar@test.uok.edu.pk");
  const token = reg.json.data.accessToken;
  assert.equal(reg.json.data.user.role, "Registrar");
  assert.equal((await call("/users", { token })).status, 200);
  assert.equal((await call("/settings", { token })).status, 200);
  assert.equal((await call("/committees", { token })).status, 200);
  const student = await login("student@test.uok.edu.pk");
  assert.equal((await call("/users", { token: student.json.data.accessToken })).status, 403);
  // Self-registering as the old "Admin" role is refused.
  const bad = await call("/auth/register", { method: "POST", body: { name: "X", email: "x@uok.edu.pk", password: "Password123!", role: "Admin" } });
  assert.equal(bad.status, 400);
});

test("an ordinary case is not forwarded to the Vice Chancellor", async (t) => {
  if (skip) return t.skip(skip);
  const SeniorReferral = require("../src/models/SeniorReferral");
  const active = await SeniorReferral.countDocuments({ retiredAt: { $exists: false } });
  assert.equal(active, 0);
});

test("account deletion: request, then the Registrar anonymises it", async (t) => {
  if (skip) return t.skip(skip);
  const student = await login("student@test.uok.edu.pk");
  const token = student.json.data.accessToken;
  const asked = await call("/users/me/deletion", { method: "POST", token, body: { reason: "Graduated" } });
  assert.equal(asked.status, 200);
  assert.equal(asked.json.data.requested, true);

  const admin = await login("registrar@test.uok.edu.pk");
  const list = await call("/users?search=student@test", { token: admin.json.data.accessToken });
  const id = list.json.data[0].id;
  const done = await call(`/users/${id}/anonymise`, { method: "POST", token: admin.json.data.accessToken });
  assert.equal(done.status, 200, JSON.stringify(done.json));
  assert.match(done.json.data.name, /^Deleted user/);
  assert.equal(done.json.data.status, "Suspended");

  assert.notEqual((await call("/auth/me", { token })).status, 200);
  const relogin = await call("/auth/login", { method: "POST", body: { identifier: "student@test.uok.edu.pk", password: "Password123!" } });
  assert.equal(relogin.status, 401);
});

// ---------------------------------------------------------------------
// Security: access control, sign-in protection, uploads
// ---------------------------------------------------------------------

async function makeUser(fields) {
  const User = require("../src/models/User");
  const passwordHash = await User.hashPassword("Password123!");
  return User.create({ passwordHash, department: "Computer Science", ...fields });
}

async function fileCase(token, extra = {}) {
  const r = await call("/complaints", {
    method: "POST",
    token,
    body: {
      category: "Verbal harassment",
      department: "Computer Science",
      description: "Security test: repeated inappropriate remarks in class over several weeks.",
      filedAgainst: { role: "Faculty member" },
      ...extra,
    },
  });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return r.json.data.id;
}

test("a committee member only sees and changes their own committee's cases", async (t) => {
  if (skip) return t.skip(skip);
  const Committee = require("../src/models/Committee");
  const Complaint = require("../src/models/Complaint");
  const inside = await makeUser({ name: "Member Inside", email: "inside@committee.uok.edu.pk", role: "Committee member" });
  await makeUser({ name: "Member Outside", email: "outside@committee.uok.edu.pk", role: "Committee member" });
  await Committee.collection.insertOne({ name: "Test Committee A", scope: "CS", chair: "Member Inside", members: [{ name: "Member Inside", role: "Chairperson", user: inside._id }] });

  const filer = await makeUser({ name: "Filer One", email: "filer1@uok.edu.pk", role: "Student", regNumber: "UOK-CS-26-101" });
  const filerLogin = await login(filer.email);
  const caseId = await fileCase(filerLogin.json.data.accessToken);
  await Complaint.updateOne({ caseId }, { $set: { committee: "Test Committee A", status: "Under investigation" } });

  const insideTok = (await login("inside@committee.uok.edu.pk")).json.data.accessToken;
  const outsideTok = (await login("outside@committee.uok.edu.pk")).json.data.accessToken;

  assert.equal((await call(`/complaints/${caseId}`, { token: insideTok })).status, 200);
  assert.equal((await call(`/complaints/${caseId}`, { token: outsideTok })).status, 403);
  const list = await call("/complaints", { token: outsideTok });
  assert.ok(!list.json.data.some((c) => c.id === caseId), "another committee's case must not be listed");
  assert.equal((await call(`/complaints/${caseId}`, { method: "PATCH", token: outsideTok, body: { priority: "Low" } })).status, 403);
  assert.equal((await call(`/complaints/${caseId}/timeline`, { method: "POST", token: outsideTok, body: { note: "A note from a member of another committee." } })).status, 403);
  assert.equal((await call(`/complaints/${caseId}/documents/summary`, { token: outsideTok })).status, 403);
  assert.equal((await call(`/committees/me/cases/${caseId}`, { method: "PATCH", token: outsideTok, body: { outcome: "upheld", note: "Recording an outcome on another committee's case." } })).status, 403);
  // Even the case's own committee can't move it to another committee.
  assert.equal((await call(`/complaints/${caseId}`, { method: "PATCH", token: insideTok, body: { committee: "Unassigned" } })).status, 403);
});

test("an HOD never sees who complained, and never a case against an HOD", async (t) => {
  if (skip) return t.skip(skip);
  await makeUser({ name: "Test HOD", email: "hod@hod.uok.edu.pk", role: "HOD" });
  const filer = await makeUser({ name: "Filer Two", email: "filer2@uok.edu.pk", role: "Student", regNumber: "UOK-CS-26-102" });
  const tok = (await login(filer.email)).json.data.accessToken;
  const ordinary = await fileCase(tok);
  const againstHod = await fileCase(tok, { filedAgainst: { role: "HOD" } });
  const hodTok = (await login("hod@hod.uok.edu.pk")).json.data.accessToken;

  const seen = await call(`/complaints/${ordinary}`, { token: hodTok });
  assert.equal(seen.status, 200);
  assert.equal(seen.json.data.filedBy.name, null);
  assert.match(seen.json.data.description, /Withheld/);
  assert.equal((await call(`/complaints/${againstHod}`, { token: hodTok })).status, 403);
  const list = await call("/complaints", { token: hodTok });
  assert.ok(!list.json.data.some((c) => c.id === againstHod));
  // ...and can't move to another department through their profile.
  assert.equal((await call("/users/me", { method: "PATCH", token: hodTok, body: { department: "Physics" } })).status, 400);
});

test("only the complainant or respondent can appeal", async (t) => {
  if (skip) return t.skip(skip);
  const Complaint = require("../src/models/Complaint");
  const filer = await makeUser({ name: "Filer Three", email: "filer3@uok.edu.pk", role: "Student", regNumber: "UOK-CS-26-103" });
  const stranger = await makeUser({ name: "Stranger", email: "stranger@uok.edu.pk", role: "Student", regNumber: "UOK-CS-26-104" });
  const caseId = await fileCase((await login(filer.email)).json.data.accessToken);
  await Complaint.updateOne({ caseId }, { $set: { status: "Resolved", decisionDate: new Date(), outcome: "Upheld" } });
  const strangerTok = (await login(stranger.email)).json.data.accessToken;
  assert.equal((await call(`/complaints/${caseId}/appeal`, { method: "POST", token: strangerTok, body: { reason: "I disagree with this." } })).status, 403);
  const own = await call(`/complaints/${caseId}/appeal`, { method: "POST", token: (await login(filer.email)).json.data.accessToken, body: { reason: "New evidence has come to light." } });
  assert.equal(own.status, 200, JSON.stringify(own.json));
});

test("sign-in locks after repeated wrong passwords", async (t) => {
  if (skip) return t.skip(skip);
  await makeUser({ name: "Lock Test", email: "lock@uok.edu.pk", role: "Student", regNumber: "UOK-CS-26-105" });
  for (let i = 0; i < 5; i += 1) {
    const r = await call("/auth/login", { method: "POST", body: { identifier: "lock@uok.edu.pk", password: "Wrong-pass1!" } });
    assert.equal(r.status, 401);
  }
  const locked = await call("/auth/login", { method: "POST", body: { identifier: "lock@uok.edu.pk", password: "Password123!" } });
  assert.equal(locked.status, 429);
  assert.match(locked.json.message, /locked/i);
  // A missing account gives the same answer as a wrong password.
  const missing = await call("/auth/login", { method: "POST", body: { identifier: "nobody@uok.edu.pk", password: "Password123!" } });
  assert.equal(missing.status, 401);
  assert.equal(missing.json.message, "Invalid credentials.");
});

test("a reset code is cancelled after five wrong guesses", async (t) => {
  if (skip) return t.skip(skip);
  const User = require("../src/models/User");
  await makeUser({ name: "Reset Test", email: "reset@uok.edu.pk", role: "Student", regNumber: "UOK-CS-26-106" });
  assert.equal((await call("/auth/password-reset", { method: "POST", body: { email: "reset@uok.edu.pk" } })).status, 200);
  for (let i = 0; i < 5; i += 1) {
    const r = await call("/auth/password-reset/confirm", { method: "POST", body: { email: "reset@uok.edu.pk", otp: "000000", newPassword: "NewPass123!" } });
    assert.equal(r.status, 400);
  }
  const u = await User.findOne({ email: "reset@uok.edu.pk" }).select("+otpHash").lean();
  assert.equal(u.otpHash, undefined, "the code must be cancelled");
});

test("weak passwords and email changes are refused by the server", async (t) => {
  if (skip) return t.skip(skip);
  const weak = await call("/auth/register", {
    method: "POST",
    body: { name: "Weak", email: "weak@uok.edu.pk", password: "password", role: "Student", regNumber: "UOK-CS-26-107", department: "Computer Science" },
  });
  assert.equal(weak.status, 400);
  const u = await makeUser({ name: "Profile Test", email: "profile@uok.edu.pk", role: "Student", regNumber: "UOK-CS-26-108" });
  const tok = (await login(u.email)).json.data.accessToken;
  assert.equal((await call("/users/me", { method: "PATCH", token: tok, body: { email: "attacker@example.com" } })).status, 400);
  assert.equal((await call("/users/me", { method: "PATCH", token: tok, body: { email: "profile@uok.edu.pk", phone: "0300-0000000" } })).status, 200);
});

test("an upload whose contents don't match its type is refused", async (t) => {
  if (skip) return t.skip(skip);
  const u = await makeUser({ name: "Upload Test", email: "upload@uok.edu.pk", role: "Student", regNumber: "UOK-CS-26-109" });
  const tok = (await login(u.email)).json.data.accessToken;
  const caseId = await fileCase(tok);
  const send = async (bytes, name, type) => {
    const form = new FormData();
    form.append("files", new Blob([bytes], { type }), name);
    const res = await fetch(`${base}/complaints/${caseId}/evidence`, { method: "POST", headers: { Authorization: `Bearer ${tok}` }, body: form });
    return res.status;
  };
  assert.equal(await send(Buffer.from("<html><script>alert(1)</script></html>"), "photo.png", "image/png"), 400);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);
  assert.equal(await send(png, "photo.png", "image/png"), 201);
});
