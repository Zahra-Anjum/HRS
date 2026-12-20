// Central vocabulary for the whole system. Every service imports from here
// instead of hard-coding strings, so the HEC policy rules stay in one place.

const ROLES = Object.freeze({
  STUDENT: "Student",
  FACULTY: "Faculty",
  HOD: "HOD",
  STAFF: "Staff",
  COMMITTEE_MEMBER: "Committee member",
  // The Vice Chancellor receives high-profile cases automatically
  // (services/seniorRouting.service.js). The account is created by the
  // Registrar (Users → Invite), never self-registered.
  VC: "Vice Chancellor",
  // The Registrar administers HRS UOK: forms and deletes committees, assigns
  // cases, manages users and settings — every duty the separate "Admin"
  // account used to have. There is no Admin role any more.
  REGISTRAR: "Registrar",
  // ROLES.ADMIN is another name for the Registrar, kept so code that guards
  // administrative duties (requireRole(ROLES.ADMIN), "is this the
  // administrator?") reads clearly. Accounts that had the old "Admin" role
  // are moved to "Registrar" on startup (services/roleMigration.service.js).
  ADMIN: "Registrar",
});

// The role the administrator had before the Registrar took over.
const LEGACY_ADMIN_ROLE = "Admin";

const ALL_ROLES = [...new Set(Object.values(ROLES))];

// Roles that can file a complaint as a "reporter" (HEC Anti-Harassment
// Policy 2021, Sec. 3: any student, teacher, or employee may report).
const REPORTER_ROLES = [ROLES.STUDENT, ROLES.FACULTY, ROLES.HOD, ROLES.STAFF];

const COMPLAINT_STATUS = Object.freeze({
  PENDING_REVIEW: "Pending review",
  UNDER_INVESTIGATION: "Under investigation",
  RESOLVED: "Resolved",
  OVERDUE: "Overdue",
  APPEAL_IN_REVIEW: "Appeal in review",
});

const ALL_COMPLAINT_STATUSES = Object.values(COMPLAINT_STATUS);

const PRIORITY = Object.freeze({
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
});

// Case-level outcomes a committee can record once an inquiry concludes.
const CASE_OUTCOME = Object.freeze({
  IN_PROGRESS: "in_progress",
  DECISION_PENDING: "decision_pending",
  ESCALATE: "escalate",
  UPHELD: "upheld",
  NO_VIOLATION: "no_violation",
});

const USER_STATUS = Object.freeze({
  ACTIVE: "Active",
  SUSPENDED: "Suspended",
});

const SENIOR_REVIEW_PANEL_NAME = "Senior Review Panel";
const UNASSIGNED_COMMITTEE = "Unassigned";

const POLICY_REFERENCE = "HEC Policy on Protection Against Harassment (Revised 2025)";

module.exports = {
  ROLES,
  ALL_ROLES,
  LEGACY_ADMIN_ROLE,
  REPORTER_ROLES,
  COMPLAINT_STATUS,
  ALL_COMPLAINT_STATUSES,
  PRIORITY,
  CASE_OUTCOME,
  USER_STATUS,
  SENIOR_REVIEW_PANEL_NAME,
  UNASSIGNED_COMMITTEE,
  POLICY_REFERENCE,
};
