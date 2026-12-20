// -----------------------------------------------------------------------
// Committee review of the AI-suggested solution.
//
//  1. The Registrar assigns a case to a committee ("Manage this case"). The case
//     then goes automatically to 3 members of that committee — the
//     Chairperson first, then the roster order — who have portal accounts.
//     (If the committee has fewer than 3 such members, the Registrar picks the
//     panel on the case page and may fill the empty seats with other
//     registered committee members.) Only people who have registered or
//     signed in at least once count — unused demo accounts are skipped.
//  2. Each member gets their own copy of the AI-suggested solution as a PDF
//     and agrees or disagrees. A disagreement must say why.
//  3. If anyone disagrees, the Registrar or the panel's Chairperson revises the
//     proposal — by asking the AI to revise it using the members' reasons,
//     or by editing it — and a new round starts.
//  4. When all 3 members agree on the same proposal, the final decision is
//     recorded on the case (outcome + status), exactly as the committee's
//     existing "Report to the Registrar" form would record it.
//
// Rounds, votes and cancelled reviews are never deleted (audit trail).
// -----------------------------------------------------------------------

const CommitteeReview = require("../models/CommitteeReview");
const Committee = require("../models/Committee");
const Complaint = require("../models/Complaint");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const logger = require("../utils/logger");
const audit = require("./audit.service");
const caseSolution = require("./caseSolution.service");
const hecPolicy = require("../utils/hecPolicy");
const env = require("../config/env");
const { sendMail } = require("../utils/mailer");
const { ROLES, USER_STATUS, COMPLAINT_STATUS, UNASSIGNED_COMMITTEE } = require("../config/constants");
const law = require("../utils/harassmentLaw");
const aiEvidence = require("./aiEvidence.service");
const objectionCheck = require("./objectionCheck.service");
const decisionRecord = require("./decisionRecord.service");
const signIns = require("./signIns.service");

const AI_ACTOR = { id: null, name: "AI agent", role: "System" };
const ACCEPTED_CHECKS = ["valid", "partly_valid", "overridden"];

const PANEL_SIZE = env.review.panelSize;
const ACTIVE = ["preparing", "voting"];
const OUTCOME_TO_STATUS = {
  upheld: COMPLAINT_STATUS.RESOLVED,
  no_violation: COMPLAINT_STATUS.RESOLVED,
  escalate: COMPLAINT_STATUS.UNDER_INVESTIGATION,
};
const MIN_DISAGREE_REASON = 10;

const isChair = (role) => /chair/i.test(role || "");
const sameId = (a, b) => a && b && String(a) === String(b);
const appUrl = (path) => `${String(env.clientOrigin || "").replace(/\/+$/, "")}${path}`;
const listNames = (names) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** Retries a read-modify-save on a concurrent-edit conflict (two members voting at once). */
async function withRetry(fn, attempts = 5) {
  for (let i = 0; ; i += 1) {
    try {
      return await fn();
    } catch (err) {
      if (err?.name === "VersionError" && i < attempts - 1) continue;
      throw err;
    }
  }
}

async function loadComplaint(caseId) {
  const complaint = await Complaint.findOne({ caseId: String(caseId || "") }).lean();
  if (!complaint) throw AppError.notFound("Complaint not found.");
  return complaint;
}

function committeeAssigned(complaint) {
  return Boolean(complaint.committee && complaint.committee !== UNASSIGNED_COMMITTEE);
}

// ---------------------------------------------------------------------
// Choosing the 3 members
// ---------------------------------------------------------------------

/** Who can sit on the panel: the case committee's members with accounts first, then other registered members. */
async function panelOptions(complaint) {
  const committee = committeeAssigned(complaint) ? await Committee.findOne({ name: complaint.committee }).lean() : null;
  const users = await User.find({ role: ROLES.COMMITTEE_MEMBER }).select("name email department designation status").lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const respondentId = complaint.filedAgainst?.user ? String(complaint.filedAgainst.user) : null;
  // Only people who have registered or signed in at least once are listed —
  // unused demo accounts and typed-in names are hidden (signIns.service).
  const lastSeen = await signIns.lastSignIns(users.map((u) => u._id));
  const real = (u) => !signIns.filterOn() || Boolean(u && lastSeen.has(String(u._id)));

  const problem = (u) => {
    if (!u) return "No committee-member portal account";
    if (u.status === USER_STATUS.SUSPENDED) return "Account suspended";
    if (respondentId && String(u._id) === respondentId) return "Respondent in this case";
    return null;
  };

  const seen = new Set();
  const onCommittee = (committee?.members || [])
    .map((m, order) => {
      const u = m.user ? byId.get(String(m.user)) : null;
      const reason = m.user ? problem(u) : "No portal account linked";
      return {
        id: u ? String(u._id) : null,
        name: m.name,
        committeeRole: m.role,
        department: m.department,
        designation: u?.designation || null,
        dept: m.department,
        onCommittee: true,
        eligible: !reason,
        reason,
        order,
      };
    })
    .filter((m) => {
      if (!m.id) return !signIns.filterOn();
      if (!real(byId.get(m.id))) return false;
      if (seen.has(m.id)) return false; // same account listed twice on a roster
      seen.add(m.id);
      return true;
    })
    .sort((a, b) => Number(isChair(b.committeeRole)) - Number(isChair(a.committeeRole)) || a.order - b.order);

  const others = users
    .filter((u) => !seen.has(String(u._id)) && real(u))
    .map((u) => {
      const reason = problem(u);
      return {
        id: String(u._id),
        name: u.name,
        committeeRole: null,
        department: [u.designation, u.department].filter((x) => x && x !== "—").join(", ") || u.email,
        designation: u.designation || null,
        dept: u.department && u.department !== "—" ? u.department : null,
        onCommittee: false,
        eligible: !reason,
        reason,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const eligibleOn = onCommittee.filter((m) => m.eligible);
  const hiddenOnCommittee = signIns.filterOn()
    ? (committee?.members || []).filter((m) => !m.user || !real(byId.get(String(m.user)))).length
    : 0;
  return {
    hiddenOnCommittee,
    hiddenNote: signIns.hiddenNote(hiddenOnCommittee),
    committeeExists: Boolean(committee),
    onCommittee: onCommittee.map(({ order, ...rest }) => rest),
    others,
    autoPick: eligibleOn.slice(0, PANEL_SIZE).map((m) => m.id),
    eligibleOnCommittee: eligibleOn.length,
    committeeHasEnough: eligibleOn.length >= PANEL_SIZE,
  };
}

function resolveSeats(complaint, memberIds, opts) {
  const ids = [...new Set((memberIds || []).map(String))];
  if (ids.length !== PANEL_SIZE) throw AppError.badRequest(`Choose exactly ${PANEL_SIZE} members for the review panel.`);
  const pool = [...opts.onCommittee.filter((m) => m.id), ...opts.others];
  const chosen = ids.map((id) => {
    const m = pool.find((x) => x.id === id);
    if (!m) throw AppError.badRequest("One of the selected people isn't a registered committee member.");
    if (!m.eligible) throw AppError.badRequest(`${m.name} can't review this case: ${m.reason.toLowerCase()}.`);
    return m;
  });
  if (opts.committeeHasEnough && chosen.some((m) => !m.onCommittee)) {
    throw AppError.badRequest(
      `${complaint.committee} has ${opts.eligibleOnCommittee} members who have signed in to the portal, so all ${PANEL_SIZE} reviewers must come from that committee.`
    );
  }
  return chosen
    .sort((a, b) => Number(isChair(b.committeeRole)) - Number(isChair(a.committeeRole)) || Number(b.onCommittee) - Number(a.onCommittee))
    .map((m, i) => ({
      user: m.id,
      name: m.name,
      committeeRole: m.committeeRole || "Registered committee member",
      onCommittee: m.onCommittee,
      seat: i + 1,
      designation: m.designation || undefined,
      department: m.dept || undefined,
    }));
}

/** The panel's lead: the Chairperson if they sit on it, otherwise seat 1. */
function leadSeat(review) {
  return review.members.find((m) => isChair(m.committeeRole)) || review.members[0] || null;
}

// ---------------------------------------------------------------------
// Notifications (never contain case details — only the reference and a link)
// ---------------------------------------------------------------------

async function emailUsers(userIds, subject, text) {
  const users = await User.find({ _id: { $in: userIds } }).select("email notificationPrefs").lean();
  for (const u of users) {
    if (!u.email) continue;
    sendMail({ to: u.email, subject, text }).catch((err) => logger.error(`Review email failed: ${err.message}`));
  }
}

async function emailAdmins(subject, text) {
  const admins = await User.find({ role: ROLES.ADMIN, status: { $ne: USER_STATUS.SUSPENDED } }).select("_id").lean();
  return emailUsers(admins.map((a) => a._id), subject, text);
}

function notifyRoundOpened(review, round) {
  const ids = review.members.filter((m) => !round.votes.some((v) => sameId(v.user, m.user))).map((m) => m.user);
  const revised = round.number > 1;
  emailUsers(
    ids,
    `Case ${review.caseId}: ${revised ? `revised solution to review (round ${round.number})` : "please review the suggested solution"}`,
    `${revised ? "The proposed solution" : "A case"} for ${review.committee} ${revised ? "has been revised after the review panel's comments" : "has been sent to you and two other members for review"}.\n\n` +
      `Your copy of the AI-suggested solution (PDF) is waiting in the committee console. Please read it and record whether you agree or disagree — if you disagree, say why. ` +
      `The final decision is recorded only when all ${PANEL_SIZE} members agree.\n\n` +
      `Open it here: ${appUrl(`/committee/reviews?case=${encodeURIComponent(review.caseId)}`)}`
  ).catch((err) => logger.error(`Review notification failed: ${err.message}`));
}

// ---------------------------------------------------------------------
// Rounds
// ---------------------------------------------------------------------

function pushRound(review, solution, { mode, byName, note }) {
  const now = new Date();
  const round = {
    number: review.rounds.length + 1,
    openedAt: now,
    result: "open",
    proposal: {
      content: solution.content,
      version: solution.version,
      source: solution.source,
      model: solution.model || undefined,
      aiNote: solution.aiNote || undefined,
    },
    revisionMode: mode,
    revisedByName: mode === "initial" ? undefined : byName,
    revisionNote: note || undefined,
    votes: [],
    copies: review.members.map((m) => ({ user: m.user, deliveredAt: now })),
  };
  review.rounds.push(round);
  review.status = "voting";
  review.set("pendingRevision", undefined);
  return review.rounds[review.rounds.length - 1];
}

/** Gets the (initial or AI-revised) solution ready, then opens the next round. Runs in the background. */
async function prepareRound(reviewId, actor) {
  try {
    const review = await CommitteeReview.findById(reviewId);
    if (!review || review.status !== "preparing") return;
    const mode = review.pendingRevision?.mode || "initial";
    const panel = await panelOf(review);
    let solution;
    if (mode === "ai") {
      const last = review.rounds[review.rounds.length - 1];
      solution = await caseSolution.generate(review.caseId, actor, {
        previous: last?.proposal?.content ? JSON.parse(JSON.stringify(last.proposal.content)) : null,
        objections: objectionsForRevision(last),
        agreements: (last?.votes || []).filter((v) => v.decision === "agree").map((v) => ({ name: v.name, reason: v.reason })),
        instructions: review.pendingRevision?.note || "",
        panel,
      });
    } else {
      solution = await initialSolution(review.caseId, actor, panel);
    }

    const opened = await withRetry(async () => {
      const fresh = await CommitteeReview.findById(reviewId);
      if (!fresh || fresh.status !== "preparing") return null; // cancelled meanwhile
      if (mode === "ai") markIncorporated(fresh);
      const round = pushRound(fresh, solution, { mode, byName: fresh.pendingRevision?.byName, note: fresh.pendingRevision?.note });
      await fresh.save();
      return { review: fresh, round };
    });
    if (opened) {
      await audit.record(actor, "case.review_round_opened", "Complaint", opened.review.caseId, { round: opened.round.number, mode });
      notifyRoundOpened(opened.review, opened.round);
    }
  } catch (err) {
    logger.error(`Preparing review ${reviewId} failed: ${err.message}`);
    await CommitteeReview.updateOne(
      { _id: reviewId, status: "preparing" },
      { $set: { status: "cancelled", cancelledAt: new Date(), cancelledByName: "System", cancelledReason: `The solution couldn't be prepared (${err.message}). Start the review again.` } }
    ).catch(() => {});
  }
}

function prepareInBackground(reviewId, actor) {
  setImmediate(() => prepareRound(reviewId, actor));
}

async function cancelActive(caseId, actor, reason) {
  const active = await CommitteeReview.find({ caseId, status: { $in: ACTIVE } });
  for (const r of active) {
    await withRetry(async () => {
      const fresh = await CommitteeReview.findById(r._id);
      if (!fresh || !ACTIVE.includes(fresh.status)) return;
      fresh.status = "cancelled";
      fresh.cancelledAt = new Date();
      fresh.cancelledByName = actor?.name || "System";
      fresh.cancelledReason = reason;
      const current = fresh.rounds[fresh.rounds.length - 1];
      if (current && current.result === "open") {
        current.result = "cancelled";
        current.closedAt = new Date();
      }
      await fresh.save();
    });
    await audit.record(actor, "case.review_cancelled", "Complaint", caseId, { reason });
  }
  return active.length;
}

// ---------------------------------------------------------------------
// Public actions
// ---------------------------------------------------------------------

/**
 * Sends the case to a 3-member panel (auto-picked from the case committee
 * when memberIds is empty). Cancels any review already running for the case.
 */
async function startReview(caseId, actor, { memberIds, auto = false } = {}) {
  const complaint = await loadComplaint(caseId);
  if (!committeeAssigned(complaint)) {
    throw AppError.badRequest("Assign this case to a committee first (Manage this case). It then goes to 3 of that committee's members.");
  }
  if (complaint.status === COMPLAINT_STATUS.RESOLVED) throw AppError.badRequest("This case is already resolved.");

  const opts = await panelOptions(complaint);
  if (!opts.committeeExists) throw AppError.badRequest(`The committee "${complaint.committee}" no longer exists.`);

  let ids = memberIds && memberIds.length ? memberIds : null;
  if (!ids) {
    if (!opts.committeeHasEnough) {
      throw AppError.badRequest(
        `${complaint.committee} has ${opts.eligibleOnCommittee} member${opts.eligibleOnCommittee === 1 ? "" : "s"} who ${opts.eligibleOnCommittee === 1 ? "has" : "have"} signed in to the portal, and a review needs ${PANEL_SIZE}. ` +
          `Choose the panel on the case page (other registered committee members can fill the empty seats), or link more members under Committees.`
      );
    }
    ids = opts.autoPick;
  }
  const seats = resolveSeats(complaint, ids, opts);

  await cancelActive(complaint.caseId, actor, auto ? "The case was assigned to another committee." : "Restarted by the Registrar with a new panel.");

  const review = await CommitteeReview.create({
    complaint: complaint._id,
    caseId: complaint.caseId,
    committee: complaint.committee,
    status: "preparing",
    auto,
    startedBy: actor?.id || undefined,
    startedByName: actor?.name || "System",
    members: seats,
    pendingRevision: { mode: "initial", byName: actor?.name || "System" },
  });

  const names = seats.map((s) => s.name);
  await Complaint.updateOne(
    { _id: complaint._id },
    {
      $push: {
        timeline: {
          date: new Date(),
          actor: actor?.name || "System",
          note: `Sent to ${listNames(names)} (${complaint.committee}) to review the suggested solution. The final decision is recorded when all ${PANEL_SIZE} agree.`,
        },
      },
    }
  );
  await audit.record(actor, "case.review_started", "Complaint", complaint.caseId, { committee: complaint.committee, members: names, auto });
  prepareInBackground(review._id, actor);
  return review;
}

/** Hook called by complaint.service when the Registrar changes a case's committee. Never throws. */
async function onCommitteeAssigned(complaint, actor) {
  try {
    if (!committeeAssigned(complaint)) {
      await cancelActive(complaint.caseId, actor, "The case was taken off its committee.");
      return { started: false };
    }
    if (complaint.status === COMPLAINT_STATUS.RESOLVED) return { started: false };
    const active = await CommitteeReview.findOne({ caseId: complaint.caseId, status: { $in: ACTIVE } }).lean();
    if (active && active.committee === complaint.committee) return { started: false };
    await startReview(complaint.caseId, actor, { auto: true });
    return { started: true };
  } catch (err) {
    // Typically: the committee has fewer than 3 members with accounts. The
    // admin sees this on the case page and can pick the panel there.
    await cancelActive(complaint.caseId, actor, "The case was assigned to another committee.").catch(() => {});
    logger.info(`Review for ${complaint.caseId} not started automatically: ${err.message}`);
    return { started: false, reason: err.message };
  }
}

/** A panel member agrees or disagrees with the current proposal. */
async function vote(caseId, user, { decision, reason }) {
  const d = String(decision || "").toLowerCase();
  if (!["agree", "disagree"].includes(d)) throw AppError.badRequest('Choose "agree" or "disagree".');
  const text = String(reason || "").trim();
  if (d === "disagree" && text.length < MIN_DISAGREE_REASON) {
    throw AppError.badRequest(`Please explain why you disagree (at least ${MIN_DISAGREE_REASON} characters), so the proposal can be revised.`);
  }
  if (text.length > 2000) throw AppError.badRequest("Please keep your reason under 2000 characters.");

  const result = await withRetry(async () => {
    const review = await CommitteeReview.findOne({ caseId, status: { $in: ACTIVE }, "members.user": user.id }).sort({ startedAt: -1 });
    if (!review) {
      const any = await CommitteeReview.exists({ caseId, "members.user": user.id });
      throw any ? AppError.badRequest("This review is closed — there is nothing left to vote on.") : AppError.forbidden("You are not on the review panel for this case.");
    }
    if (review.status !== "voting") throw AppError.badRequest("The solution is still being prepared. Please try again in a moment.");

    const complaint = await Complaint.findById(review.complaint).select("status").lean();
    if (complaint?.status === COMPLAINT_STATUS.RESOLVED) {
      throw AppError.badRequest("This case has already been resolved by the Registrar, so the review is closed.");
    }

    const seat = review.members.find((m) => sameId(m.user, user.id));
    const round = review.rounds[review.rounds.length - 1];
    const now = new Date();
    const existing = round.votes.find((v) => sameId(v.user, user.id));
    const sameCheckedReason = Boolean(existing && existing.decision === "disagree" && existing.aiCheck && existing.aiCheck.reason === text && existing.aiCheck.status !== "checking");
    if (existing) {
      existing.decision = d;
      existing.reason = text || undefined;
      existing.votedAt = now;
      existing.changed = (existing.changed || 0) + 1;
    } else {
      round.votes.push({ user: user.id, name: seat.name, decision: d, reason: text || undefined, votedAt: now });
    }
    // The AI agent checks every new or changed "disagree" reason (see runObjectionChecks).
    const target = existing || round.votes[round.votes.length - 1];
    let needsCheck = false;
    if (d === "disagree" && !sameCheckedReason) {
      target.aiCheck = { status: env.ai.checkObjections ? "checking" : "unchecked", reason: text };
      needsCheck = env.ai.checkObjections;
    } else if (d === "agree") {
      target.aiCheck = undefined;
    }
    const copy = round.copies.find((c) => sameId(c.user, user.id));
    if (copy && !copy.viewedAt) copy.viewedAt = now; // voting implies they've read it

    const unanimous = review.members.every((m) => round.votes.some((v) => sameId(v.user, m.user) && v.decision === "agree"));
    if (unanimous) {
      const content = round.proposal?.content || {};
      round.result = "agreed";
      round.closedAt = now;
      review.status = "agreed";
      review.finalDecision = {
        outcomeCode: content.recommendedOutcome,
        outcomeLabel: caseSolution.OUTCOME_LABELS[content.recommendedOutcome] || content.recommendedOutcome,
        text: content.proposedResolution,
        decidedAt: now,
        round: round.number,
        panel: review.members.map((m) => ({
          name: m.name,
          designation: m.designation || ((content.panel || []).find((p) => p.name === m.name) || {}).designation || "",
          committeeRole: m.committeeRole,
        })),
      };
    }
    await review.save();
    return { review, round, seat, unanimous, needsCheck };
  });
  if (result.needsCheck) scheduleObjectionCheck(result.review._id);

  await audit.record(user, "case.review_vote", "Complaint", caseId, { decision: d, round: result.round.number });

  if (result.unanimous) {
    await applyFinalDecision(result.review);
  } else if (d === "disagree") {
    emailAdmins(
      `Case ${caseId}: a review member disagreed`,
      `${result.seat.name} disagreed with the proposed solution (round ${result.round.number}) and gave a reason.\n\n` +
        (env.ai.checkObjections ? "The AI agent is checking the reason against the evidence and the rules; a valid reason is added to the proposal automatically and the panel votes again.\n\n" : "") +
        `Open the case to read the reasons${env.ai.checkObjections ? "" : " and revise the proposal"}: ${appUrl(`/admin/complaints/${encodeURIComponent(caseId)}`)}`
    ).catch(() => {});
  }
  return getCaseReview(caseId, user);
}

/** Unanimous → record the agreed proposal as the case's final decision. */
async function applyFinalDecision(review) {
  const complaintService = require("./complaint.service"); // lazy: complaint.service also requires this file
  const fd = review.finalDecision;
  const panelActor = { id: null, name: `${review.committee} review panel`, role: ROLES.COMMITTEE_MEMBER };
  const majority = fd.method === "majority";
  const deciders = majority ? review.members.filter((m) => (fd.panel || []).some((p) => p.name === m.name)) : review.members;
  const names = deciders.map((m) => m.name);
  try {
    await complaintService.updateComplaint(
      review.caseId,
      { caseOutcomeCode: fd.outcomeCode, status: OUTCOME_TO_STATUS[fd.outcomeCode] || COMPLAINT_STATUS.UNDER_INVESTIGATION, outcome: `${fd.outcomeLabel} — ${fd.text}` },
      panelActor
    );
    // Who decided: how many members, with designations and committee roles.
    const decidedBy = await decisionRecord.record(review.caseId, {
      people: deciders.map((m) => ({ user: m.user, name: m.name, designation: m.designation, committeeRole: m.committeeRole, department: m.department })),
      committee: review.committee,
      method: majority ? "majority-panel" : "unanimous-panel",
      round: fd.round,
      decidedAt: fd.decidedAt,
      dissent: majority ? (fd.dissent || []).map((d) => ({ user: d.user, name: d.name, designation: d.designation, committeeRole: d.committeeRole, reason: d.reason })) : null,
      panelSize: review.members.length,
    });
    if (decidedBy) {
      await CommitteeReview.updateOne(
        { _id: review._id },
        { $set: { "finalDecision.panel": decidedBy.members.map((m) => ({ name: m.name, designation: m.designation, committeeRole: m.committeeRole })) } }
      ).catch(() => {});
    }
    await complaintService.addTimelineEntry(
      review.caseId,
      `Final decision recorded (round ${fd.round}). Outcome: ${fd.outcomeLabel}. ${
        decidedBy ? decisionRecord.decidedByText(decidedBy) : `All ${PANEL_SIZE} review members (${listNames(names)}) agreed.`
      }`,
      panelActor
    );
    await audit.record(panelActor, "case.review_final_decision", "Complaint", review.caseId, { outcome: fd.outcomeCode, round: fd.round, members: names, method: majority ? "majority" : "unanimous" });
  } catch (err) {
    logger.error(`Recording the final decision for ${review.caseId} failed: ${err.message}`);
  }
  const link = appUrl(`/admin/complaints/${encodeURIComponent(review.caseId)}`);
  const kind = majority ? "majority" : "unanimous";
  const summary = majority
    ? `${names.length} of ${review.members.length} review members of ${review.committee} agreed (round ${fd.round}); the dissent is recorded with the decision. Recorded by ${fd.recordedByName || "the Registrar"}.`
    : `All ${PANEL_SIZE} review members of ${review.committee} agreed with the proposed solution (round ${fd.round}).`;
  emailAdmins(`Case ${review.caseId}: ${kind} decision recorded`, `${summary} The final decision has been recorded on the case.\n\n${link}`).catch(() => {});
  emailUsers(
    review.members.map((m) => m.user),
    `Case ${review.caseId}: the panel reached a ${kind} decision`,
    `${summary} The final decision has been recorded on the case.\n\n${appUrl(`/committee/reviews?case=${encodeURIComponent(review.caseId)}`)}`
  ).catch(() => {});
}

/** Admin or the panel lead revises the proposal → a new round. mode: "ai" (AI revises using the reasons) | "manual". */
async function revise(caseId, actor, { mode, instructions, content }) {
  const m = String(mode || "");
  if (!["ai", "manual"].includes(m)) throw AppError.badRequest('Choose how to revise: "ai" or "manual".');
  const note = String(instructions || "").trim().slice(0, 1000);

  let manualSolution = null;
  if (m === "manual") {
    const resolution = String(content?.proposedResolution || "").trim();
    if (resolution.length < 20) throw AppError.badRequest("Write the revised proposed resolution (at least 20 characters).");
    if (!["upheld", "no_violation", "escalate"].includes(content?.recommendedOutcome)) throw AppError.badRequest("Choose the recommended finding.");
  }

  const review = await withRetry(async () => {
    const r = await CommitteeReview.findOne({ caseId, status: { $in: ACTIVE } }).sort({ startedAt: -1 });
    if (!r) throw AppError.badRequest("There is no open review for this case.");
    const lead = leadSeat(r);
    if (actor.role !== ROLES.ADMIN && !(lead && sameId(lead.user, actor.id))) {
      throw AppError.forbidden("Only the Registrar or the panel's Chairperson can revise the proposal.");
    }
    if (r.status !== "voting") throw AppError.badRequest("A revision is already being prepared.");

    const current = r.rounds[r.rounds.length - 1];
    if (m === "manual" && !manualSolution) {
      const base = current?.proposal?.content ? JSON.parse(JSON.stringify(current.proposal.content)) : {};
      const objections = current.votes.filter((v) => v.decision === "disagree").map((v) => `${v.name}: ${v.reason}`);
      manualSolution = await caseSolution.saveEdited(caseId, actor, {
        ...base,
        ...content,
        revisionSummary: `Edited by ${actor.name}${note ? ` — ${note}` : ""}.${objections.length ? ` Objections considered: ${objections.join(" | ")}` : ""}`,
      });
    }
    current.result = "revised";
    current.closedAt = new Date();
    if (m === "manual") {
      pushRound(r, manualSolution, { mode: "manual", byName: actor.name, note });
    } else {
      r.status = "preparing";
      r.pendingRevision = { mode: "ai", byName: actor.name, note };
    }
    await r.save();
    return r;
  });

  await audit.record(actor, "case.review_revised", "Complaint", caseId, { mode: m, note });
  if (m === "ai") prepareInBackground(review._id, actor);
  else notifyRoundOpened(review, review.rounds[review.rounds.length - 1]);
  return getCaseReview(caseId, actor);
}

/** Admin asks the AI agent for a (new) suggestion when no review is running. */
async function regenerateSolution(caseId, actor, { instructions } = {}) {
  await loadComplaint(caseId);
  const active = await CommitteeReview.exists({ caseId, status: { $in: ACTIVE } });
  if (active) throw AppError.badRequest('A review is running — use "Revise the proposal" so the members vote on the new version.');
  const existing = await caseSolution.getSolution(caseId);
  const opts = existing?.content && instructions ? { previous: existing.content, instructions } : {};
  setImmediate(() => caseSolution.generate(caseId, actor, opts).catch((err) => logger.warn(`Regenerating ${caseId}: ${err.message}`)));
  return { status: "generating" };
}

// ---------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------

function proposalView(p) {
  if (!p) return null;
  const content = p.content ? JSON.parse(JSON.stringify(p.content)) : null;
  return {
    content,
    version: p.version,
    source: p.source,
    model: p.model || null,
    aiNote: p.aiNote || null,
    outcomeLabel: content?.recommendedOutcome ? caseSolution.OUTCOME_LABELS[content.recommendedOutcome] : null,
  };
}

function roundView(round, review) {
  const votes = review.members.map((m) => {
    const v = round.votes.find((x) => sameId(x.user, m.user));
    const c = round.copies.find((x) => sameId(x.user, m.user));
    return {
      memberId: String(m.user),
      name: m.name,
      committeeRole: m.committeeRole,
      seat: m.seat,
      decision: v?.decision || null,
      reason: v?.reason || null,
      votedAt: v?.votedAt || null,
      changed: v?.changed || 0,
      aiCheck: v?.aiCheck ? JSON.parse(JSON.stringify(v.aiCheck)) : null,
      designation: m.designation || null,
      deliveredAt: c?.deliveredAt || null,
      viewedAt: c?.viewedAt || null,
    };
  });
  return {
    number: round.number,
    openedAt: round.openedAt,
    closedAt: round.closedAt || null,
    result: round.result,
    revisionMode: round.revisionMode,
    revisedByName: round.revisedByName || null,
    revisionNote: round.revisionNote || null,
    proposal: proposalView(round.proposal),
    votes,
    tally: {
      agree: votes.filter((v) => v.decision === "agree").length,
      disagree: votes.filter((v) => v.decision === "disagree").length,
      pending: votes.filter((v) => !v.decision).length,
    },
  };
}

function reviewView(review, viewer) {
  const lead = leadSeat(review);
  const current = review.rounds[review.rounds.length - 1] || null;
  const mySeat = review.members.find((m) => sameId(m.user, viewer?.id));
  const myVote = current && mySeat ? current.votes.find((v) => sameId(v.user, viewer.id)) : null;
  const isLead = Boolean(mySeat && lead && sameId(lead.user, mySeat.user));
  return {
    id: String(review._id),
    caseId: review.caseId,
    committee: review.committee,
    status: review.status,
    auto: review.auto,
    startedByName: review.startedByName,
    startedAt: review.startedAt,
    panelSize: PANEL_SIZE,
    members: review.members.map((m) => ({
      id: String(m.user),
      name: m.name,
      committeeRole: m.committeeRole,
      onCommittee: m.onCommittee !== false,
      seat: m.seat,
      isLead: Boolean(lead && sameId(lead.user, m.user)),
      isYou: sameId(m.user, viewer?.id),
      designation: m.designation || null,
      department: m.department || null,
    })),
    compositionChecks: law.compositionChecks(review.members.map((m) => ({ name: m.name, designation: m.designation, committeeRole: m.committeeRole, gender: m.gender }))),
    checkingObjections: Boolean(current && current.votes.some((v) => v.aiCheck?.status === "checking")),
    objectionChecksOn: env.ai.checkObjections,
    currentRound: current ? roundView(current, review) : null,
    previousRounds: review.rounds.slice(0, -1).reverse().map((r) => roundView(r, review)),
    preparing: review.status === "preparing" ? { mode: review.pendingRevision?.mode || "initial", byName: review.pendingRevision?.byName || null, auto: Boolean(review.pendingRevision?.auto) } : null,
    finalDecision: review.status === "agreed" ? JSON.parse(JSON.stringify(review.finalDecision || {})) : null,
    cancelled: review.status === "cancelled" ? { at: review.cancelledAt, byName: review.cancelledByName, reason: review.cancelledReason } : null,
    you: mySeat ? { seat: mySeat.seat, isLead, vote: myVote ? { decision: myVote.decision, reason: myVote.reason || null, votedAt: myVote.votedAt } : null } : null,
    canVote: review.status === "voting" && Boolean(mySeat),
    canRevise: review.status === "voting" && (viewer?.role === ROLES.ADMIN || isLead),
    majority: majorityState(review, viewer),
  };
}

/**
 * HEC Policy (Revised 2025) §8.7: decisions are unanimous or by majority,
 * with any dissent recorded. When every member has voted in the current
 * round, at least a majority agree, and every disagreeing reason has been
 * checked and NOT accepted (accepted points are added in a new round
 * instead), the Registrar or the panel's Chairperson can record the majority
 * decision.
 */
function majorityState(review, viewer) {
  const current = review.rounds[review.rounds.length - 1];
  if (review.status !== "voting" || !current) return { available: false };
  const votes = review.members.map((m) => current.votes.find((v) => sameId(v.user, m.user)));
  const agree = votes.filter((v) => v?.decision === "agree").length;
  const disagree = votes.filter((v) => v?.decision === "disagree");
  const needed = Math.floor(review.members.length / 2) + 1;
  const lead = leadSeat(review);
  const allowed = viewer?.role === ROLES.ADMIN || Boolean(lead && sameId(lead.user, viewer?.id));
  let blocker = null;
  if (votes.some((v) => !v?.decision)) blocker = "Waiting for every member to vote.";
  else if (agree < needed) blocker = `A majority needs ${needed} members to agree.`;
  else if (!disagree.length) blocker = "Everyone agrees — the decision is recorded automatically.";
  else if (disagree.some((v) => v.aiCheck?.status === "checking")) blocker = "The AI agent is still checking the dissenting reason.";
  else if (disagree.some((v) => v.aiCheck && ACCEPTED_CHECKS.includes(v.aiCheck.status))) blocker = "A dissenting reason was accepted, so it is being added to a revised proposal.";
  return { available: !blocker, allowed, agree, disagree: disagree.length, needed, blocker };
}

/** Admin or the panel's Chairperson records a majority decision; the dissent is kept with it. */
async function recordMajority(caseId, actor, note) {
  const review = await withRetry(async () => {
    const r = await CommitteeReview.findOne({ caseId, status: { $in: ACTIVE } }).sort({ startedAt: -1 });
    if (!r) throw AppError.badRequest("There is no open review for this case.");
    const state = majorityState(r, actor);
    if (!state.allowed) throw AppError.forbidden("Only the Registrar or the panel's Chairperson can record a majority decision.");
    if (!state.available) throw AppError.badRequest(state.blocker || "A majority decision can't be recorded yet.");
    const round = r.rounds[r.rounds.length - 1];
    const content = round.proposal?.content || {};
    const now = new Date();
    const agreeing = r.members.filter((m) => round.votes.some((v) => sameId(v.user, m.user) && v.decision === "agree"));
    const dissenting = r.members
      .map((m) => ({ m, v: round.votes.find((v) => sameId(v.user, m.user) && v.decision === "disagree") }))
      .filter((x) => x.v);
    round.result = "majority";
    round.closedAt = now;
    r.status = "agreed";
    r.finalDecision = {
      outcomeCode: content.recommendedOutcome,
      outcomeLabel: caseSolution.OUTCOME_LABELS[content.recommendedOutcome] || content.recommendedOutcome,
      text: content.proposedResolution,
      decidedAt: now,
      round: round.number,
      method: "majority",
      panel: agreeing.map((m) => ({ name: m.name, designation: m.designation || "", committeeRole: m.committeeRole })),
      dissent: dissenting.map(({ m, v }) => ({ user: m.user, name: m.name, designation: m.designation || "", committeeRole: m.committeeRole, reason: v.reason || "" })),
      recordedByName: actor.name,
      note: String(note || "").trim().slice(0, 500) || undefined,
    };
    await r.save();
    return r;
  });
  await audit.record(actor, "case.review_majority_decision", "Complaint", caseId, {
    round: review.finalDecision.round,
    agree: review.finalDecision.panel.length,
    dissent: review.finalDecision.dissent.map((d) => d.name),
  });
  await applyFinalDecision(review);
  return getCaseReview(caseId, actor);
}

function caseInfo(complaint, viewer) {
  const c = hecPolicy.redactComplaintForViewer(complaint, viewer);
  return {
    id: c.caseId,
    category: c.category,
    department: c.department,
    status: c.status,
    priority: c.priority,
    committee: c.committee,
    dateFiled: c.dateFiled,
    deadline: c.deadline,
    filedBy: c.filedBy,
    filedAgainst: { role: c.filedAgainst?.role },
    description: c.description,
    evidence: (c.evidence || []).map((e) => ({ label: e.label, fileId: e.fileId || null, mimeType: e.mimeType || null })),
    outcome: c.outcome || null,
  };
}

/** Everything the case page (admin) or the review page (panel member) shows. */
async function getCaseReview(caseId, viewer) {
  const complaint = await loadComplaint(caseId);
  const isAdmin = viewer?.role === ROLES.ADMIN;
  const reviews = await CommitteeReview.find({ caseId: complaint.caseId }).sort({ startedAt: -1 }).limit(10);

  let review = reviews[0] || null;
  if (!isAdmin) {
    review = reviews.find((r) => r.members.some((m) => sameId(m.user, viewer?.id))) || null;
    if (!review) throw AppError.forbidden("You are not on the review panel for this case.");
  }

  // Self-heal: a server restart can interrupt a review that was being prepared.
  if (review && review.status === "preparing" && Date.now() - new Date(review.updatedAt).getTime() > 2 * 60 * 1000) {
    prepareInBackground(review._id, { name: "System", role: "System" });
  }

  if (review) await hydrateDesignations(review);
  const solution = caseSolution.solutionView(await caseSolution.getSolution(complaint.caseId));
  const data = {
    newEvidenceSinceProposal: await newEvidenceSince(complaint, review),
    caseId: complaint.caseId,
    committee: complaint.committee,
    caseStatus: complaint.status,
    committeeAssigned: committeeAssigned(complaint),
    panelSize: PANEL_SIZE,
    solution,
    review: review ? reviewView(review, viewer) : null,
    case: caseInfo(complaint, viewer),
  };
  if (isAdmin) {
    data.history = reviews
      .filter((r) => !review || String(r._id) !== String(review._id))
      .map((r) => ({ id: String(r._id), committee: r.committee, status: r.status, startedAt: r.startedAt, cancelledReason: r.cancelledReason || null, rounds: r.rounds.length }));
    data.panelOptions = committeeAssigned(complaint) ? await panelOptions(complaint) : null;
  }
  return data;
}

/** Committee console: every review this member sits on, those needing their vote first. */
async function myReviews(user) {
  const reviews = await CommitteeReview.find({ "members.user": user.id }).sort({ startedAt: -1 }).limit(100);
  if (!reviews.length) return [];
  const complaints = await Complaint.find({ _id: { $in: reviews.map((r) => r.complaint) } }).lean();
  const byId = new Map(complaints.map((c) => [String(c._id), c]));

  // A case can have several reviews (e.g. restarted); show the newest one per case.
  const seen = new Set();
  const out = [];
  for (const r of reviews) {
    if (seen.has(r.caseId)) continue;
    seen.add(r.caseId);
    const c = byId.get(String(r.complaint));
    if (!c) continue;
    await hydrateDesignations(r);
    const view = reviewView(r, user);
    out.push({
      ...view,
      needsMyVote: view.canVote && !view.you?.vote,
      case: caseInfo(c, user),
    });
  }
  const rank = (x) => (x.needsMyVote ? 0 : x.status === "voting" || x.status === "preparing" ? 1 : x.status === "agreed" ? 2 : 3);
  return out.sort((a, b) => rank(a) - rank(b));
}

async function myPendingCount(user) {
  const reviews = await CommitteeReview.find({ "members.user": user.id, status: "voting" }).select("rounds members").lean();
  return reviews.filter((r) => {
    const current = r.rounds[r.rounds.length - 1];
    return current && !current.votes.some((v) => sameId(v.user, user.id));
  }).length;
}

/** For the PDF: loads the round (or the standalone solution) and checks access; marks a member's copy as opened. */
async function getPdfSource(caseId, viewer, roundNumber) {
  const complaint = await loadComplaint(caseId);
  const isAdmin = viewer?.role === ROLES.ADMIN;
  const reviews = await CommitteeReview.find({ caseId: complaint.caseId }).sort({ startedAt: -1 }).limit(10);
  const review = isAdmin ? reviews[0] || null : reviews.find((r) => r.members.some((m) => sameId(m.user, viewer?.id))) || null;
  if (!isAdmin && !review) throw AppError.forbidden("You are not on the review panel for this case.");

  if (review && review.rounds.length) {
    const n = Number(roundNumber) || review.rounds.length;
    const round = review.rounds.find((r) => r.number === n);
    if (!round) throw AppError.notFound("That review round doesn't exist.");
    const seat = review.members.find((m) => sameId(m.user, viewer?.id));
    if (seat && n === review.rounds.length) {
      await withRetry(async () => {
        const fresh = await CommitteeReview.findById(review._id);
        const r = fresh?.rounds.find((x) => x.number === n);
        const copy = r?.copies.find((c) => sameId(c.user, viewer.id));
        if (copy && !copy.viewedAt) {
          copy.viewedAt = new Date();
          await fresh.save();
        }
      }).catch(() => {});
    }
    const previous = review.rounds.find((r) => r.number === n - 1);
    return {
      complaint,
      review,
      round,
      seat,
      proposal: proposalView(round.proposal),
      objections: previous
        ? previous.votes.filter((v) => v.decision === "disagree").map((v) => ({ name: v.name, reason: v.reason, aiCheck: v.aiCheck ? JSON.parse(JSON.stringify(v.aiCheck)) : null }))
        : [],
    };
  }

  const solution = caseSolution.solutionView(await caseSolution.getSolution(complaint.caseId));
  if (!solution || solution.status !== "ready") throw AppError.badRequest("There is no suggested solution for this case yet.");
  return { complaint, review: null, round: null, seat: null, proposal: { ...solution }, objections: [] };
}

// ---------------------------------------------------------------------
// Panel designations, the evidence-aware first proposal, and the AI
// agent's check of "disagree" reasons
// ---------------------------------------------------------------------

/** Fills in designations for panels created before they were stored (in memory only). */
async function hydrateDesignations(review) {
  const users = await User.find({ _id: { $in: review.members.map((m) => m.user) } }).select("designation department gender").lean();
  for (const m of review.members) {
    const u = users.find((x) => sameId(x._id, m.user));
    if (!m.designation && u?.designation) m.designation = u.designation;
    if (!m.department && u?.department && u.department !== "—") m.department = u.department;
    if (u?.gender) m.gender = u.gender; // always current, for the composition check
  }
  return review;
}

/** The panel as the AI agent sees it: name, designation, department, committee role. */
async function panelOf(review) {
  await hydrateDesignations(review);
  return review.members.map((m) => ({ name: m.name, designation: m.designation || "", department: m.department || "", committeeRole: m.committeeRole || "Member", gender: m.gender || "" }));
}

const samePanel = (a = [], b = []) => a.length === b.length && a.every((x, i) => x.name === b[i].name && (x.designation || "") === (b[i].designation || ""));

/**
 * The proposal the panel votes on first. Regenerated when the stored one
 * was made before the latest evidence arrived, without examining the
 * evidence, or for a different panel — so round 1 always reflects the
 * full file and the members' designations.
 */
async function initialSolution(caseId, actor, panel) {
  const existing = await caseSolution.getSolution(caseId);
  const complaint = await Complaint.findOne({ caseId }).lean();
  const latest = complaint ? await aiEvidence.latestEvidenceAt(complaint) : null;
  const c = existing?.content;
  const upToDate =
    existing?.status === "ready" &&
    c?.evidenceReviewed &&
    samePanel(c.panel || [], panel) &&
    (!latest || new Date(existing.generatedAt).getTime() >= latest.getTime());
  if (upToDate) return existing;
  return caseSolution.generate(caseId, actor, { panel });
}

/** Has anything been added to the file since the current proposal was put to the panel? */
async function newEvidenceSince(complaint, review) {
  if (!review || review.status !== "voting") return false;
  const current = review.rounds[review.rounds.length - 1];
  const latest = await aiEvidence.latestEvidenceAt(complaint);
  return Boolean(latest && current && latest.getTime() > new Date(current.openedAt).getTime());
}

/** Objections for an AI revision: accepted ones are added; ones the AI rejected (and nobody overrode) are not. */
function objectionsForRevision(round) {
  return (round?.votes || [])
    .filter((v) => v.decision === "disagree")
    .map((v) => {
      const c = v.aiCheck || null;
      return {
        name: v.name,
        reason: v.reason,
        accepted: !c || c.status !== "not_valid",
        acceptedPoints: c?.status === "overridden" ? [v.reason] : c?.acceptedPoints || [],
        rejectedPoints: c?.status === "overridden" ? [] : c?.rejectedPoints || [],
        explanation: c?.explanation || "",
        overriddenBy: c?.status === "overridden" ? c.overriddenByName : undefined,
      };
    });
}

/** Marks the accepted objections of the round being revised as added to the decision. */
function markIncorporated(review) {
  const last = review.rounds[review.rounds.length - 1];
  for (const v of last?.votes || []) {
    if (v.decision === "disagree" && v.aiCheck && ACCEPTED_CHECKS.includes(v.aiCheck.status)) {
      v.aiCheck.incorporated = true;
      v.aiCheck.incorporatedInRound = review.rounds.length + 1;
    }
  }
}

const objectionJobs = new Map(); // reviewId -> { again }

/** Runs the reason checks for a review in the background, one review at a time. */
function scheduleObjectionCheck(reviewId) {
  const key = String(reviewId);
  const job = objectionJobs.get(key);
  if (job) {
    job.again = true;
    return;
  }
  const state = { again: false };
  objectionJobs.set(key, state);
  setImmediate(async () => {
    try {
      do {
        state.again = false;
        await runObjectionChecks(key);
      } while (state.again);
    } catch (err) {
      logger.error(`Checking review reasons for ${key} failed: ${err.message}`);
    } finally {
      objectionJobs.delete(key);
    }
  });
}

/** Checks every pending "disagree" reason in the current round, then adds the accepted ones to the decision. */
async function runObjectionChecks(reviewId) {
  for (let guard = 0; guard < 10; guard += 1) {
    const review = await CommitteeReview.findById(reviewId);
    if (!review || review.status !== "voting") return;
    const round = review.rounds[review.rounds.length - 1];
    const pending = round?.votes.find((v) => v.decision === "disagree" && v.aiCheck?.status === "checking");
    if (!pending) break;

    const complaint = await Complaint.findById(review.complaint).lean();
    const panel = await panelOf(review);
    const seat = review.members.find((m) => sameId(m.user, pending.user));
    const checkedReason = pending.aiCheck.reason;
    const result = await objectionCheck.checkObjection(
      complaint,
      JSON.parse(JSON.stringify(round.proposal?.content || {})),
      { name: pending.name, reason: checkedReason, designation: (panel.find((p) => p.name === pending.name) || {}).designation, committeeRole: seat?.committeeRole },
      { others: round.votes.filter((v) => !sameId(v.user, pending.user)).map((v) => ({ name: v.name, decision: v.decision, reason: v.reason })) }
    );

    const saved = await withRetry(async () => {
      const fresh = await CommitteeReview.findById(reviewId);
      if (!fresh || fresh.status !== "voting" || fresh.rounds.length !== review.rounds.length) return false;
      const v = fresh.rounds[fresh.rounds.length - 1].votes.find((x) => sameId(x.user, pending.user));
      // The member changed their vote or reason meanwhile — that version gets its own check.
      if (!v || v.decision !== "disagree" || v.aiCheck?.status !== "checking" || v.aiCheck.reason !== checkedReason) return false;
      v.aiCheck = { ...result, reason: checkedReason };
      await fresh.save();
      return true;
    });
    if (!saved) continue;

    await audit.record(AI_ACTOR, "case.review_reason_checked", "Complaint", review.caseId, {
      member: pending.name,
      round: round.number,
      verdict: result.status,
      source: result.source,
    });
    emailUsers(
      [pending.user],
      `Case ${review.caseId}: your reason for disagreeing has been checked`,
      `The AI agent has checked the reason you gave for disagreeing with the proposed solution (round ${round.number}).\n\n` +
        (ACCEPTED_CHECKS.includes(result.status)
          ? "It was accepted and is being added to the proposal. The revised version will come back to the panel for a new vote.\n\n"
          : "It was not accepted. The explanation is on the review page; you can agree, or give a different reason. The Registrar or the Chairperson can still accept your reason.\n\n") +
        `${appUrl(`/committee/reviews?case=${encodeURIComponent(review.caseId)}`)}`
    ).catch(() => {});
  }
  await autoReviseIfAccepted(reviewId);
}

/** When every reason in the round has been checked and at least one was accepted, the AI agent revises the proposal → next round. */
async function autoReviseIfAccepted(reviewId) {
  const started = await withRetry(async () => {
    const r = await CommitteeReview.findById(reviewId);
    if (!r || r.status !== "voting") return null;
    const current = r.rounds[r.rounds.length - 1];
    if (!current || current.votes.some((v) => v.decision === "disagree" && v.aiCheck?.status === "checking")) return null;
    const accepted = current.votes.filter((v) => v.decision === "disagree" && v.aiCheck && ACCEPTED_CHECKS.includes(v.aiCheck.status) && !v.aiCheck.incorporated);
    if (!accepted.length) return null;
    current.result = "revised";
    current.closedAt = new Date();
    r.status = "preparing";
    r.pendingRevision = { mode: "ai", byName: AI_ACTOR.name, note: "", auto: true };
    await r.save();
    return { caseId: r.caseId, names: accepted.map((v) => v.name), round: current.number };
  });
  if (!started) return;
  await audit.record(AI_ACTOR, "case.review_auto_revised", "Complaint", started.caseId, { round: started.round, accepted: started.names });
  prepareInBackground(reviewId, AI_ACTOR);
}

/** The Registrar or the panel's Chairperson accepts a reason the AI agent didn't — it is then added to the decision. */
async function acceptObjection(caseId, actor, memberId, note) {
  const review = await withRetry(async () => {
    const r = await CommitteeReview.findOne({ caseId, status: { $in: ACTIVE } }).sort({ startedAt: -1 });
    if (!r) throw AppError.badRequest("There is no open review for this case.");
    const lead = leadSeat(r);
    if (actor.role !== ROLES.ADMIN && !(lead && sameId(lead.user, actor.id))) {
      throw AppError.forbidden("Only the Registrar or the panel's Chairperson can accept a reason the AI agent didn't.");
    }
    if (r.status !== "voting") throw AppError.badRequest("A revision is already being prepared.");
    const current = r.rounds[r.rounds.length - 1];
    const v = current.votes.find((x) => sameId(x.user, memberId));
    if (!v || v.decision !== "disagree") throw AppError.badRequest("That member hasn't disagreed in this round.");
    if (v.aiCheck && ACCEPTED_CHECKS.includes(v.aiCheck.status)) throw AppError.badRequest("This reason has already been accepted.");
    if (v.aiCheck?.status === "checking") throw AppError.badRequest("The AI agent is still checking this reason — try again in a moment.");
    const prior = v.aiCheck ? (typeof v.aiCheck.toObject === "function" ? v.aiCheck.toObject() : { ...v.aiCheck }) : {};
    v.aiCheck = {
      ...prior,
      status: "overridden",
      reason: v.reason,
      overriddenByName: actor.name,
      overrideNote: String(note || "").trim().slice(0, 500) || undefined,
    };
    await r.save();
    return r;
  });
  const member = review.members.find((m) => sameId(m.user, memberId));
  await audit.record(actor, "case.review_reason_accepted", "Complaint", caseId, { member: member?.name });
  scheduleObjectionCheck(review._id); // → adds it to the decision
  return getCaseReview(caseId, actor);
}

module.exports = {
  _majorityState: majorityState, // exported for unit tests
  PANEL_SIZE,
  startReview,
  onCommitteeAssigned,
  vote,
  revise,
  regenerateSolution,
  getCaseReview,
  myReviews,
  myPendingCount,
  getPdfSource,
  leadSeat,
  acceptObjection,
  recordMajority,
  _internal: { panelOptions, resolveSeats, prepareRound, runObjectionChecks, objectionsForRevision },
};
