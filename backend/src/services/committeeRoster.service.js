// -----------------------------------------------------------------------
// Who is on each inquiry committee — so the Registrar can see the members
// before assigning a case, and committee members can see their own
// committees and fellow members.
//
// Each member comes with: committee role, designation and department (from
// their profile when they have a portal account), whether they have a
// portal account (only those can review cases), and — when a case is given
// — flags for possible conflicts of interest (HEC Policy §7.2(c)): the
// member is the respondent, or belongs to the same department as the case.
//
// Only people who have registered or signed in at least once are listed
// (signIns.service): unused demo accounts and names typed in without an
// account are left out, and the roster says how many were hidden.
// -----------------------------------------------------------------------

const Committee = require("../models/Committee");
const Complaint = require("../models/Complaint");
const User = require("../models/User");
const AppError = require("../utils/AppError");
const law = require("../utils/harassmentLaw");
const signIns = require("./signIns.service");
const { ROLES, COMPLAINT_STATUS, USER_STATUS } = require("../config/constants");

const OPEN = [COMPLAINT_STATUS.PENDING_REVIEW, COMPLAINT_STATUS.UNDER_INVESTIGATION, COMPLAINT_STATUS.OVERDUE, COMPLAINT_STATUS.APPEAL_IN_REVIEW];
const clean = (v) => (v && v !== "—" ? String(v).trim() : "");
const sameText = (a, b) => clean(a) && clean(b) && clean(a).toLowerCase() === clean(b).toLowerCase();

async function buildRosters(committees, { viewer, complaint = null, showEmails = false } = {}) {
  const userIds = committees.flatMap((c) => (c.members || []).map((m) => m.user).filter(Boolean));
  const users = userIds.length ? await User.find({ _id: { $in: userIds } }).select("name email designation department status role gender").lean() : [];
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const lastSeen = await signIns.lastSignIns(userIds);
  const respondentId = complaint?.filedAgainst?.user ? String(complaint.filedAgainst.user) : null;

  return Promise.all(
    committees.map(async (c) => {
      const [openCases, resolvedCases] = await Promise.all([
        Complaint.countDocuments({ committee: c.name, status: { $in: OPEN } }),
        Complaint.countDocuments({ committee: c.name, status: COMPLAINT_STATUS.RESOLVED }),
      ]);
      const everyone = (c.members || []).map((m) => {
        const u = m.user ? byId.get(String(m.user)) : null;
        const hasAccount = Boolean(u && u.role === ROLES.COMMITTEE_MEMBER);
        const department = clean(u?.department) || clean(m.department);
        const flags = [];
        if (respondentId && m.user && String(m.user) === respondentId) flags.push("Respondent in this case — must not sit on it (HEC §7.2(f)).");
        else if (complaint && sameText(department, complaint.department)) {
          flags.push(`Same department as this case (${complaint.department}) — check for a conflict of interest (HEC §7.2(c)).`);
        }
        return {
          name: m.name,
          committeeRole: m.role || "Member",
          designation: clean(u?.designation),
          department,
          hasAccount,
          accountStatus: !m.user ? "No portal account" : !u ? "Linked account was removed" : u.status === USER_STATUS.SUSPENDED ? "Account suspended" : hasAccount ? "Portal account" : `Account is a ${u.role}`,
          email: showEmails && hasAccount ? u.email : undefined,
          isYou: Boolean(viewer?.id && m.user && String(m.user) === String(viewer.id)),
          isChair: /chair/i.test(m.role || ""),
          gender: u?.gender || "",
          signedIn: false,
          lastSignedInAt: null,
          flags,
        };
      });
      for (const [i, m] of everyone.entries()) {
        const id = c.members[i].user ? String(c.members[i].user) : null;
        const seen = m.hasAccount && id ? lastSeen.get(id) : null;
        m.signedIn = Boolean(seen) || (m.hasAccount && m.isYou);
        m.lastSignedInAt = seen || null;
      }
      // Real people only: hide demo accounts nobody has used and typed-in names.
      const members = signIns.filterOn() ? everyone.filter((m) => m.signedIn) : everyone;
      const hiddenCount = everyone.length - members.length;
      members.sort((a, b) => Number(b.isChair) - Number(a.isChair));
      const reviewers = members.filter((m) => m.hasAccount && m.accountStatus === "Portal account").length;
      return {
        id: String(c._id),
        name: c.name,
        scope: c.scope,
        // The Chair's name only when that person is listed (has signed in).
        chair: members.find((m) => m.isChair)?.name || (signIns.filterOn() ? null : c.chair),
        chairHidden: !members.some((m) => m.isChair) && everyone.some((m) => m.isChair),
        isSeniorReviewPanel: Boolean(c.isSeniorReviewPanel),
        formed: c.formed,
        openCases,
        resolvedCases,
        members: members.map(({ gender, ...rest }) => rest), // gender is used only for the composition check
        hiddenCount,
        hiddenNote: signIns.hiddenNote(hiddenCount),
        signedInOnly: signIns.filterOn(),
        reviewers,
        canReview: reviewers >= 3,
        composition: [
          ...law.compositionChecks(members.map((m) => ({ name: m.name, designation: m.designation, committeeRole: m.committeeRole, gender: m.gender }))),
          {
            rule: "Appointed by the Vice Chancellor (HEC §7.2)",
            status: c.appointmentRef ? "met" : "confirm",
            detail: c.appointmentRef
              ? `${c.appointedBy || "Vice Chancellor"}'s order ${c.appointmentRef}${c.appointmentDate ? `, dated ${new Date(c.appointmentDate).toISOString().slice(0, 10)}` : ""}.`
              : "Record the Vice Chancellor's appointment order for this committee under Committees.",
          },
        ],
        appointment: c.appointmentRef ? { by: c.appointedBy || "Vice Chancellor", ref: c.appointmentRef, date: c.appointmentDate || null } : null,
      };
    })
  );
}

/** Admin / VC / Registrar: every committee's members (optionally checked against one case). */
async function allRosters(viewer, caseId) {
  const complaint = caseId ? await Complaint.findOne({ caseId: String(caseId) }).select("department filedAgainst caseId").lean() : null;
  if (caseId && !complaint) throw AppError.notFound("Complaint not found.");
  const committees = await Committee.find().sort({ createdAt: 1 }).lean();
  return buildRosters(committees, { viewer, complaint, showEmails: viewer?.role === ROLES.ADMIN });
}

/** Committee member: the committees they sit on, with fellow members (and their e-mails, to coordinate). */
async function myRosters(viewer) {
  const committees = await Committee.find({ "members.user": viewer.id }).sort({ createdAt: 1 }).lean();
  return buildRosters(committees, { viewer, showEmails: true });
}

module.exports = { allRosters, myRosters };
