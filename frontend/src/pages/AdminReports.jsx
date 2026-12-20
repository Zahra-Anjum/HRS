import { useEffect, useState } from "react";
import AdminLayout from "../components/AdminLayout.jsx";
import { getReportsOverview } from "../services/analyticsService.js";
import { getComplaints } from "../services/complaintService.js";

function downloadCsv(filename, rows) {
  const csv = rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function StatCard({ label, value, delta }) {
  return (
    <div className="rounded-sm border border-line bg-paper p-5">
      <p className="text-xs uppercase tracking-[0.1em] text-text-soft">{label}</p>
      <p className="mt-2.5 font-serif text-3xl text-ink">{value}</p>
      {delta && <p className="mt-1.5 text-xs text-text-soft">{delta}</p>}
    </div>
  );
}

function TrendChart({ data }) {
  const max = Math.max(...data.map((d) => Math.max(d.filed, d.resolved)));
  return (
    <div>
      <div className="flex items-end gap-4 sm:gap-6" style={{ height: 180 }}>
        {data.map((d) => (
          <div key={d.month} className="flex flex-1 flex-col items-center gap-1.5">
            <div className="flex h-full w-full items-end justify-center gap-1.5">
              <div
                className="w-3 rounded-t-sm bg-ink sm:w-4"
                style={{ height: `${(d.filed / max) * 100}%` }}
                title={`Filed: ${d.filed}`}
              />
              <div
                className="w-3 rounded-t-sm bg-gold-light sm:w-4"
                style={{ height: `${(d.resolved / max) * 100}%` }}
                title={`Resolved: ${d.resolved}`}
              />
            </div>
            <span className="text-xs text-text-soft">{d.month}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-5 text-xs text-text-soft">
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-ink" /> Filed
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-gold-light" /> Resolved
        </span>
      </div>
    </div>
  );
}

function HorizontalBars({ data }) {
  const max = Math.max(...data.map((d) => d.count));
  return (
    <div className="space-y-3">
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-3">
          <span className="w-32 shrink-0 truncate text-xs text-text-soft sm:w-40">{d.label}</span>
          <div className="h-2.5 flex-1 rounded-full bg-paper-alt">
            <div className="h-2.5 rounded-full bg-ink" style={{ width: `${(d.count / max) * 100}%` }} />
          </div>
          <span className="w-6 shrink-0 text-right text-xs font-medium text-ink">{d.count}</span>
        </div>
      ))}
    </div>
  );
}

function AdminReports() {
  const [overview, setOverview] = useState(null);
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [range, setRange] = useState("last-6-months");
  const [department, setDepartment] = useState("All");
  const [exported, setExported] = useState("");

  useEffect(() => {
    let cancelled = false;
    Promise.all([getReportsOverview(), getComplaints()])
      .then(([overviewData, complaintList]) => {
        if (cancelled) return;
        setOverview(overviewData);
        setComplaints(complaintList);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err.message || "Couldn't load reports. Please try again.");
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleExportComplaints() {
    const rows = [
      ["Case ID", "Category", "Department", "Filed against", "Date filed", "Deadline", "Status", "Committee"],
      ...complaints.map((c) => [c.id, c.category, c.department, c.filedAgainst.role, c.dateFiled, c.deadline, c.status, c.committee]),
    ];
    downloadCsv("hrs-uok-complaints-export.csv", rows);
    setExported("complaints");
    setTimeout(() => setExported(""), 2500);
  }

  function handleExportSummary() {
    const rows = [
      ["Metric", "Value"],
      ["Total complaints filed", overview.totalFiled],
      ["Total resolved", overview.totalResolved],
      ["Resolution rate", `${overview.resolutionRate}%`],
      ["Average resolution time (days)", overview.avgDays],
      [],
      ["Month", "Filed", "Resolved"],
      ...overview.monthlyTrend.map((m) => [m.month, m.filed, m.resolved]),
    ];
    downloadCsv("hrs-uok-summary-report.csv", rows);
    setExported("summary");
    setTimeout(() => setExported(""), 2500);
  }

  if (loading) {
    return (
      <AdminLayout active="reports" title="Reports" subtitle="University-wide trends, exportable for HEC compliance reporting.">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading reports…</div>
      </AdminLayout>
    );
  }

  if (loadError) {
    return (
      <AdminLayout active="reports" title="Reports" subtitle="University-wide trends, exportable for HEC compliance reporting.">
        <div role="alert" className="rounded-sm border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          <p className="font-medium">Couldn't load reports</p>
          <p className="mt-1">{loadError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 rounded-sm border border-red-300 px-4 py-2 text-sm font-medium text-red-800 transition-colors hover:bg-red-100"
          >
            Try again
          </button>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout active="reports" title="Reports" subtitle="University-wide trends, exportable for HEC compliance reporting.">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-sm border border-line bg-paper p-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={range}
            onChange={(e) => setRange(e.target.value)}
            className="rounded-sm border border-line bg-white px-3.5 py-2 text-sm text-ink focus:border-gold focus:outline-none"
          >
            <option value="last-6-months">Last 6 months</option>
            <option value="this-year">This academic year</option>
            <option value="all-time">All time</option>
          </select>
          <select
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="rounded-sm border border-line bg-white px-3.5 py-2 text-sm text-ink focus:border-gold focus:outline-none"
          >
            <option value="All">All departments</option>
            {overview.departmentBreakdown.map((d) => (
              <option key={d.label} value={d.label}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleExportSummary}
            className="rounded-sm border border-ink px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-paper"
          >
            Export summary (CSV)
          </button>
          <button
            type="button"
            onClick={handleExportComplaints}
            className="rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-ink-light"
          >
            Export all complaints (CSV)
          </button>
        </div>
      </div>
      {exported && (
        <p role="status" className="mt-2 text-xs font-medium text-gold-deep">
          ✓ {exported === "complaints" ? "Complaint export" : "Summary report"} downloaded.
        </p>
      )}

      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Total filed" value={overview.totalFiled} delta="Since Jan 2026" />
        <StatCard label="Resolved" value={overview.totalResolved} delta={`${overview.resolutionRate}% resolution rate`} />
        <StatCard label="Avg. resolution time" value={`${overview.avgDays}d`} delta="Target: within 30 days" />
        <StatCard label="Committees active" value={3} delta="2 inquiry, 1 senior review" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="rounded-sm border border-line bg-paper p-6">
          <h2 className="font-serif text-lg text-ink">Filed vs. resolved, by month</h2>
          <p className="mt-1 text-xs text-text-soft">University-wide, all departments.</p>
          <div className="mt-6">
            <TrendChart data={overview.monthlyTrend} />
          </div>
        </div>
        <div className="rounded-sm border border-line bg-paper p-6">
          <h2 className="font-serif text-lg text-ink">Resolution time</h2>
          <p className="mt-1 text-xs text-text-soft">Days from assignment to written decision.</p>
          <div className="mt-6">
            <HorizontalBars data={overview.resolutionBuckets} />
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-sm border border-line bg-paper p-6">
        <h2 className="font-serif text-lg text-ink">Complaints by department</h2>
        <p className="mt-1 text-xs text-text-soft">Cumulative complaints filed since HRS UOK launched.</p>
        <div className="mt-6">
          <HorizontalBars data={overview.departmentBreakdown} />
        </div>
      </div>
    </AdminLayout>
  );
}

export default AdminReports;
