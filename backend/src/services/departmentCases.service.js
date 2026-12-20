// -----------------------------------------------------------------------
// Department-wise case overview for the Registrar.
//
// One row per department (every department in Settings, plus any
// department that only appears on older complaints), with case counts by
// status. The Registrar opens a department to see its cases, which the page
// loads through the existing GET /api/complaints?department=… endpoint.
// -----------------------------------------------------------------------

const Complaint = require("../models/Complaint");
const settingsService = require("./settings.service");
const { COMPLAINT_STATUS, PRIORITY } = require("../config/constants");

const OPEN_STATUSES = [
  COMPLAINT_STATUS.PENDING_REVIEW,
  COMPLAINT_STATUS.UNDER_INVESTIGATION,
  COMPLAINT_STATUS.OVERDUE,
  COMPLAINT_STATUS.APPEAL_IN_REVIEW,
];

function emptyRow(department, listed) {
  const byStatus = {};
  for (const s of Object.values(COMPLAINT_STATUS)) byStatus[s] = 0;
  return { department, listed, total: 0, open: 0, highPriority: 0, lastFiled: null, byStatus, committees: [] };
}

async function getDepartmentSummary() {
  const [{ departments }, statusAgg, committeeAgg] = await Promise.all([
    settingsService.getSettings(),
    Complaint.aggregate([
      {
        $group: {
          _id: { department: "$department", status: "$status" },
          count: { $sum: 1 },
          high: { $sum: { $cond: [{ $eq: ["$priority", PRIORITY.HIGH] }, 1, 0] } },
          lastFiled: { $max: "$dateFiled" },
        },
      },
    ]),
    Complaint.aggregate([{ $group: { _id: { department: "$department", committee: "$committee" }, count: { $sum: 1 } } }]),
  ]);

  const rows = new Map();
  for (const d of departments || []) rows.set(d, emptyRow(d, true));

  for (const g of statusAgg) {
    const dept = g._id.department || "—";
    if (!rows.has(dept)) rows.set(dept, emptyRow(dept, false)); // department since removed from Settings
    const row = rows.get(dept);
    row.total += g.count;
    row.highPriority += g.high;
    if (g._id.status in row.byStatus) row.byStatus[g._id.status] += g.count;
    if (OPEN_STATUSES.includes(g._id.status)) row.open += g.count;
    if (g.lastFiled && (!row.lastFiled || g.lastFiled > row.lastFiled)) row.lastFiled = g.lastFiled;
  }

  for (const g of committeeAgg) {
    const row = rows.get(g._id.department || "—");
    if (row) row.committees.push({ name: g._id.committee, count: g.count });
  }

  const list = [...rows.values()];
  for (const row of list) row.committees.sort((a, b) => b.count - a.count);
  // Busiest first: open cases, then total, then name.
  list.sort((a, b) => b.open - a.open || b.total - a.total || a.department.localeCompare(b.department));

  const totals = list.reduce(
    (acc, r) => {
      acc.cases += r.total;
      acc.open += r.open;
      acc.overdue += r.byStatus[COMPLAINT_STATUS.OVERDUE];
      acc.resolved += r.byStatus[COMPLAINT_STATUS.RESOLVED];
      if (r.total > 0) acc.departmentsWithCases += 1;
      return acc;
    },
    { departments: list.length, departmentsWithCases: 0, cases: 0, open: 0, overdue: 0, resolved: 0 }
  );

  return { totals, departments: list };
}

module.exports = { getDepartmentSummary };
