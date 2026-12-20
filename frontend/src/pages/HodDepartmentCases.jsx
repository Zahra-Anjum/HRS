import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import HodLayout from "../components/HodLayout.jsx";
import { STATUS_META } from "../data/constants.js";
import { getComplaints } from "../services/complaintService.js";
import { getCurrentUser } from "../services/authService.js";

const TODAY = new Date("2026-09-11");
const filters = ["All", "Pending review", "Under investigation", "Resolved", "Overdue", "Appeal in review"];

function daysRemaining(deadline) {
  return Math.ceil((new Date(deadline) - TODAY) / (1000 * 60 * 60 * 24));
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status];
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${meta?.classes || ""}`}>{status}</span>;
}

function HodDepartmentCases() {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("All");
  const department = getCurrentUser()?.department;

  useEffect(() => {
    let cancelled = false;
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

  const filtered = useMemo(() => {
    if (filter === "All") return cases;
    return cases.filter((c) => c.status === filter);
  }, [cases, filter]);

  if (loading) {
    return (
      <HodLayout active="cases" title="Department cases">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading department cases…</div>
      </HodLayout>
    );
  }

  return (
    <HodLayout
      active="cases"
      title="Department cases"
      subtitle={`Every complaint on file for ${department || "your department"} — for oversight only. Open a case to follow its timeline; there is nothing to action here.`}
    >
      <div className="flex flex-wrap gap-2">
        {filters.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
              filter === f ? "bg-ink text-paper" : "border border-line text-text-soft hover:border-ink hover:text-ink"
            }`}
          >
            {f}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-4">
        {filtered.map((c) => {
          const remaining = c.status === "Resolved" ? null : daysRemaining(c.deadline);
          return (
            <Link
              key={c.id}
              to={`/hod/cases/${c.id}`}
              className="block rounded-sm border border-line bg-paper px-6 py-5 transition-colors hover:border-ink"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-serif text-lg text-ink">{c.id}</span>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="mt-1 text-sm text-text-soft">
                    {c.category} &middot; Filed against {c.filedAgainst?.role}
                  </p>
                  <p className="mt-1 text-xs text-text-soft">Filed {c.dateFiled} &middot; Committee: {c.committee}</p>
                </div>
                <div className="text-left sm:text-right">
                  {remaining !== null ? (
                    <span className={`text-xs font-medium ${remaining < 0 ? "text-red-700" : "text-text-soft"}`}>
                      {remaining < 0
                        ? `${Math.abs(remaining)} day${Math.abs(remaining) === 1 ? "" : "s"} overdue`
                        : `${remaining} day${remaining === 1 ? "" : "s"} left`}
                    </span>
                  ) : (
                    <span className="text-xs text-text-soft">Closed</span>
                  )}
                  <p className="mt-1 text-xs font-medium text-ink underline decoration-line underline-offset-4">View details</p>
                </div>
              </div>
            </Link>
          );
        })}

        {filtered.length === 0 && (
          <div className="rounded-sm border border-line bg-paper px-6 py-10 text-center text-sm text-text-soft">
            No cases match this filter.
          </div>
        )}
      </div>
    </HodLayout>
  );
}

export default HodDepartmentCases;
