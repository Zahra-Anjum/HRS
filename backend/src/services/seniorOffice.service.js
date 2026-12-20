// -----------------------------------------------------------------------
// Vice Chancellor & Registrar: dashboards, forwarded cases, acknowledgement
// and remarks. (Forwarding itself lives in seniorRouting.service.js.)
//
// Access rule: an office sees full details only for cases forwarded to it.
// Everything university-wide is shown as counts, plus — for the Registrar,
// who chases deadlines and committee assignment — bare case references
// with department, committee and days left (no description, no names).
// -----------------------------------------------------------------------

const Complaint = require("../models/Complaint");
const SeniorReferral = require("../models/SeniorReferral");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const env = require("../config/env");
const logger = require("../utils/logger");
const audit = require("./audit.service");
const hecPolicy = require("../utils/hecPolicy");
const { sendMail } = require("../utils/mailer");
const routing = require("./seniorRouting.service");
const { ROLES, COMPLAINT_STATUS, UNASSIGNED_COMMITTEE, USER_STATUS } = require("../config/constants");

const { OFFICES, OFFICE_FOR_ROLE, OFFICE_LABEL, LEVEL_RANK } = routing;
const DAY_MS = 24 * 60 * 60 * 1000;
const DUE_SOON_DAYS = 7;
const OPEN_ACTIVE = [COMPLAINT_STATUS.PENDING_REVIEW, COMPLAINT_STATUS.UNDER_INVESTIGATION];

function officeOf(user) {
  const office = OFFICE_FOR_ROLE[user?.role];
  if (!office) throw AppError.forbidden("Only the Vice Chancellor's and Registrar's offices can use this.");
  return office;
}

const daysLeft = (deadline, now) => Math.ceil((new Date(deadline).getTime() - now.getTime()) / DAY_MS);
const isOpen = (c) => c.status !== COMPLAINT_STATUS.RESOLVED;
const isPastDeadline = (c, now) =>
  c.status === COMPLAINT_STATUS.OVERDUE || (OPEN_ACTIVE.includes(c.status) && new Date(c.deadline).getTime() < now.getTime());
const isSeniorRespondent = (c) => /hod|head of department|faculty|lecturer|professor/i.test(c?.filedAgainst?.role || "");

/** Compact case card used by every list on the dashboards. */
function summarize(c, referral, now) {
  const latest = referral?.triggers?.[referral.triggers.length - 1];
  return {
    id: c.caseId,
    category: c.category,
    department: c.department,
    respondentRole: c.filedAgainst?.role || "—",
    status: c.status,
    priority: c.priority,
    committee: c.committee,
    dateFiled: c.dateFiled,
    deadline: c.deadline,
    daysLeft: c.status === COMPLAINT_STATUS.RESOLVED ? null : daysLeft(c.deadline, now),
    pastDeadline: isPastDeadline(c, now),
    anonymous: Boolean(c.filedBy?.anonymous),
    appealFiled: Boolean(c.appeal?.filed),
    ...(referral
      ? {
          office: referral.office,
          level: referral.sensitivityLevel,
          score: referral.sensitivityScore,
          reasons: referral.sensitivityReasons,
          forwardReason: referral.reason,
          forwardedAt: referral.forwardedAt,
          lastForwardedAt: referral.lastForwardedAt,
          latestTrigger: latest ? { type: latest.type, reason: latest.reason, date: latest.date } : null,
          acknowledged: Boolean(referral.acknowledgedAt),
          acknowledgedAt: referral.acknowledgedAt || null,
          acknowledgedByName: referral.acknowledgedByName || null,
          remarksCount: (referral.remarks || []).length,
        }
      : {}),
  };
}

/** Most serious first, then nearest deadline. */
function bySeriousness(a, b) {
  const lv = (LEVEL_RANK[b.level] ?? -1) - (LEVEL_RANK[a.level] ?? -1);
  if (lv) return lv;
  const ad = a.daysLeft ?? Infinity;
  const bd = b.daysLeft ?? Infinity;
  return ad - bd;
}

/** All referrals for an office, joined with their complaints. */
async function loadOfficeCases(office, now) {
  const referrals = await SeniorReferral.find({ office, retiredAt: { $exists: false } }).lean();
  if (!referrals.length) return [];
  const complaints = await Complaint.find({ _id: { $in: referrals.map((r) => r.complaint) } }).lean();
  const byId = new Map(complaints.map((c) => [String(c._id), c]));
  return referrals
    .map((r) => {
      const c = byId.get(String(r.complaint));
      return c ? summarize(c, r, now) : null;
    })
    .filter(Boolean);
}

const monthKey = (d) => new Date(d).toISOString().slice(0, 7);

/** University-wide figures shared by both dashboards (counts only). */
async function universityFigures(now) {
  const all = await Complaint.find({})
    .select("caseId category department filedAgainst priority description status committee dateFiled deadline decisionDate updatedAt caseOutcomeCode appeal filedBy.anonymous")
    .lean();

  const open = all.filter(isOpen);
  const resolved = all.filter((c) => c.status === COMPLAINT_STATUS.RESOLVED);
  const overdue = open.filter((c) => isPastDeadline(c, now));
  const dueSoon = open.filter((c) => OPEN_ACTIVE.includes(c.status) && !isPastDeadline(c, now) && daysLeft(c.deadline, now) <= DUE_SOON_DAYS);
  const unassigned = open.filter((c) => !c.committee || c.committee === UNASSIGNED_COMMITTEE);
  const appeals = all.filter((c) => c.status === COMPLAINT_STATUS.APPEAL_IN_REVIEW);

  const decided = resolved.map((c) => ({ c, decided: c.decisionDate || c.updatedAt }));
  const onTime = decided.filter(({ c, decided: d }) => new Date(d).getTime() <= new Date(c.deadline).getTime()).length;
  const resolutionDays = decided.map(({ c, decided: d }) => hecPolicy.daysBetween(c.dateFiled, d));
  const avgResolutionDays = resolutionDays.length ? Math.round(resolutionDays.reduce((a, b) => a + b, 0) / resolutionDays.length) : 0;
  const compliancePct = decided.length ? Math.round((onTime / decided.length) * 100) : null;

  // Sensitivity of every open case (aggregated — no case details leave here).
  const assessed = open.map((c) => ({ c, s: routing.assessSensitivity(c) }));
  const sensitivityMix = ["Critical", "Sensitive", "Standard"].map((level) => ({
    label: level,
    count: assessed.filter((x) => x.s.level === level).length,
  }));

  const deptMap = new Map();
  for (const c of all) {
    const d = deptMap.get(c.department) || { department: c.department, total: 0, open: 0, overdue: 0, resolved: 0, critical: 0, sensitive: 0 };
    d.total += 1;
    if (c.status === COMPLAINT_STATUS.RESOLVED) d.resolved += 1;
    deptMap.set(c.department, d);
  }
  for (const { c, s } of assessed) {
    const d = deptMap.get(c.department);
    d.open += 1;
    if (isPastDeadline(c, now)) d.overdue += 1;
    if (s.level === "Critical") d.critical += 1;
    if (s.level === "Sensitive") d.sensitive += 1;
  }
  const departments = [...deptMap.values()];

  const catMap = new Map();
  for (const c of open) catMap.set(c.category, (catMap.get(c.category) || 0) + 1);
  const categoryBreakdown = [...catMap.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);

  const months = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    months.push(d.toISOString().slice(0, 7));
  }
  const monthlyTrend = months.map((m) => ({
    month: m,
    filed: all.filter((c) => monthKey(c.dateFiled) === m).length,
    resolved: decided.filter(({ decided: d }) => d && monthKey(d) === m).length,
  }));

  const committeeMap = new Map();
  for (const c of open) {
    const name = !c.committee || c.committee === UNASSIGNED_COMMITTEE ? UNASSIGNED_COMMITTEE : c.committee;
    const w = committeeMap.get(name) || { committee: name, open: 0, overdue: 0, dueSoon: 0, ageSum: 0 };
    w.open += 1;
    if (isPastDeadline(c, now)) w.overdue += 1;
    if (dueSoon.includes(c)) w.dueSoon += 1;
    w.ageSum += Math.max(0, hecPolicy.daysBetween(c.dateFiled, now));
    committeeMap.set(name, w);
  }
  const committeeWorkload = [...committeeMap.values()]
    .map(({ ageSum, ...w }) => ({ ...w, avgAgeDays: w.open ? Math.round(ageSum / w.open) : 0 }))
    .sort((a, b) => b.overdue - a.overdue || b.open - a.open);

  return {
    all,
    open,
    overdue,
    dueSoon,
    unassigned,
    appeals,
    snapshot: {
      total: all.length,
      open: open.length,
      overdue: overdue.length,
      resolved: resolved.length,
      pendingTriage: open.filter((c) => c.status === COMPLAINT_STATUS.PENDING_REVIEW).length,
      appeals: appeals.length,
      againstSeniorStaff: open.filter(isSeniorRespondent).length,
      avgResolutionDays,
      compliancePct,
      decidedOnTime: onTime,
      decidedTotal: decided.length,
    },
    sensitivityMix,
    departments,
    categoryBreakdown,
    monthlyTrend,
    committeeWorkload,
  };
}

/** Bare reference row — for cases the office can see exist but not open. */
function bareRow(c, now, forwardedIds) {
  return {
    id: c.caseId,
    department: c.department,
    category: c.category,
    committee: c.committee,
    status: c.status,
    daysLeft: daysLeft(c.deadline, now),
    daysWaiting: Math.max(0, hecPolicy.daysBetween(c.dateFiled, now)),
    forwarded: forwardedIds.has(c.caseId),
  };
}

async function getDashboard(user) {
  const office = officeOf(user);
  const now = new Date();
  const [cases, uni] = await Promise.all([loadOfficeCases(office, now), universityFigures(now)]);

  const openCases = cases.filter((c) => c.status !== COMPLAINT_STATUS.RESOLVED).sort(bySeriousness);
  const attention = openCases.filter((c) => !c.acknowledged);
  const forwardedIds = new Set(cases.map((c) => c.id));
  const s = uni.snapshot;

  const common = {
    office,
    officeLabel: OFFICE_LABEL[office],
    generatedAt: now,
    attention: attention.slice(0, 8),
    attentionTotal: attention.length,
    forwardedOpen: openCases.slice(0, 10),
    forwardedOpenTotal: openCases.length,
    snapshot: s,
    sensitivityMix: uni.sensitivityMix,
    categoryBreakdown: uni.categoryBreakdown,
    monthlyTrend: uni.monthlyTrend,
    rules: routing.routingRules(),
  };

  if (office === OFFICES.VC) {
    const critical = openCases.filter((c) => c.level === "Critical");
    const vcOverdue = openCases.filter((c) => c.pastDeadline);
    return {
      ...common,
      stats: [
        { key: "attention", label: "Awaiting your review", value: attention.length, tone: attention.length ? "red" : "ink", hint: "Forwarded to you, not yet acknowledged" },
        { key: "critical", label: "Critical cases open", value: critical.length, tone: critical.length ? "red" : "ink", hint: "With your office" },
        { key: "appeals", label: "Appeals in review", value: s.appeals, tone: s.appeals ? "gold" : "ink", hint: "University-wide" },
        { key: "overdue", label: "Overdue — with your office", value: vcOverdue.length, tone: vcOverdue.length ? "red" : "ink", hint: "Past the HEC deadline" },
        { key: "senior", label: "Against senior staff", value: s.againstSeniorStaff, tone: "ink", hint: "Open cases with HOD / faculty respondents" },
        {
          key: "compliance",
          label: "Decided within deadline",
          value: s.compliancePct === null ? "—" : `${s.compliancePct}%`,
          tone: s.compliancePct !== null && s.compliancePct < 70 ? "red" : "ink",
          hint: s.decidedTotal ? `${s.decidedOnTime} of ${s.decidedTotal} decisions` : "No decisions yet",
        },
      ],
      appeals: openCases.filter((c) => c.status === COMPLAINT_STATUS.APPEAL_IN_REVIEW || c.appealFiled),
      departmentHotspots: uni.departments
        .filter((d) => d.open > 0)
        .sort((a, b) => b.critical * 3 + b.sensitive * 2 + b.overdue * 2 + b.open - (a.critical * 3 + a.sensitive * 2 + a.overdue * 2 + a.open))
        .slice(0, 6),
    };
  }

  // Registrar
  const oldestUnassigned = uni.unassigned.reduce((max, c) => Math.max(max, hecPolicy.daysBetween(c.dateFiled, now)), 0);
  return {
    ...common,
    stats: [
      { key: "attention", label: "Awaiting your review", value: attention.length, tone: attention.length ? "red" : "ink", hint: "Forwarded to you, not yet acknowledged" },
      { key: "forwarded", label: "Forwarded & open", value: openCases.length, tone: "ink", hint: "Cases with your office" },
      { key: "overdue", label: "Overdue cases", value: s.overdue, tone: s.overdue ? "red" : "ink", hint: "University-wide, past the HEC deadline" },
      { key: "dueSoon", label: `Due in ${DUE_SOON_DAYS} days`, value: uni.dueSoon.length, tone: uni.dueSoon.length ? "gold" : "ink", hint: "University-wide" },
      {
        key: "unassigned",
        label: "Waiting for a committee",
        value: uni.unassigned.length,
        tone: uni.unassigned.length ? "gold" : "ink",
        hint: uni.unassigned.length ? `Oldest waiting ${oldestUnassigned} day${oldestUnassigned === 1 ? "" : "s"}` : "All cases assigned",
      },
      { key: "appeals", label: "Appeals in review", value: s.appeals, tone: s.appeals ? "gold" : "ink", hint: "University-wide" },
    ],
    deadlineWatch: [...uni.overdue, ...uni.dueSoon]
      .map((c) => bareRow(c, now, forwardedIds))
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 12),
    awaitingCommittee: uni.unassigned
      .map((c) => bareRow(c, now, forwardedIds))
      .sort((a, b) => b.daysWaiting - a.daysWaiting)
      .slice(0, 8),
    committeeWorkload: uni.committeeWorkload,
    departmentBreakdown: uni.departments.filter((d) => d.total > 0).sort((a, b) => b.open - a.open || b.total - a.total).slice(0, 10),
  };
}

/** Every case forwarded to the signed-in office (the client filters). */
async function listCases(user) {
  const office = officeOf(user);
  const cases = await loadOfficeCases(office, new Date());
  return cases.sort((a, b) => {
    const ao = a.status === COMPLAINT_STATUS.RESOLVED ? 1 : 0;
    const bo = b.status === COMPLAINT_STATUS.RESOLVED ? 1 : 0;
    return ao - bo || bySeriousness(a, b);
  });
}

async function loadReferralOrFail(office, caseId) {
  const complaint = await Complaint.findOne({ caseId: String(caseId || "") }).lean();
  if (!complaint) throw AppError.notFound("Complaint not found.");
  const referral = await SeniorReferral.findOne({ complaint: complaint._id, office });
  if (!referral || referral.retiredAt) {
    throw AppError.forbidden(`This case isn't with the ${OFFICE_LABEL[office]}${referral?.retiredAt ? " any more — the Registrar handles it" : ""}.`);
  }
  return { complaint, referral };
}

function remarksOf(referrals) {
  return referrals
    .flatMap((r) => (r.remarks || []).map((m) => ({ id: String(m._id), office: r.office, byName: m.byName, byRole: m.byRole, text: m.text, date: m.date })))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

function referralView(r) {
  return {
    office: r.office,
    officeLabel: OFFICE_LABEL[r.office],
    reason: r.reason,
    level: r.sensitivityLevel,
    score: r.sensitivityScore,
    reasons: r.sensitivityReasons,
    forwardedAt: r.forwardedAt,
    lastForwardedAt: r.lastForwardedAt,
    triggers: (r.triggers || []).map((t) => ({ type: t.type, reason: t.reason, byName: t.byName, date: t.date })),
    acknowledged: Boolean(r.acknowledgedAt),
    acknowledgedAt: r.acknowledgedAt || null,
    acknowledgedByName: r.acknowledgedByName || null,
    retired: Boolean(r.retiredAt),
    retiredAt: r.retiredAt || null,
    retiredReason: r.retiredReason || null,
  };
}

/** Full detail of one forwarded case, for the office it was forwarded to. */
async function getCase(user, caseId) {
  const office = officeOf(user);
  const { complaint, referral } = await loadReferralOrFail(office, caseId);
  const all = await SeniorReferral.find({ complaint: complaint._id, retiredAt: { $exists: false } }).lean();
  const now = new Date();

  // Same confidentiality redaction as everyone else (anonymous identity is
  // never revealed; the respondent's name stays withheld until the inquiry
  // has formally started).
  const safe = hecPolicy.redactComplaintForViewer(complaint, user);
  await audit.record(user, "complaint.viewed_by_office", "Complaint", complaint.caseId, { office });

  return {
    case: {
      id: safe.id,
      category: safe.category,
      department: safe.department,
      filedBy: safe.filedBy,
      filedAgainst: { role: safe.filedAgainst?.role, name: safe.filedAgainst?.name },
      status: safe.status,
      priority: safe.priority,
      committee: safe.committee,
      dateFiled: safe.dateFiled,
      deadline: safe.deadline,
      daysLeft: safe.status === COMPLAINT_STATUS.RESOLVED ? null : daysLeft(safe.deadline, now),
      pastDeadline: isPastDeadline(complaint, now),
      decisionDate: safe.decisionDate || null,
      outcome: safe.outcome || null,
      caseOutcomeCode: safe.caseOutcomeCode || null,
      decidedBy: safe.decidedBy || null,
      appeal: safe.appeal?.filed ? { filed: true, filedAt: safe.appeal.filedAt, reason: safe.appeal.reason } : { filed: false },
      description: safe.description,
      // Labels only — the files themselves stay with the Registrar and committee.
      evidence: (safe.evidence || []).map((e) => ({ label: e.label, uploadedAt: e.uploadedAt, isFile: Boolean(e.fileId) })),
      timeline: (safe.timeline || []).slice().sort((a, b) => new Date(a.date) - new Date(b.date)),
    },
    sensitivity: routing.assessSensitivity(complaint),
    referral: referralView(referral.toObject()),
    otherOffices: all.filter((r) => r.office !== office).map(referralView),
    remarks: remarksOf(all),
  };
}

async function acknowledge(user, caseId) {
  const office = officeOf(user);
  const { complaint, referral } = await loadReferralOrFail(office, caseId);
  if (!referral.acknowledgedAt) {
    referral.acknowledgedAt = new Date();
    referral.acknowledgedBy = user.id;
    referral.acknowledgedByName = user.name;
    await referral.save();
    await audit.record(user, "complaint.acknowledged_by_office", "Complaint", complaint.caseId, { office });
  }
  return getCase(user, caseId);
}

function notifyAdminsOfRemark(office, caseId) {
  Promise.resolve()
    .then(async () => {
      const admins = await User.find({ role: ROLES.ADMIN, status: { $ne: USER_STATUS.SUSPENDED } }).select("email").lean();
      const base = String(env.clientOrigin || "").replace(/\/+$/, "");
      for (const a of admins) {
        if (!a.email) continue;
        await sendMail({
          to: a.email,
          subject: `${OFFICE_LABEL[office]} added a remark — case ${caseId}`,
          text:
            `The ${OFFICE_LABEL[office]} added a remark on case ${caseId}.\n\n` +
            "For confidentiality, the remark itself is not included in this email.\n" +
            `Read it on the case page: ${base}/admin/complaints/${caseId}`,
        });
      }
    })
    .catch((err) => logger.error(`Remark notification failed: ${err.message}`));
}

/** A remark / directive from the office — visible to the Registrar only. */
async function addRemark(user, caseId, text) {
  const office = officeOf(user);
  const clean = String(text || "").trim();
  if (clean.length < 3) throw AppError.badRequest("Write a remark of at least 3 characters.");
  if (clean.length > 1000) throw AppError.badRequest("Keep the remark under 1000 characters.");

  const { complaint, referral } = await loadReferralOrFail(office, caseId);
  referral.remarks.push({ byId: user.id, byName: user.name, byRole: user.role, text: clean, date: new Date() });
  // Writing a remark means the office has looked at the case.
  if (!referral.acknowledgedAt) {
    referral.acknowledgedAt = new Date();
    referral.acknowledgedBy = user.id;
    referral.acknowledgedByName = user.name;
  }
  await referral.save();
  await audit.record(user, "complaint.office_remark_added", "Complaint", complaint.caseId, { office, length: clean.length });
  notifyAdminsOfRemark(office, complaint.caseId);
  return getCase(user, caseId);
}

// ---------------------------------------------------------------------
// Admin side
// ---------------------------------------------------------------------

/** For the Registrar case page: live sensitivity, where it is / would go, office remarks. */
async function getAdminCaseView(caseId) {
  const complaint = await Complaint.findOne({ caseId: String(caseId || "") }).lean();
  if (!complaint) throw AppError.notFound("Complaint not found.");
  const referrals = await SeniorReferral.find({ complaint: complaint._id }).lean();
  const assessment = routing.assessSensitivity(complaint);
  const officeAccounts = await User.countDocuments({ role: ROLES.VC, status: { $ne: USER_STATUS.SUSPENDED } });
  return {
    caseId: complaint.caseId,
    mode: routing.routingRules().mode,
    highProfile: routing.highProfileReasons(complaint, assessment),
    sensitivity: assessment,
    wouldForwardTo: routing.decideOffices(complaint, assessment),
    referrals: referrals.map(referralView),
    remarks: remarksOf(referrals),
    officeAccounts,
    offices: routing.ACTIVE_OFFICES,
    rules: routing.routingRules(),
  };
}

async function forwardManually(actor, caseId, office, note) {
  if (!routing.ACTIVE_OFFICES.includes(office)) {
    throw AppError.badRequest("Cases are forwarded to the Vice Chancellor only — the Registrar administers HRS and already sees every case.");
  }
  const complaint = await Complaint.findOne({ caseId: String(caseId || "") }).lean();
  if (!complaint) throw AppError.notFound("Complaint not found.");
  // "status_changed" for the other office, so only the chosen office is re-flagged.
  await routing.routeComplaint(complaint, { trigger: "status_changed", actor, forceOffice: office, note: String(note || "").trim().slice(0, 300) });
  return getAdminCaseView(caseId);
}

module.exports = { getDashboard, listCases, getCase, acknowledge, addRemark, getAdminCaseView, forwardManually };
