// Department-wise case overview (Admin) — /api/department-cases.
// The cases inside a department come from complaintService.getComplaints({ department }).

import { api } from "./apiClient.js";

/** → { totals: {departments, departmentsWithCases, cases, open, overdue, resolved}, departments: [...] } */
export function getDepartmentSummary() {
  return api.get("/department-cases");
}
