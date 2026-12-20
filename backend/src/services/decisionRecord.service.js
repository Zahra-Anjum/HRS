// -----------------------------------------------------------------------
// Records WHO made a case's decision — how many committee members, with
// their designations and committee roles — on the complaint
// (Complaint.decidedBy), so every page, the timeline and the decision
// letter can say, e.g.:
//
//   "Decided unanimously by 3 committee members of Inquiry Committee A:
//    Dr. Ayesha Raza — Associate Professor, Chairperson; …"
// -----------------------------------------------------------------------

const Complaint = require("../models/Complaint");
const Committee = require("../models/Committee");
const User = require("../models/User");
const logger = require("../utils/logger");

const clean = (v) => (v && v !== "—" ? String(v).trim() : "");

/** One member as text: "Dr. Ayesha Raza — Associate Professor, Chairperson". */
function memberText(m) {
  const parts = [clean(m.designation), clean(m.committeeRole)].filter(Boolean);
  return `${m.name}${parts.length ? ` — ${parts.join(", ")}` : ""}`;
}

/** The whole record as one sentence (timeline, decision letter). */
function decidedByText(d) {
  if (!d?.members?.length) return "";
  const n = d.count || d.members.length;
  const who = `${n} committee member${n === 1 ? "" : "s"}${d.committee ? ` of ${d.committee}` : ""}`;
  const how =
    d.method === "unanimous-panel"
      ? `Decided unanimously by ${who}`
      : d.method === "majority-panel"
        ? `Decided by a majority of ${n} of ${d.panelSize || n + (d.dissent?.length || 0)} review members${d.committee ? ` of ${d.committee}` : ""}`
        : d.method === "member-report"
          ? `Decision recorded by ${who}`
          : `Decided by ${who}`;
  const dissent = d.dissent?.length ? ` Dissenting: ${d.dissent.map((x) => `${memberText(x)}${x.reason ? ` ("${x.reason}")` : ""}`).join("; ")}.` : "";
  return `${how}: ${d.members.map(memberText).join("; ")}.${dissent}`;
}

/**
 * Builds the member list with designations taken from each person's
 * profile and committee roles from the roster.
 * @param {Array<{ user?, name, designation?, committeeRole?, department? }>} people
 * @param {string} committeeName
 */
async function membersWithDesignations(people, committeeName) {
  const ids = people.map((p) => p.user).filter(Boolean);
  const [users, committee] = await Promise.all([
    ids.length ? User.find({ _id: { $in: ids } }).select("designation department").lean() : [],
    committeeName ? Committee.findOne({ name: committeeName }).select("members").lean() : null,
  ]);
  return people.map((p) => {
    const u = users.find((x) => String(x._id) === String(p.user));
    const onRoster = (committee?.members || []).find((m) => (p.user && m.user && String(m.user) === String(p.user)) || m.name === p.name);
    return {
      name: p.name,
      designation: clean(p.designation) || clean(u?.designation),
      committeeRole: clean(p.committeeRole) || clean(onRoster?.role) || "Member",
      department: clean(p.department) || clean(u?.department) || clean(onRoster?.department),
    };
  });
}

/** Saves the record on the complaint. Never throws. */
async function record(caseId, { people, committee, method, round, decidedAt = new Date(), dissent = null, panelSize = null }) {
  try {
    const members = await membersWithDesignations(people, committee);
    const decidedBy = { count: members.length, method, round, committee, decidedAt, members };
    if (dissent?.length) {
      const withDesignations = await membersWithDesignations(dissent, committee);
      decidedBy.dissent = withDesignations.map((m, i) => ({ ...m, reason: String(dissent[i].reason || "").slice(0, 600) }));
    }
    if (panelSize) decidedBy.panelSize = panelSize;
    await Complaint.updateOne({ caseId }, { $set: { decidedBy } });
    return decidedBy;
  } catch (err) {
    logger.error(`Recording who decided ${caseId} failed: ${err.message}`);
    return null;
  }
}

async function clear(caseId) {
  await Complaint.updateOne({ caseId }, { $unset: { decidedBy: 1 } }).catch(() => {});
}

module.exports = { record, clear, decidedByText, memberText, membersWithDesignations };
