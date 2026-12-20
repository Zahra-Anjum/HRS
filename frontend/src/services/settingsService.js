// Settings service — talks to the Settings service boundary on the
// backend (/api/settings/*). Admin-only.

import { api } from "./apiClient.js";

export function getSettings() {
  return api.get("/settings");
}

/** @param {string[]} categories */
export function updateCategories(categories) {
  return api.patch("/settings/categories", { categories });
}

/** @param {string[]} departments */
export function updateDepartments(departments) {
  return api.patch("/settings/departments", { departments });
}

/** @param {object} patch */
export function updateSla(patch) {
  return api.patch("/settings/sla", patch);
}

/** @param {object} patch */
export function updateNotificationSettings(patch) {
  return api.patch("/settings/notifications", patch);
}

/** @param {object} patch */
export function updateInstitutionDetails(patch) {
  return api.patch("/settings/institution", patch);
}
