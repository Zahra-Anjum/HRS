// -----------------------------------------------------------------------
// Automatic forwarding of complaints to the Vice Chancellor.
//
// The Registrar administers HRS UOK (committees, assignment, users,
// settings) and sees every case from the administration console, so cases
// are no longer forwarded to a separate "Registrar's Office". High-profile
// (sensitive) cases go to the Vice Chancellor. Older Registrar referrals
// are retired on startup (retireRegistrarReferrals below). The rules below
// describe the history; only the Vice Chancellor half still applies.
//
// Every complaint is scored for sensitivity when it is filed and again
// whenever something important changes (priority, status, appeal, overdue,
// escalation to the Senior Review Panel). The score and the case's
// priority decide which senior office(s) receive it:
//
//   Registrar        — Sensitive or Critical cases, any High-priority case,
//                      any Overdue case, appeals, escalations, cases
//                      against an HOD. (Administrative oversight.)
//   Vice Chancellor  — Critical cases, cases against an HOD, appeals,
//                      escalations to the Senior Review Panel, and
//                      Sensitive/Critical cases that went Overdue.
//                      (Competent authority — the most serious cases.)
//
// SENIOR_FORWARDING=high-profile (the default) narrows this, on the
// supervisor's direction: only HIGH-PROFILE cases go to the offices —
// Critical cases, complaints against an HOD or senior management, and
// escalations to the Senior Review Panel. The Registrar handles every other
// case. (SENIOR_FORWARDING=broad restores the wider VC rules above.)
//
// Forwarding is one-way: once an office has a case it keeps it, even if
// the priority later drops. A new serious event (priority raised, overdue,
// appeal, escalation) puts the case back in the office's "needs your
// attention" queue.
//
// Nothing here ever throws into the caller: filing or updating a complaint
// must never fail because of the forwarding step.
// -----------------------------------------------------------------------

const Complaint = require("../models/Complaint");
const SeniorReferral = require("../models/SeniorReferral");
const User = require("../models/User");
const env = require("../config/env");
const audit = require("./audit.service");
const logger = require("../utils/logger");
const { sendMail } = require("../utils/mailer");
const { ROLES, COMPLAINT_STATUS, PRIORITY, USER_STATUS } = require("../config/constants");

const { OFFICES } = SeniorReferral;
const SYSTEM = { id: null, name: "System", role: "System" };

/** Which account role sits in which office. */
const ROLE_FOR_OFFICE = { [OFFICES.VC]: ROLES.VC, [OFFICES.REGISTRAR]: ROLES.REGISTRAR };
const OFFICE_FOR_ROLE = { [ROLES.VC]: OFFICES.VC, [ROLES.REGISTRAR]: OFFICES.REGISTRAR };
const OFFICE_LABEL = { [OFFICES.VC]: "Office of the Vice Chancellor", [OFFICES.REGISTRAR]: "Registrar's Office" };

// ---------------------------------------------------------------------
// 1. Sensitivity
// ---------------------------------------------------------------------

const CATEGORY_POINTS = {
  "Physical conduct": { points: 3, reason: "Physical conduct complaint" },
  Retaliation: { points: 2, reason: "Retaliation against a complainant" },
  "Academic coercion": { points: 2, reason: "Academic coercion (grades or results used as leverage)" },
  Discrimination: { points: 1, reason: "Discrimination complaint" },
  "Verbal harassment": { points: 1, reason: "Verbal harassment complaint" },
  "Online / messaging": { points: 1, reason: "Online / messaging harassment complaint" },
};

// Signals in the complainant's own description (English + common Roman Urdu).
// The first match counts in full; each further distinct signal adds 1.
const DESCRIPTION_SIGNALS = [
  {
    key: "sexual",
    points: 3,
    reason: "Description indicates sexual misconduct",
    rx: /\b(sexual(ly)?|rape[ds]?|raping|molest\w*|grop(e|ed|ing)|indecent|obscene|nude|naked|explicit (photo|picture|image|video)s?|touched me|touching me|inappropriate(ly)? touch\w*)\b/i,
  },
  {
    key: "violence",
    points: 3,
    reason: "Description mentions threats or violence",
    rx: /\b(threat(s|en|ened|ening)?|kill|weapon|gun|knife|acid|assault\w*|beat(en|ing)? me|hit me|slapped|attack(ed)?|jaan se maar\w*|maar dene)\b/i,
  },
  {
    key: "blackmail",
    points: 3,
    reason: "Description mentions blackmail or extortion",
    rx: /\b(blackmail\w*|extort\w*|leak (my|the|our) (photos?|pictures?|videos?)|make (it|them) viral|viral kar\w*)\b/i,
  },
  {
    key: "selfharm",
    points: 3,
    reason: "Complainant may be at risk (self-harm mentioned)",
    rx: /\b(suicid\w*|self[- ]harm|kill myself|end my life|khud ?kushi)\b/i,
  },
  {
    key: "stalking",
    points: 2,
    reason: "Description mentions stalking",
    rx: /\b(stalk\w*|followed me|following me|waits? outside my)\b/i,
  },
  {
    key: "minor",
    points: 2,
    reason: "A minor may be involved",
    rx: /\b((i am|i'm|she is|he is) (a )?minor|under ?-?age(d)?|under 18)\b/i,
  },
  {
    key: "pattern",
    points: 1,
    reason: "Possible repeated conduct or several people affected",
    rx: /\b(other (students|girls|boys|women|staff) (too|as well)|several (students|girls|people)|many (students|girls)|not the first time|again and again|repeatedly|baar baar)\b/i,
  },
];
const MAX_DESCRIPTION_POINTS = 5;

const LEVEL_THRESHOLDS = { critical: 6, sensitive: 3 };
const LEVEL_RANK = { Standard: 0, Sensitive: 1, Critical: 2 };

const isHodRespondent = (c) => /\b(hod|head of department)\b/i.test(c?.filedAgainst?.role || "");
const isFacultyRespondent = (c) => /faculty|lecturer|professor|teacher/i.test(c?.filedAgainst?.role || "");

/**
 * Scores a complaint. Pure function — safe to call on any plain object.
 * @returns {{ level: "Standard"|"Sensitive"|"Critical", score: number, reasons: string[] }}
 */
function assessSensitivity(complaint) {
  let score = 0;
  const reasons = [];

  const cat = CATEGORY_POINTS[complaint?.category];
  if (cat) {
    score += cat.points;
    reasons.push(cat.reason);
  }

  if (isHodRespondent(complaint)) {
    score += 2;
    reasons.push("Respondent is a Head of Department");
  } else if (isFacultyRespondent(complaint)) {
    score += 1;
    reasons.push("Respondent holds academic authority (faculty)");
  }

  const text = String(complaint?.description || "");
  let descPoints = 0;
  const hits = [];
  for (const s of DESCRIPTION_SIGNALS) {
    if (!s.rx.test(text)) continue;
    descPoints += descPoints === 0 ? s.points : 1;
    reasons.push(s.reason);
    hits.push(s);
  }
  score += Math.min(descPoints, MAX_DESCRIPTION_POINTS);

  if (complaint?.priority === PRIORITY.HIGH) {
    score += 2;
    reasons.push("Marked High priority");
  } else if (complaint?.priority === PRIORITY.LOW) {
    score -= 1;
  }

  score = Math.max(0, score);
  let level = score >= LEVEL_THRESHOLDS.critical ? "Critical" : score >= LEVEL_THRESHOLDS.sensitive ? "Sensitive" : "Standard";

  // Red flags set a floor that a low score (or Low priority) can't go under:
  // any serious signal is at least Sensitive; self-harm, or two serious
  // signals together, is always Critical.
  const serious = hits.filter((h) => h.points >= 3);
  const floor = hits.some((h) => h.key === "selfharm") || serious.length >= 2 ? "Critical" : serious.length ? "Sensitive" : "Standard";
  if (LEVEL_RANK[floor] > LEVEL_RANK[level]) level = floor;

  return { level, score, reasons };
}

// ---------------------------------------------------------------------
// 2. Which offices
// ---------------------------------------------------------------------

const mode = () => (env.senior?.mode === "broad" ? "broad" : "high-profile");

// Senior posts (administrative seniority) named as the respondent's role.
const SENIOR_ROLE_RX = /\b(vice[- ]?chancellor|pro[- ]?vice|registrar|dean|director|treasurer|controller|provost|principal|head of (the )?department|hod|chair(man|person)? of (the )?department)\b/i;

function isSeniorRespondent(complaint) {
  return isHodRespondent(complaint) || SENIOR_ROLE_RX.test(String(complaint?.filedAgainst?.role || ""));
}

/**
 * Why a case is "high-profile" (empty = it isn't). Ignores the case's
 * status, so a resolved high-profile case stays high-profile.
 */
function highProfileReasons(complaint, assessment = assessSensitivity(complaint)) {
  const why = [];
  if (assessment.level === "Critical") why.push(`Rated Critical (sensitivity score ${assessment.score})`);
  if (isHodRespondent(complaint)) why.push("Complaint against a Head of Department");
  else if (isSeniorRespondent(complaint)) why.push("Complaint against a member of senior management");
  if (complaint?.caseOutcomeCode === "escalate") why.push("Escalated to the Senior Review Panel");
  return why;
}
const isHighProfile = (complaint, assessment) => highProfileReasons(complaint, assessment).length > 0;

/**
 * @returns {Array<{ office: string, reason: string }>} the offices this case should be with now
 */
// Offices that still receive forwarded cases. The Registrar is the system
// administrator now, so only the Vice Chancellor's office is left.
const ACTIVE_OFFICES = [OFFICES.VC];

function decideOffices(complaint, assessment = assessSensitivity(complaint)) {
  return decideAllOffices(complaint, assessment).filter((d) => ACTIVE_OFFICES.includes(d.office));
}

function decideAllOffices(complaint, assessment = assessSensitivity(complaint)) {
  const status = complaint?.status;
  const appeal = status === COMPLAINT_STATUS.APPEAL_IN_REVIEW || Boolean(complaint?.appeal?.filed && status !== COMPLAINT_STATUS.RESOLVED);
  // A closed case isn't newly forwarded (an appeal re-opens it, see above).
  if (status === COMPLAINT_STATUS.RESOLVED) return [];

  if (mode() === "high-profile") {
    // Only high-profile cases; both offices receive them. Later events on a
    // high-profile case (appeal, overdue, priority raised) are added to the
    // reasons so the case comes back to the offices' attention.
    const why = highProfileReasons(complaint, assessment);
    if (!why.length) return [];
    if (appeal) why.push("Appeal against the committee's decision");
    if (status === COMPLAINT_STATUS.OVERDUE) why.push("Past the HEC investigation deadline");
    if (complaint?.priority === PRIORITY.HIGH) why.push("High priority");
    const reason = [...new Set(why)].join("; ");
    return [
      { office: OFFICES.VC, reason },
      { office: OFFICES.REGISTRAR, reason },
    ];
  }

  const overdue = status === COMPLAINT_STATUS.OVERDUE;
  const escalated = complaint?.caseOutcomeCode === "escalate";
  const high = complaint?.priority === PRIORITY.HIGH;
  const hod = isHodRespondent(complaint);
  const rank = LEVEL_RANK[assessment.level];

  const vc = [];
  const rated = `Rated ${assessment.level} (sensitivity score ${assessment.score})`;
  if (assessment.level === "Critical") vc.push(rated);
  if (hod) vc.push("Complaint against a Head of Department");
  if (appeal) vc.push("Appeal against the committee's decision");
  if (escalated) vc.push("Escalated to the Senior Review Panel");
  if (overdue && rank >= LEVEL_RANK.Sensitive) vc.push(`${assessment.level} case past the HEC deadline`);

  const reg = [];
  if (rank >= LEVEL_RANK.Sensitive) reg.push(rated);
  if (high) reg.push("High priority");
  if (overdue) reg.push("Past the HEC investigation deadline");
  if (appeal) reg.push("Appeal against the committee's decision");
  if (escalated) reg.push("Escalated to the Senior Review Panel");
  if (hod) reg.push("Complaint against a Head of Department");

  const out = [];
  if (vc.length) out.push({ office: OFFICES.VC, reason: [...new Set(vc)].join("; ") });
  if (reg.length) out.push({ office: OFFICES.REGISTRAR, reason: [...new Set(reg)].join("; ") });
  return out;
}

/** Plain-language rule table, shown on the dashboards and the Registrar case page. */
function routingRules() {
  const highProfileOnly = mode() === "high-profile";
  const hpList = [
    "Critical sensitivity",
    "Any complaint against a Head of Department or a member of senior management (Dean, Director, Registrar…)",
    "Cases escalated to the Senior Review Panel",
    "Afterwards: appeals, overdue or a raised priority on these cases bring them back to the office's attention",
  ];
  return {
    mode: mode(),
    note: highProfileOnly
      ? "High-profile (sensitive) cases go to the Vice Chancellor. The Registrar administers HRS and handles every case, including ordinary sensitive, high-priority, overdue and appealed cases."
      : "Broad forwarding: Critical cases, appeals and sensitive cases past the deadline also go to the Vice Chancellor. The Registrar handles every case.",
    levels: [
      { level: "Critical", rule: `Score ${LEVEL_THRESHOLDS.critical} or more` },
      { level: "Sensitive", rule: `Score ${LEVEL_THRESHOLDS.sensitive}–${LEVEL_THRESHOLDS.critical - 1}` },
      { level: "Standard", rule: `Score below ${LEVEL_THRESHOLDS.sensitive}` },
    ],
    scoring: [
      "Category: Physical conduct +3; Retaliation or Academic coercion +2; Discrimination, Verbal or Online harassment +1",
      "Respondent: Head of Department +2; faculty / lecturer +1",
      "Description: sexual misconduct, threats/violence, blackmail or self-harm +3; stalking or a minor involved +2; repeated conduct +1 (each extra signal +1, at most +5)",
      "Priority: High +2; Low −1",
      "Red flags: any serious signal makes a case at least Sensitive; self-harm, or two serious signals together, makes it Critical",
    ],
    offices: highProfileOnly ? { [OFFICES.VC]: hpList } : {
      [OFFICES.VC]: [
        "Critical sensitivity",
        "Any complaint against a Head of Department",
        "Appeals against a committee decision",
        "Cases escalated to the Senior Review Panel",
        "Sensitive or Critical cases that pass the HEC deadline",
      ],
    },
  };
}

// ---------------------------------------------------------------------
// 3. Forwarding
// ---------------------------------------------------------------------

const appUrl = (path) => `${String(env.clientOrigin || "").replace(/\/+$/, "")}${path}`;
const OFFICE_PATH = { [OFFICES.VC]: "/vc", [OFFICES.REGISTRAR]: "/registrar" };

/** Content-free email to everyone holding the office (HEC Sec. 7 — no case details in inboxes). */
function notifyOffice(office, caseId, { level, priority, reforwarded }) {
  Promise.resolve()
    .then(async () => {
      const people = await User.find({ role: ROLE_FOR_OFFICE[office], status: { $ne: USER_STATUS.SUSPENDED } }).select("email").lean();
      for (const p of people) {
        if (!p.email) continue;
        await sendMail({
          to: p.email,
          subject: `${reforwarded ? "Needs your attention again" : "Forwarded to your office"} — case ${caseId} (${level})`,
          text:
            `Case ${caseId} has been ${reforwarded ? "flagged again" : "forwarded"} to the ${OFFICE_LABEL[office]} for oversight.\n` +
            `Sensitivity: ${level}. Priority: ${priority || "—"}.\n\n` +
            "For confidentiality, no case details are included in this email.\n" +
            `Sign in to HRS UOK to review it: ${appUrl(`${OFFICE_PATH[office]}/cases/${caseId}`)}`,
        });
      }
    })
    .catch((err) => logger.error(`Senior-office notification failed: ${err.message}`));
}

// Events that put an already-acknowledged case back into the office's queue.
const RESURFACING_TRIGGERS = new Set(["priority_raised", "overdue", "appeal", "escalated", "manual"]);

/**
 * Re-assesses a complaint and forwards it to whichever offices it now
 * belongs with. Idempotent — safe to call repeatedly.
 * @param {object} complaint - Complaint document or plain object (needs _id, caseId)
 * @param {{ trigger?: string, actor?: object, notify?: boolean, forceOffice?: string, note?: string }} [opts]
 * @returns {Promise<string[]>} offices newly forwarded to (or re-flagged)
 */
async function routeComplaint(complaint, { trigger = "status_changed", actor = SYSTEM, notify = true, forceOffice = null, note = "" } = {}) {
  try {
    const c = typeof complaint?.toObject === "function" ? complaint.toObject() : complaint;
    if (!c?._id || !c.caseId) return [];

    const assessment = assessSensitivity(c);
    let decisions = decideOffices(c, assessment);
    if (forceOffice && !decisions.some((d) => d.office === forceOffice)) {
      decisions = [...decisions, { office: forceOffice, reason: note ? `Forwarded by the Registrar: ${note}` : "Forwarded by the Registrar" }];
    }

    const touched = [];
    const now = new Date();
    const byName = actor?.name || "System";

    // Keep the sensitivity on every existing referral current, even for
    // offices the case wouldn't be sent to today (forwarding is one-way).
    await SeniorReferral.updateMany(
      { complaint: c._id },
      { $set: { sensitivityLevel: assessment.level, sensitivityScore: assessment.score, sensitivityReasons: assessment.reasons, priorityAtForwarding: c.priority } }
    );

    for (const d of decisions) {
      const isForced = d.office === forceOffice;
      const triggerType = isForced ? "manual" : trigger;
      const triggerEntry = { type: triggerType, reason: d.reason, byName, date: now };
      const existing = await SeniorReferral.findOne({ complaint: c._id, office: d.office });

      // A referral retired by a rule change comes back when the case qualifies again.
      if (existing?.retiredAt) {
        await SeniorReferral.updateOne(
          { _id: existing._id },
          {
            $push: { triggers: triggerEntry },
            $set: { lastForwardedAt: now, reason: d.reason },
            $unset: { retiredAt: 1, retiredReason: 1, acknowledgedAt: 1, acknowledgedBy: 1, acknowledgedByName: 1 },
          }
        );
        await audit.record(actor, "complaint.forwarded_to_office", "Complaint", c.caseId, { office: d.office, trigger: triggerType, level: assessment.level, restored: true });
        if (notify) notifyOffice(d.office, c.caseId, { level: assessment.level, priority: c.priority, reforwarded: false });
        touched.push(d.office);
        continue;
      }

      if (!existing) {
        try {
          await SeniorReferral.create({
            complaint: c._id,
            caseId: c.caseId,
            office: d.office,
            sensitivityLevel: assessment.level,
            sensitivityScore: assessment.score,
            sensitivityReasons: assessment.reasons,
            priorityAtForwarding: c.priority,
            reason: d.reason,
            triggers: [triggerEntry],
            forwardedAt: now,
            lastForwardedAt: now,
          });
        } catch (err) {
          if (err?.code === 11000) continue; // a concurrent call created it first
          throw err;
        }
        // Neutral timeline note: names the office, never the reasons.
        await Complaint.updateOne(
          { _id: c._id },
          { $push: { timeline: { date: now, actor: "System", note: `Case forwarded to the ${OFFICE_LABEL[d.office]} for oversight.` } } }
        );
        await audit.record(actor, "complaint.forwarded_to_office", "Complaint", c.caseId, {
          office: d.office,
          trigger: triggerType,
          level: assessment.level,
          score: assessment.score,
        });
        if (notify) notifyOffice(d.office, c.caseId, { level: assessment.level, priority: c.priority, reforwarded: false });
        touched.push(d.office);
        continue;
      }

      // Already with this office.
      if (!RESURFACING_TRIGGERS.has(triggerType)) {
        // Routine re-check: note it only if the reasons changed; don't re-flag.
        const latest = existing.triggers[existing.triggers.length - 1];
        if (latest?.reason !== d.reason) await SeniorReferral.updateOne({ _id: existing._id }, { $push: { triggers: triggerEntry } });
        continue;
      }
      // A serious event: re-flag once per distinct event.
      const seen = existing.triggers.some((t) => t.type === triggerType && t.reason === d.reason);
      if (seen && !isForced) continue;

      const update = { $push: { triggers: triggerEntry }, $set: { lastForwardedAt: now } };
      if (existing.acknowledgedAt) update.$unset = { acknowledgedAt: 1, acknowledgedBy: 1, acknowledgedByName: 1 };
      await SeniorReferral.updateOne({ _id: existing._id }, update);
      await audit.record(actor, "complaint.reflagged_to_office", "Complaint", c.caseId, { office: d.office, trigger: triggerType });
      if (notify) notifyOffice(d.office, c.caseId, { level: assessment.level, priority: c.priority, reforwarded: true });
      touched.push(d.office);
    }
    return touched;
  } catch (err) {
    logger.error(`Senior-office routing failed for ${complaint?.caseId}: ${err.message}`);
    return [];
  }
}

/**
 * Hook for complaint.service.createComplaint. Recorded as "System" so an
 * anonymous filer's account never appears against the forwarding.
 */
function onComplaintFiled(complaint) {
  return routeComplaint(complaint, { trigger: "filed", actor: SYSTEM });
}

/** Hook for complaint.service.updateComplaint — works out what kind of event the change was. */
function onComplaintUpdated(before, after, actor) {
  let trigger = "status_changed";
  if (after.priority === PRIORITY.HIGH && before?.priority !== PRIORITY.HIGH) trigger = "priority_raised";
  if (after.status === COMPLAINT_STATUS.OVERDUE && before?.status !== COMPLAINT_STATUS.OVERDUE) trigger = "overdue";
  if (after.status === COMPLAINT_STATUS.APPEAL_IN_REVIEW && before?.status !== COMPLAINT_STATUS.APPEAL_IN_REVIEW) trigger = "appeal";
  if (after.caseOutcomeCode === "escalate" && before?.caseOutcomeCode !== "escalate") trigger = "escalated";
  return routeComplaint(after, { trigger, actor });
}

/**
 * Runs once at startup: forwards every open case that should already be
 * with an office (e.g. cases filed before this feature existed). Quiet —
 * no emails, so a restart never floods the offices' inboxes.
 */
async function backfillOpenCases() {
  try {
    await retireRegistrarReferrals();
    if (mode() === "high-profile") await retireNonHighProfile();
    const open = await Complaint.find({ status: { $ne: COMPLAINT_STATUS.RESOLVED } }).lean();
    let forwarded = 0;
    for (const c of open) forwarded += (await routeComplaint(c, { trigger: "backfill", notify: false })).length;
    if (forwarded) logger.info(`Senior-office routing: forwarded ${forwarded} existing case referral(s) to the Vice Chancellor.`);
  } catch (err) {
    logger.error(`Senior-office backfill failed: ${err.message}`);
  }
}

/**
 * High-profile mode: takes cases that were forwarded automatically under
 * the earlier, wider rules off the offices' lists when they aren't
 * high-profile. Cases the Registrar forwarded by hand, and cases that were
 * escalated, are kept. Nothing is deleted (audit trail).
 */
/**
 * The Registrar administers HRS now and sees every case, so referrals to the
 * "Registrar's Office" are closed. Kept (not deleted) for the audit trail.
 */
async function retireRegistrarReferrals() {
  const res = await SeniorReferral.updateMany(
    { office: OFFICES.REGISTRAR, retiredAt: { $exists: false } },
    { $set: { retiredAt: new Date(), retiredReason: "The Registrar now administers HRS and handles every case from the Registrar console." } }
  );
  if (res.modifiedCount) logger.info(`Senior-office routing: ${res.modifiedCount} Registrar's Office referral(s) closed — the Registrar administers HRS.`);
  return res.modifiedCount || 0;
}

async function retireNonHighProfile() {
  const live = await SeniorReferral.find({ retiredAt: { $exists: false } }).lean();
  if (!live.length) return 0;
  const complaints = await Complaint.find({ _id: { $in: [...new Set(live.map((r) => String(r.complaint)))] } }).lean();
  const byId = new Map(complaints.map((c) => [String(c._id), c]));
  const now = new Date();
  let retired = 0;
  for (const r of live) {
    const c = byId.get(String(r.complaint));
    if (!c) continue;
    const keep = (r.triggers || []).some((t) => t.type === "manual" || t.type === "escalated") || isHighProfile(c);
    if (keep) continue;
    await SeniorReferral.updateOne(
      { _id: r._id },
      { $set: { retiredAt: now, retiredReason: "Not a high-profile case — handled by the Registrar (only high-profile cases go to the Vice Chancellor)." } }
    );
    retired += 1;
  }
  if (retired) logger.info(`Senior-office routing: ${retired} referral(s) that aren't high-profile were returned to the Registrar.`);
  return retired;
}

module.exports = {
  OFFICES,
  OFFICE_FOR_ROLE,
  OFFICE_LABEL,
  LEVEL_RANK,
  assessSensitivity,
  decideOffices,
  highProfileReasons,
  isHighProfile,
  retireNonHighProfile,
  retireRegistrarReferrals,
  ACTIVE_OFFICES,
  routingRules,
  routeComplaint,
  onComplaintFiled,
  onComplaintUpdated,
  backfillOpenCases,
};
