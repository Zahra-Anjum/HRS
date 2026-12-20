// Shared constants for HRS UOK (statuses, categories, departments, respondent roles).
// Moved out of the old mock-data file; these are real app constants, not sample records.

export const CATEGORIES = [
  "Verbal harassment",
  "Academic coercion",
  "Online / messaging",
  "Physical conduct",
  "Retaliation",
  "Discrimination",
  "Other",
];

export const DEPARTMENTS = [
  "Computer Science",
  "Zoology",
  "Chemistry",
  "Education",
  "Mathematics",
  "Physics",
  "English",
  "Law",
  "Business Administration",
  "Islamic Studies",
  "Allied Health Sciences",
  "Architecture and Town Planning",
  "Artificial Intelligence",
  "Banking and Finance",
  "Biotechnology",
  "Botany",
  "Commerce",
  "Data Science",
  "Economics",
  "International Relations",
  "Psychology",
  "Public Administration",
  "Software Engineering",
  "Urdu",
];

export const RESPONDENT_ROLES = [
  "Fellow student",
  "Faculty member",
  "HOD",
  "Staff member",
  "Visiting lecturer",
];

export const STATUS_META = {
  "Pending review": { classes: "bg-gold-light/25 text-ink", dot: "#7fd9d1" },
  "Under investigation": { classes: "bg-gold/10 text-gold-deep", dot: "#0f8f86" },
  Resolved: { classes: "bg-paper-alt text-text-soft border border-line", dot: "#0d2438" },
  Overdue: { classes: "bg-red-50 text-red-700", dot: "#b3564a" },
  "Appeal in review": { classes: "bg-ink/10 text-ink border border-ink/20", dot: "#163a56" },
};

export const COMPLAINT_STATUSES = Object.keys(STATUS_META);
