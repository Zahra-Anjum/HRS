const Committee = require("../models/Committee");
const Complaint = require("../models/Complaint");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const audit = require("./audit.service");
const settingsService = require("./settings.service");
const hecPolicy = require("../utils/hecPolicy");
const { ROLES, COMPLAINT_STATUS, USER_STATUS } = require("../config/constants");
const signIns = require("./signIns.service");
const { Types } = require("mongoose");

async function getCommittees() {
  const committees = await Committee.find().sort({ createdAt: 1 }).lean();
  // Which members have actually registered / signed in (the rest are unused
  // demo accounts or names typed in without an account).
  const lastSeen = await signIns.lastSignIns(committees.flatMap((c) => (c.members || []).map((m) => m.user)));

  // Enrich each committee with live case counts, the way the frontend's
  // static mock fields (activeCases, resolvedCases, avgResolutionDays) did.
  const results = await Promise.all(
    committees.map(async (c) => {
      const [activeCases, resolvedCases] = await Promise.all([
        Complaint.countDocuments({
          committee: c.name,
          status: { $in: [COMPLAINT_STATUS.PENDING_REVIEW, COMPLAINT_STATUS.UNDER_INVESTIGATION, COMPLAINT_STATUS.OVERDUE] },
        }),
        Complaint.find({ committee: c.name, status: COMPLAINT_STATUS.RESOLVED }).select("dateFiled decisionDate updatedAt").lean(),
      ]);

      const days = resolvedCases.map((r) => hecPolicy.daysBetween(r.dateFiled, r.decisionDate || r.updatedAt));
      const avgResolutionDays = days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : 0;

      const { _id, __v, ...rest } = c;
      rest.members = (rest.members || []).map((m) => ({ ...m, signedIn: Boolean(m.user && lastSeen.has(String(m.user))) }));
      const notSignedIn = rest.members.filter((m) => !m.signedIn).length;
      return {
        id: String(_id),
        ...rest,
        activeCases,
        resolvedCases: resolvedCases.length,
        avgResolutionDays,
        signedInOnly: signIns.filterOn(),
        notSignedIn,
        chairSignedIn: rest.members.some((m) => m.signedIn && /chair/i.test(m.role || "")),
      };
    })
  );
  return results;
}

/** Faculty / existing committee members eligible to chair a new committee. */
async function getEligibleChairs() {
  let rows = await User.find({ role: { $in: [ROLES.COMMITTEE_MEMBER, ROLES.FACULTY] } })
    .select("name email department role")
    .lean();
  // Name suggestions: only people who have registered or signed in.
  if (signIns.filterOn()) {
    const lastSeen = await signIns.lastSignIns(rows.map((u) => u._id));
    rows = rows.filter((u) => lastSeen.has(String(u._id)));
  }
  return rows.map(({ _id, __v, ...rest }) => ({ id: String(_id), ...rest }));
}

// ---------------------------------------------------------------------
// Members typed in by the Registrar
// ---------------------------------------------------------------------

function cleanMember(m) {
  const out = {
    name: String(m?.name || "").trim().replace(/\s+/g, " "),
    role: String(m?.role || "Member").trim() || "Member",
    department: String(m?.department || "").trim() || "—",
  };
  if (m?.user) out.user = String(m.user); // chosen from the list of committee-member accounts
  return out;
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Links each typed member to an existing Committee-member account with the
 * same name (case-insensitive), so they can see the committee's cases on
 * their dashboard. Names with no account — or more than one match — are
 * simply stored as names.
 */
async function linkAccounts(members) {
  return Promise.all(
    members.map(async (m) => {
      if (m.user) return m;
      const matches = await User.find({
        role: ROLES.COMMITTEE_MEMBER,
        name: { $regex: `^${escapeRegex(m.name)}$`, $options: "i" },
      })
        .select("_id")
        .limit(2)
        .lean();
      return matches.length === 1 ? { ...m, user: matches[0]._id } : m;
    })
  );
}

async function createCommittee(actor, payload) {
  const sla = await settingsService.getSla();
  let members = payload.members && payload.members.length ? payload.members.map(cleanMember).filter((m) => m.name || m.user) : [{ name: payload.chair, role: "Chairperson", department: "—" }];
  // Members are chosen from committee-member accounts that have signed in;
  // names and departments come from those accounts.
  members = await fromSignedInAccounts(members);

  if (payload.members) {
    const names = members.map((m) => m.name.toLowerCase());
    if (new Set(names).size !== names.length) throw AppError.badRequest("Each committee member can only be listed once.");
    const chairs = members.filter((m) => /chair/i.test(m.role));
    if (chairs.length > 1) throw AppError.badRequest("A committee can only have one Chairperson.");
    // The chair is whoever holds the Chairperson role in the roster.
    if (chairs.length === 1) payload.chair = chairs[0].name;
  }
  members = await linkAccounts(members);

  // HEC Sec. 4 composition check. If the caller supplied a full roster we
  // enforce it strictly; if only a chair was supplied (typical "create"
  // form), we still validate what the frontend will need to complete.
  if (payload.members) {
    const { minCommitteeMembers } = require("../config/env").hec;
    const check = hecPolicy.validateCommitteeComposition(members, minCommitteeMembers);
    if (!check.valid) throw AppError.badRequest(check.reason);
  }

  const existing = await Committee.findOne({ name: payload.name });
  if (existing) throw AppError.conflict("A committee with this name already exists.");

  const committee = await Committee.create({
    name: payload.name,
    scope: payload.scope,
    chair: payload.chair,
    members,
    appointmentRef: payload.appointmentRef ? String(payload.appointmentRef).trim() : undefined,
    appointmentDate: payload.appointmentDate ? new Date(payload.appointmentDate) : undefined,
  });

  await audit.record(actor, "committee.created", "Committee", committee.id, { name: committee.name });
  const withCounts = await getCommittees();
  return withCounts.find((c) => c.id === committee.id) || committee.toJSON();
}

/** Admin records the Vice Chancellor's appointment order for a committee (HEC §7.2). */
async function updateAppointment(actor, committeeId, payload = {}) {
  if (!Types.ObjectId.isValid(String(committeeId))) throw AppError.notFound("Committee not found.");
  const committee = await Committee.findById(committeeId);
  if (!committee) throw AppError.notFound("Committee not found.");
  committee.appointmentRef = payload.appointmentRef ? String(payload.appointmentRef).trim() : undefined;
  committee.appointmentDate = payload.appointmentDate ? new Date(payload.appointmentDate) : undefined;
  await committee.save();
  await audit.record(actor, "committee.appointment_recorded", "Committee", committee.id, { ref: committee.appointmentRef, date: committee.appointmentDate });
  const withCounts = await getCommittees();
  return withCounts.find((c) => c.id === committee.id);
}

/** Admin adds one named member to an existing committee. */
async function addMember(actor, committeeId, payload) {
  const committee = await Committee.findById(committeeId);
  if (!committee) throw AppError.notFound("Committee not found.");

  if (!payload?.name && !payload?.user) throw AppError.badRequest("Choose the member to add.");
  const [member] = await fromSignedInAccounts([cleanMember(payload)]);
  if (member.user && committee.members.some((m) => m.user && String(m.user) === String(member.user))) {
    throw AppError.conflict(`${member.name} is already on this committee.`);
  }
  if (committee.members.some((m) => m.name.toLowerCase() === member.name.toLowerCase())) {
    throw AppError.conflict(`${member.name} is already on this committee.`);
  }
  if (/chair/i.test(member.role) && committee.members.some((m) => /chair/i.test(m.role))) {
    throw AppError.badRequest("This committee already has a Chairperson.");
  }

  const [linked] = await linkAccounts([member]);
  committee.members.push(linked);
  await committee.save();

  await audit.record(actor, "committee.member_added", "Committee", committee.id, { name: member.name, role: member.role });
  const withCounts = await getCommittees();
  return withCounts.find((c) => c.id === committee.id);
}

/** Admin removes a member (never the Chairperson, never below the HEC minimum). */
async function removeMember(actor, committeeId, memberName) {
  const committee = await Committee.findById(committeeId);
  if (!committee) throw AppError.notFound("Committee not found.");

  const idx = committee.members.findIndex((m) => m.name.toLowerCase() === String(memberName || "").trim().toLowerCase());
  if (idx === -1) throw AppError.notFound("That person isn't on this committee.");
  if (/chair/i.test(committee.members[idx].role)) {
    throw AppError.badRequest("The Chairperson can't be removed. Form a new committee to change the chair.");
  }
  const { minCommitteeMembers } = require("../config/env").hec;
  if (committee.members.length - 1 < minCommitteeMembers) {
    throw AppError.badRequest(`A committee needs at least ${minCommitteeMembers} members under the HEC Policy on Protection Against Harassment (Revised 2025). Add someone first.`);
  }

  const [removed] = committee.members.splice(idx, 1);
  await committee.save();

  await audit.record(actor, "committee.member_removed", "Committee", committee.id, { name: removed.name });
  const withCounts = await getCommittees();
  return withCounts.find((c) => c.id === committee.id);
}

// ---------------------------------------------------------------------
// Choosing members from signed-in committee-member accounts
// ---------------------------------------------------------------------

const clean = (v) => (v && v !== "—" ? String(v).trim() : "");

/**
 * Admin: the people who can be put on a committee — accounts registered as
 * "Committee member" that have signed in at least once (unused demo
 * accounts are left out), not suspended. With their current committees.
 */
async function getMemberAccounts() {
  let users = await User.find({ role: ROLES.COMMITTEE_MEMBER, status: { $ne: USER_STATUS.SUSPENDED } })
    .select("name email department designation")
    .sort({ name: 1 })
    .lean();
  const lastSeen = await signIns.lastSignIns(users.map((u) => u._id));
  if (signIns.filterOn()) users = users.filter((u) => lastSeen.has(String(u._id)));
  const committees = await Committee.find({ "members.user": { $in: users.map((u) => u._id) } }).select("name members").lean();
  return users.map((u) => ({
    id: String(u._id),
    name: u.name,
    email: u.email,
    department: clean(u.department) || null,
    designation: clean(u.designation) || null,
    lastSignedInAt: lastSeen.get(String(u._id)) || null,
    committees: committees
      .map((c) => ({ name: c.name, role: (c.members.find((m) => m.user && String(m.user) === String(u._id)) || {}).role }))
      .filter((c) => c.role),
  }));
}

/**
 * Turns the Registrar's choices into committee members. A member chosen from the
 * list carries the account id; the name and department are taken from that
 * account. Typed-in names (no account) are refused while
 * MEMBERS_SIGNED_IN_ONLY is on (the default).
 */
async function fromSignedInAccounts(members) {
  const ids = members.filter((m) => m.user).map((m) => String(m.user));
  if (ids.some((id) => !Types.ObjectId.isValid(id))) throw AppError.badRequest("One of the chosen accounts is not valid.");
  const users = ids.length ? await User.find({ _id: { $in: ids } }).select("name department role status").lean() : [];
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const lastSeen = signIns.filterOn() ? await signIns.lastSignIns(ids) : null;
  const seen = new Set();

  return members.map((m) => {
    if (!m.user) {
      if (signIns.filterOn()) {
        throw AppError.badRequest(
          `${m.name ? `"${m.name}" can't be added by name.` : "Every member must be chosen from the list."} Choose members from the committee members who have signed in to the portal.`
        );
      }
      return m;
    }
    const u = byId.get(String(m.user));
    if (!u) throw AppError.badRequest("One of the chosen people no longer has an account.");
    if (u.role !== ROLES.COMMITTEE_MEMBER) throw AppError.badRequest(`${u.name} isn't registered as a committee member.`);
    if (u.status === USER_STATUS.SUSPENDED) throw AppError.badRequest(`${u.name}'s account is suspended.`);
    if (lastSeen && !lastSeen.has(String(u._id))) {
      throw AppError.badRequest(`${u.name} hasn't signed in to the portal yet, so they can't be put on a committee until they do.`);
    }
    if (seen.has(String(u._id))) throw AppError.badRequest(`${u.name} is listed more than once.`);
    seen.add(String(u._id));
    return { name: u.name, role: m.role, department: clean(u.department) || clean(m.department) || "—", user: u._id };
  });
}

/**
 * Admin deletes a committee. Refused while it still has cases that aren't
 * resolved (reassign them first), so no open case is left without a
 * committee. Resolved cases keep the committee's name in their record, and
 * the audit log keeps the deleted roster.
 */
async function deleteCommittee(actor, committeeId) {
  if (!Types.ObjectId.isValid(String(committeeId))) throw AppError.notFound("Committee not found.");
  const committee = await Committee.findById(committeeId).lean();
  if (!committee) throw AppError.notFound("Committee not found.");

  const open = await Complaint.find({ committee: committee.name, status: { $ne: COMPLAINT_STATUS.RESOLVED } }).select("caseId").lean();
  if (open.length) {
    const list = open.slice(0, 5).map((c) => c.caseId).join(", ");
    throw AppError.badRequest(
      `${committee.name} still has ${open.length} case${open.length === 1 ? "" : "s"} that ${open.length === 1 ? "isn't" : "aren't"} resolved (${list}${open.length > 5 ? ", …" : ""}). ` +
        "Assign them to another committee first, then delete it."
    );
  }

  await Committee.deleteOne({ _id: committee._id });
  await audit.record(actor, "committee.deleted", "Committee", String(committee._id), {
    name: committee.name,
    scope: committee.scope,
    chair: committee.chair,
    members: (committee.members || []).map((m) => ({ name: m.name, role: m.role })),
    resolvedCases: await Complaint.countDocuments({ committee: committee.name, status: COMPLAINT_STATUS.RESOLVED }),
  });
  return { id: String(committee._id), name: committee.name };
}

/** Cases currently assigned to the signed-in committee member's committee(s). */
async function getAssignedCases(currentUser) {
  const committees = await Committee.find({ "members.user": currentUser.id }).select("name").lean();
  const committeeNames = committees.map((c) => c.name);
  if (!committeeNames.length) return [];

  const rows = await Complaint.find({
    committee: { $in: committeeNames },
    status: { $in: [COMPLAINT_STATUS.PENDING_REVIEW, COMPLAINT_STATUS.UNDER_INVESTIGATION, COMPLAINT_STATUS.OVERDUE, COMPLAINT_STATUS.RESOLVED] },
  })
    .sort({ deadline: 1 })
    .lean();

  return rows.map(({ _id, __v, ...rest }) => ({ id: rest.caseId, ...rest }));
}

module.exports = {
  getCommittees,
  getEligibleChairs,
  createCommittee,
  addMember,
  removeMember,
  getAssignedCases,
  getMemberAccounts,
  deleteCommittee,
  updateAppointment,
};
