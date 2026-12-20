const Complaint = require("../models/Complaint");
const hecPolicy = require("../utils/hecPolicy");
const { COMPLAINT_STATUS } = require("../config/constants");

async function getAdminOverview() {
  const [total, pending, investigating, resolved, overdue, recent] = await Promise.all([
    Complaint.countDocuments(),
    Complaint.countDocuments({ status: COMPLAINT_STATUS.PENDING_REVIEW }),
    Complaint.countDocuments({ status: COMPLAINT_STATUS.UNDER_INVESTIGATION }),
    Complaint.countDocuments({ status: COMPLAINT_STATUS.RESOLVED }),
    Complaint.countDocuments({ status: COMPLAINT_STATUS.OVERDUE }),
    Complaint.find().sort({ dateFiled: -1 }).limit(6).lean(),
  ]);

  const resolutionRate = total ? Math.round((resolved / total) * 100) : 0;

  const stats = [
    { label: "Total complaints", value: total, delta: "All recorded cases", tone: "ink", icon: "file", trend: "flat" },
    { label: "Pending review", value: pending, delta: "Awaiting triage", tone: "gold", icon: "clock", trend: "flat" },
    { label: "Under investigation", value: investigating, delta: "Within the SLA window", tone: "ink", icon: "search", trend: "flat" },
    { label: "Resolved", value: resolved, delta: `${resolutionRate}% resolution rate`, tone: "ink", icon: "check", trend: "flat" },
    { label: "Overdue", value: overdue, delta: "Past the HEC deadline", tone: "red", icon: "alert", trend: overdue ? "down" : "flat" },
  ];

  const categoryAgg = await Complaint.aggregate([{ $group: { _id: "$category", count: { $sum: 1 } } }, { $sort: { count: -1 } }]);
  const categoryBreakdown = categoryAgg.map((c) => ({ label: c._id, count: c.count }));

  const statusColors = { Resolved: "#0d2438", "Under investigation": "#0f8f86", "Pending review": "#7fd9d1", Overdue: "#b3564a", "Appeal in review": "#163a56" };
  const statusAgg = await Complaint.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]);
  const statusBreakdown = statusAgg.map((s) => ({ label: s._id, count: s.count, color: statusColors[s._id] || "#0d2438" }));

  const recentComplaints = recent.map((c) => ({
    id: c.caseId,
    category: c.category,
    filedBy: c.filedBy.anonymous ? "Anonymous" : c.filedBy.regNumber || "—",
    filedAgainst: c.filedAgainst.role,
    department: c.department,
    date: c.dateFiled,
    status: c.status,
    committee: c.committee,
  }));

  return { stats, categoryBreakdown, statusBreakdown, recentComplaints };
}

async function getReportsOverview() {
  const [totalFiled, resolvedDocs] = await Promise.all([
    Complaint.countDocuments(),
    Complaint.find({ status: COMPLAINT_STATUS.RESOLVED }).select("dateFiled decisionDate updatedAt department").lean(),
  ]);

  const totalResolved = resolvedDocs.length;
  const resolutionRate = totalFiled ? Math.round((totalResolved / totalFiled) * 100) : 0;
  const days = resolvedDocs.map((r) => hecPolicy.daysBetween(r.dateFiled, r.decisionDate || r.updatedAt));
  const avgDays = days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) : 0;

  const monthlyAgg = await Complaint.aggregate([
    { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$dateFiled" } }, filed: { $sum: 1 } } },
    { $sort: { _id: 1 } },
    { $limit: 12 },
  ]);
  const monthlyTrend = monthlyAgg.map((m) => ({ month: m._id, filed: m.filed }));

  const deptAgg = await Complaint.aggregate([{ $group: { _id: "$department", count: { $sum: 1 } } }, { $sort: { count: -1 } }]);
  const departmentBreakdown = deptAgg.map((d) => ({ label: d._id, count: d.count }));

  const buckets = [
    { label: "0-15 days", min: 0, max: 15 },
    { label: "16-30 days", min: 16, max: 30 },
    { label: "31-45 days", min: 31, max: 45 },
    { label: "46+ days", min: 46, max: Infinity },
  ];
  const resolutionBuckets = buckets.map((b) => ({
    label: b.label,
    count: days.filter((d) => d >= b.min && d <= b.max).length,
  }));

  return { totalFiled, totalResolved, resolutionRate, avgDays, monthlyTrend, departmentBreakdown, resolutionBuckets };
}

module.exports = { getAdminOverview, getReportsOverview };
