import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import HodLayout from "../components/HodLayout.jsx";
import { STATUS_META } from "../data/constants.js";
import { getComplaints } from "../services/complaintService.js";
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

function HodDashboard() {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const department = getCurrentUser()?.department;

  useEffect(() => {
    let cancelled = false;
    // The backend already scopes this to the signed-in HOD's own
    // department — no filter param is needed (or trusted) here.
    getComplaints().then((data) => {
      if (!cancelled) {
        setCases(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const stats = useMemo(() => {
    const total = cases.length;
    const open = cases.filter((c) => OPEN_STATUSES.includes(c.status)).length;
    const overdue = cases.filter((c) => c.status === "Overdue").length;
    const resolved = cases.filter((c) => c.status === "Resolved").length;
    return { total, open, overdue, resolved };
  }, [cases]);

  const recent = useMemo(() => cases.slice(0, 6), [cases]);

  if (loading) {
    return (
      <HodLayout active="dashboard" title="Department overview">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading department cases…</div>
      </HodLayout>
    );
  }

  return (
    <HodLayout
      active="dashboard"
      title="Department overview"
      subtitle={`A read-only view of every case logged against ${department || "your department"}. You can watch a case's progress here, but status changes and investigation notes stay with the assigned committee and the Registrar.`}
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <StatCard label="Total cases" value={stats.total} />
        <StatCard label="Open" value={stats.open} tone="gold" />
        <StatCard label="Overdue" value={stats.overdue} tone={stats.overdue > 0 ? "red" : "ink"} />
        <StatCard label="Resolved" value={stats.resolved} />
      </div>

      <div className="mt-8 flex items-center justify-between">
        <h2 className="font-serif text-lg text-ink">Recent activity</h2>
        <Link to="/hod/cases" className="text-sm font-medium text-ink underline decoration-line underline-offset-4">
          View all department cases
        </Link>
      </div>

      <div className="mt-4 space-y-3">
        {recent.map((c) => (
          <Link
            key={c.id}
            to={`/hod/cases/${c.id}`}
            className="block rounded-sm border border-line bg-paper px-6 py-5 transition-colors hover:border-ink"
          >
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
            No cases have been filed against this department yet.
          </div>
        )}
      </div>
    </HodLayout>
  );
}

export default HodDashboard;
