// Senior offices (Vice Chancellor & Registrar) — /api/senior/*.
// Sensitive / high-priority complaints are forwarded here automatically by
// the backend; these calls power the two dashboards and the Registrar's view.

import { api } from "./apiClient.js";

/** Office dashboard — shape depends on the signed-in role (VC or Registrar). */
export function getSeniorDashboard() {
  return api.get("/senior/dashboard");
}

/** Every case forwarded to the signed-in office. */
export function getForwardedCases() {
  return api.get("/senior/cases");
}

export function getForwardedCase(caseId) {
  return api.get(`/senior/cases/${encodeURIComponent(caseId)}`);
}

export function acknowledgeCase(caseId) {
  return api.post(`/senior/cases/${encodeURIComponent(caseId)}/acknowledge`, {});
}

export function addOfficeRemark(caseId, text) {
  return api.post(`/senior/cases/${encodeURIComponent(caseId)}/remarks`, { text });
}

// Admin
export function getAdminReferralView(caseId) {
  return api.get(`/senior/admin/cases/${encodeURIComponent(caseId)}`);
}

export function forwardCaseToOffice(caseId, office, note) {
  return api.post(`/senior/admin/cases/${encodeURIComponent(caseId)}/forward`, { office, note });
}

/** Where each office's pages live. */
export const OFFICE_BASE = { "Vice Chancellor": "/vc", Registrar: "/registrar" };

export const TRIGGER_LABEL = {
  filed: "On filing",
  priority_raised: "Priority raised",
  overdue: "Went overdue",
  appeal: "Appeal filed",
  escalated: "Escalated",
  manual: "Forwarded by the Registrar",
  backfill: "Existing case",
  status_changed: "Re-assessed",
};

// Sensitivity status colors (fixed, never reused as series colors). Always shown with a text label.
export const LEVEL_META = {
  Critical: { color: "#d03b3b", classes: "bg-red-50 text-red-800 border border-red-200" },
  Sensitive: { color: "#ec835a", classes: "bg-orange-50 text-orange-900 border border-orange-200" },
  Standard: { color: "#8aa0ac", classes: "bg-paper-alt text-text-soft border border-line" },
};
