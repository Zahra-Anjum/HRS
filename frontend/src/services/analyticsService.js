// Analytics service — talks to the Analytics service boundary on the
// backend (/api/analytics/*).

import { api } from "./apiClient.js";

/** Everything the Registrar dashboard landing screen needs, in one call. */
export function getAdminOverview() {
  return api.get("/analytics/admin-overview");
}

/** Aggregate figures + charts for the Reports page. */
export function getReportsOverview() {
  return api.get("/analytics/reports-overview");
}
