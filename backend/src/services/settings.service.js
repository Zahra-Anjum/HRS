const Settings = require("../models/Settings");
const env = require("../config/env");

const DEFAULT_CATEGORIES = [
  "Verbal harassment",
  "Academic coercion",
  "Online / messaging",
  "Physical conduct",
  "Retaliation",
  "Discrimination",
  "Other",
];

const DEFAULT_DEPARTMENTS = [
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
  // Added to match the University of Kotli's full department list
  // (https://uokajk.edu.pk/academia/dept/list).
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

// Bump when DEFAULT_DEPARTMENTS gains entries. Existing databases get the new
// departments merged in once; anything the Registrar removed later stays removed.
const DEPARTMENTS_VERSION = 2;

// Bump to apply a one-time policy update to existing databases.
// v1: appeal window raised to 30 days (HEC Policy (Revised 2025) §11 and AJK
// Act s.6 both allow 30 days — the system used 14), and the policy name
// updated. The Registrar can still change the window later; it is applied once.
const POLICY_VERSION = 1;

/** Fetches the single settings document, creating it with defaults on first use. */
async function getOrCreate() {
  let doc = await Settings.findOne({ singletonKey: "global" });
  if (!doc) {
    doc = await Settings.create({
      singletonKey: "global",
      categories: DEFAULT_CATEGORIES,
      departments: DEFAULT_DEPARTMENTS,
      departmentsVersion: DEPARTMENTS_VERSION,
      policyVersion: POLICY_VERSION,
      sla: {
        investigationDays: env.hec.investigationDays,
        appealDays: env.hec.appealDays,
        reminderDays: env.hec.reminderDays,
      },
    });
  } else if ((doc.departmentsVersion || 1) < DEPARTMENTS_VERSION) {
    const missing = DEFAULT_DEPARTMENTS.filter((d) => !doc.departments.includes(d));
    doc.departments = [...doc.departments, ...missing];
    doc.departmentsVersion = DEPARTMENTS_VERSION;
    await doc.save();
  }
  if ((doc.policyVersion || 0) < POLICY_VERSION) {
    if ((doc.sla?.appealDays || 0) < 30) doc.set("sla.appealDays", 30);
    if (doc.institution?.policyReference === "HEC Anti-Harassment Policy, 2021") {
      doc.set("institution.policyReference", "HEC Policy on Protection Against Harassment in HEIs (Revised 2025)");
    }
    doc.policyVersion = POLICY_VERSION;
    await doc.save();
    require("../utils/logger").info("Settings: appeal window set to 30 days (HEC Policy §11, AJK Act s.6).");
  }
  return doc;
}

async function getSettings() {
  const doc = await getOrCreate();
  return {
    categories: doc.categories,
    departments: doc.departments,
    sla: doc.sla,
    notifications: doc.notifications,
    institution: doc.institution,
  };
}

/** Returns just the SLA sub-document — the piece hecPolicy.js needs most often. */
async function getSla() {
  const doc = await getOrCreate();
  return doc.sla;
}

async function updateCategories(categories) {
  const doc = await getOrCreate();
  doc.categories = categories;
  await doc.save();
  return doc.categories;
}

async function updateDepartments(departments) {
  const doc = await getOrCreate();
  doc.departments = departments;
  await doc.save();
  return doc.departments;
}

async function updateSla(patch) {
  const doc = await getOrCreate();
  doc.sla = { ...doc.sla.toObject(), ...patch };
  await doc.save();
  return doc.sla;
}

async function updateNotifications(patch) {
  const doc = await getOrCreate();
  doc.notifications = { ...doc.notifications.toObject(), ...patch };
  await doc.save();
  return doc.notifications;
}

async function updateInstitution(patch) {
  const doc = await getOrCreate();
  doc.institution = { ...doc.institution.toObject(), ...patch };
  await doc.save();
  return doc.institution;
}

module.exports = {
  DEFAULT_CATEGORIES,
  DEFAULT_DEPARTMENTS,
  getSettings,
  getSla,
  updateCategories,
  updateDepartments,
  updateSla,
  updateNotifications,
  updateInstitution,
};
