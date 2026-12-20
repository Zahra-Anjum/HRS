// User service — talks to the User service boundary on the backend
// (GET/POST/PATCH /api/users/*). One backend "me" record backs both the
// reporter profile pages and the committee-member profile pages, since
// they're really the same signed-in account.

import { api, authStorage } from "./apiClient.js";

// -----------------------------------------------------------------------
// Admin: user directory
// -----------------------------------------------------------------------

/** @param {{ role?: string, search?: string }} [filters] */
export function getUsers(filters = {}) {
  const params = new URLSearchParams();
  if (filters.role && filters.role !== "All") params.set("role", filters.role);
  if (filters.search) params.set("search", filters.search);
  const qs = params.toString();
  return api.get(`/users${qs ? `?${qs}` : ""}`);
}

/** @param {{ name: string, email: string, role: string, department: string }} payload */
export function inviteUser(payload) {
  return api.post("/users/invite", payload);
}

/** @param {string} id @param {"Active"|"Suspended"} status */
export function setUserStatus(id, status) {
  return api.patch(`/users/${id}/status`, { status });
}

// -----------------------------------------------------------------------
// Current session: reporter (student/faculty) profile
// -----------------------------------------------------------------------

export function getReporterProfile() {
  return api.get("/users/me");
}

/** @param {object} patch */
export function updateReporterProfile(patch) {
  return api.patch("/users/me", patch);
}

export function getReporterNotificationPrefs() {
  return api.get("/users/me/notifications");
}

/** @param {object} patch */
export function updateReporterNotificationPrefs(patch) {
  return api.patch("/users/me/notifications", patch);
}

export function getReporterPrivacyPrefs() {
  return api.get("/users/me/privacy");
}

/** @param {object} patch */
export function updateReporterPrivacyPrefs(patch) {
  return api.patch("/users/me/privacy", patch);
}

// -----------------------------------------------------------------------
// Current session: committee member profile (same "me" record as above)
// -----------------------------------------------------------------------

// -----------------------------------------------------------------------
// Account deletion (the Registrar anonymises the account; case records stay)
// -----------------------------------------------------------------------
export function getMyDeletionRequest() {
  return api.get("/users/me/deletion");
}
/** @param {string} [reason] */
export function requestAccountDeletion(reason) {
  return api.post("/users/me/deletion", { reason });
}
export function cancelAccountDeletion() {
  return api.del("/users/me/deletion");
}
/** Admin: delete (anonymise) an account. */
export function anonymiseUser(userId) {
  return api.post(`/users/${userId}/anonymise`);
}

export function getCommitteeMemberProfile() {
  return api.get("/users/me");
}

/** @param {object} patch */
export function updateCommitteeMemberProfile(patch) {
  return api.patch("/users/me", patch);
}

export function getCommitteeNotificationPrefs() {
  return api.get("/users/me/notifications");
}

/** @param {object} patch */
export function updateCommitteeNotificationPrefs(patch) {
  return api.patch("/users/me/notifications", patch);
}

// -----------------------------------------------------------------------
// Shared: password change (works for any account type)
// -----------------------------------------------------------------------

/** @param {{ current: string, next: string }} payload */
export function changePassword(payload) {
  // The server signs out every other device and returns a fresh session for this one.
  return api.post("/auth/change-password", payload).then((result) => {
    if (result?.accessToken) authStorage.setSession(result);
    return result;
  });
}
