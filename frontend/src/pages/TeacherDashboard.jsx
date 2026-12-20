import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import UserLayout from "../components/UserLayout.jsx";
import { STATUS_META } from "../data/constants.js";
import { getMyComplaints } from "../services/complaintService.js";
import { getCurrentUser } from "../services/authService.js";

const TODAY = new Date("2026-09-11");
const OPEN_STATUSES = ["Pending review", "Under investigation", "Overdue", "Appeal in review"];

function daysRemaining(deadline) {
  return Math.ceil((new Date(deadline) - TODAY) / (1000 * 60 * 60 * 24));
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status];
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${meta?.classes || ""}`}>{status}</span>;
}

function StatCard({ label, value, tone = "ink" }) {
  const valueColor = tone === "gold" ? "text-gold-deep" : tone === "red" ? "text-red-700" : "text-ink";
  return (
    <div className="rounded-sm border border-line bg-paper p-5">
      <p className="text-xs uppercase tracking-[0.1em] text-text-soft">{label}</p>
      <p className={`mt-2.5 font-serif text-3xl ${valueColor}`}>{value}</p>
    </div>
  );
}

function TeacherDashboard() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const user = getCurrentUser();

  useEffect(() => {
    let cancelled = false;
    getMyComplaints().then((data) => {
      if (!cancelled) {
        setReports(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const stats = useMemo(() => {
    const total = reports.length;
    const open = reports.filter((r) => OPEN_STATUSES.includes(r.status)).length;
    const resolved = reports.filter((r) => r.status === "Resolved").length;
    return { total, open, resolved };
  }, [reports]);

  const recent = useMemo(() => reports.slice(0, 5), [reports]);

  if (loading) {
    return (
      <UserLayout active="dashboard" title="Dashboard">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading your dashboard…</div>
      </UserLayout>
    );
  }

  return (
    <UserLayout
      active="dashboard"
      title={`Welcome${user?.name ? `, ${user.name.split(" ")[0]}` : ""}`}
      subtitle={`Reports you've filed with HRS UOK${user?.department ? ` from ${user.department}` : ""}, and a way to file a new one.`}
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <StatCard label="Total reports filed" value={stats.total} />
        <StatCard label="Currently open" value={stats.open} tone="gold" />
        <StatCard label="Resolved" value={stats.resolved} />
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-serif text-lg text-ink">Your recent reports</h2>
        <div className="flex gap-3">
          <Link to="/file-report" className="rounded-sm bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light">
            File a new report
          </Link>
          <Link to="/reports" className="rounded-sm border border-line px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:border-ink">
            View all
          </Link>
        </div>
      </div>

      <div className="mt-4 space-y-3">
        {recent.map((c) => (
          <Link key={c.id} to={`/reports/${c.id}`} className="block rounded-sm border border-line bg-paper px-6 py-5 transition-colors hover:border-ink">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="font-serif text-lg text-ink">{c.id}</span>
                  <StatusBadge status={c.status} />
                </div>
                <p className="mt-1 text-sm text-text-soft">
                  {c.category} &middot; Filed against {c.filedAgainst?.role}
                </p>
              </div>
              <span className="text-xs text-text-soft sm:text-right">
                {c.status === "Resolved" ? "Closed" : `${daysRemaining(c.deadline)} days to deadline`}
              </span>
            </div>
          </Link>
        ))}

        {recent.length === 0 && (
          <div className="rounded-sm border border-line bg-paper px-6 py-10 text-center text-sm text-text-soft">
            You haven't filed a report yet.{" "}
            <Link to="/file-report" className="font-medium text-ink underline underline-offset-4">
              File one now
            </Link>
            .
            <p className="mt-2 text-xs">
              Reports filed anonymously aren't linked to your account, so they don't appear here.
            </p>
          </div>
        )}
      </div>
    </UserLayout>
  );
}

export default TeacherDashboard;
