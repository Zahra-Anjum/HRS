import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "../components/AdminLayout.jsx";
import { getAdminOverview } from "../services/analyticsService.js";
import DepartmentCasesCard from "../components/DepartmentCasesCard.jsx";

const statusStyles = {
  "Pending review": "bg-gold-light/25 text-ink",
  "Under investigation": "bg-gold/10 text-gold-deep",
  Resolved: "bg-paper-alt text-text-soft border border-line",
  Overdue: "bg-red-50 text-red-700",
};

const filters = ["All", "Pending review", "Under investigation", "Overdue", "Resolved"];

function StatIcon({ name }) {
  const common = { viewBox: "0 0 24 24", width: 18, height: 18, fill: "none", "aria-hidden": true };
  switch (name) {
    case "file":
      return (
        <svg {...common}>
          <path d="M6 3.5h8l4 4V19a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M14 3.5V8h4" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case "clock":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="M12 7.5V12l3 2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "search":
      return (
        <svg {...common}>
          <circle cx="10.5" cy="10.5" r="6.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="m19 19-4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "check":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.6" />
          <path d="m8.5 12.3 2.4 2.4 4.6-5.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "alert":
      return (
        <svg {...common}>
          <path d="M12 3.5 21 19H3L12 3.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M12 10v3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="12" cy="16.3" r="0.9" fill="currentColor" />
        </svg>
      );
    default:
      return null;
  }
}

function TrendArrow({ trend }) {
  if (trend === "flat") return null;
  const up = trend === "up";
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" aria-hidden="true" className={up ? "text-gold-deep" : "text-red-600"}>
      <path
        d={up ? "M5 16 12 8l7 8" : "M5 8l7 8 7-8"}
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function StatCard({ label, value, delta, tone, icon, trend }) {
  const valueColor =
    tone === "gold" ? "text-gold-deep" : tone === "red" ? "text-red-700" : "text-ink";
  const badgeColor =
    tone === "gold" ? "bg-gold/12 text-gold-deep" : tone === "red" ? "bg-red-50 text-red-600" : "bg-ink/8 text-ink";
  const barColor = tone === "gold" ? "bg-gold" : tone === "red" ? "bg-red-400" : "bg-ink";

  return (
    <div className="group relative overflow-hidden rounded-sm border border-line bg-paper p-5 transition-transform hover:-translate-y-0.5">
      <span className={`absolute inset-x-0 top-0 h-0.5 ${barColor} opacity-0 transition-opacity group-hover:opacity-100`} aria-hidden="true" />
      <div className="flex items-start justify-between">
        <p className="text-xs uppercase tracking-[0.1em] text-text-soft">{label}</p>
        {icon && (
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${badgeColor}`}>
            <StatIcon name={icon} />
          </span>
        )}
      </div>
      <p className={`mt-2.5 font-serif text-3xl ${valueColor}`}>{value}</p>
      <p className="mt-1.5 flex items-center gap-1 text-xs text-text-soft">
        <TrendArrow trend={trend} />
        {delta}
      </p>
    </div>
  );
}

function CategoryBarChart({ data }) {
  const max = Math.max(...data.map((d) => d.count));
  return (
    <div className="space-y-3">
      {data.map((d) => (
        <div key={d.label} className="flex items-center gap-3">
          <span className="w-36 shrink-0 text-xs text-text-soft sm:w-40">{d.label}</span>
          <div className="h-2.5 flex-1 rounded-full bg-paper-alt">
            <div
              className="h-2.5 rounded-full bg-ink"
              style={{ width: `${(d.count / max) * 100}%` }}
            />
          </div>
          <span className="w-6 shrink-0 text-right text-xs font-medium text-ink">{d.count}</span>
        </div>
      ))}
    </div>
  );
}

function StatusDonut({ data }) {
  const total = data.reduce((sum, d) => sum + d.count, 0);
  const gradient = data
    .reduce((acc, d) => {
      const cumulative = acc.length ? acc[acc.length - 1].end : 0;
      const start = (cumulative / total) * 360;
      const end = ((cumulative + d.count) / total) * 360;
      return [...acc, { color: d.color, start, end }];
    }, [])
    .map((seg) => `${seg.color} ${seg.start}deg ${seg.end}deg`)
    .join(", ");

  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-8">
      <div
        className="relative h-40 w-40 shrink-0 rounded-full"
        style={{ background: `conic-gradient(${gradient})` }}
        role="img"
        aria-label="Complaints by status"
      >
        <div className="absolute inset-3 flex flex-col items-center justify-center rounded-full bg-paper">
          <span className="font-serif text-2xl text-ink">{total}</span>
          <span className="text-[10px] uppercase tracking-[0.1em] text-text-soft">Total</span>
        </div>
      </div>
      <ul className="space-y-2.5">
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-2.5 text-sm">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: d.color }}
              aria-hidden="true"
            />
            <span className="text-text-soft">{d.label}</span>
            <span className="ml-auto font-medium text-ink">{d.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AdminDashboard() {
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("All");

  useEffect(() => {
    let cancelled = false;
    getAdminOverview().then((data) => {
      if (!cancelled) {
        setOverview(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const recentComplaints = useMemo(() => overview?.recentComplaints ?? [], [overview]);

  const filteredComplaints = useMemo(() => {
    if (filter === "All") return recentComplaints;
    return recentComplaints.filter((c) => c.status === filter);
  }, [filter, recentComplaints]);

  if (loading) {
    return (
      <AdminLayout active="dashboard" title="Dashboard" subtitle="An overview of complaint activity across all departments.">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading dashboard…</div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout
      active="dashboard"
      title="Dashboard"
      subtitle="An overview of complaint activity across all departments."
    >
      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {overview.stats.map((s) => (
          <StatCard key={s.label} {...s} />
        ))}
      </div>

      {/* Charts */}
      <div className="mt-8 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="rounded-sm border border-line bg-paper p-6">
          <h2 className="font-serif text-lg text-ink">Complaints by category</h2>
          <p className="mt-1 text-xs text-text-soft">Across all open and closed cases this year.</p>
          <div className="mt-6">
            <CategoryBarChart data={overview.categoryBreakdown} />
          </div>
        </div>

        <div className="rounded-sm border border-line bg-paper p-6">
          <h2 className="font-serif text-lg text-ink">Complaints by status</h2>
          <p className="mt-1 text-xs text-text-soft">Current standing of all filed cases.</p>
          <div className="mt-6">
            <StatusDonut data={overview.statusBreakdown} />
          </div>
        </div>
      </div>

      {/* Department-wise cases */}
      <DepartmentCasesCard />

      {/* Recent complaints table */}
      <div className="mt-8 rounded-sm border border-line bg-paper">
        <div className="flex flex-col gap-4 border-b border-line px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-serif text-lg text-ink">Recent complaints</h2>
            <p className="mt-1 text-xs text-text-soft">
              Showing {filteredComplaints.length} of {recentComplaints.length} cases
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  filter === f
                    ? "bg-ink text-paper"
                    : "border border-line text-text-soft hover:border-ink hover:text-ink"
                }`}
              >
                {f}
              </button>
            ))}
            <Link
              to="/admin/complaints"
              className="ml-2 text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
            >
              See all complaints
            </Link>
          </div>
        </div>

        {/* Phones: one card per case instead of a wide table */}
        <ul className="divide-y divide-line sm:hidden">
          {filteredComplaints.map((c) => (
            <li key={c.id}>
              <Link to={`/admin/complaints/${c.id}`} className="block px-4 py-3.5 active:bg-paper-alt">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-medium text-ink">{c.id}</span>
                  <span className={`inline-block shrink-0 rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[c.status]}`}>{c.status}</span>
                </div>
                <p className="mt-1 text-sm text-ink">{c.category}</p>
                <p className="mt-0.5 text-xs text-text-soft">
                  {c.department} · <span className="whitespace-nowrap">filed {c.date}</span> · {c.committee}
                </p>
              </Link>
            </li>
          ))}
          {filteredComplaints.length === 0 && <li className="px-4 py-10 text-center text-sm text-text-soft">No complaints match this filter.</li>}
        </ul>
        <div className="overflow-x-auto max-sm:hidden">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-[0.06em] text-text-soft">
                <th className="px-6 py-3 font-medium">Case ID</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Department</th>
                <th className="px-4 py-3 font-medium">Filed</th>
                <th className="px-4 py-3 font-medium">Committee</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-6 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filteredComplaints.map((c) => (
                <tr key={c.id} className="border-b border-line last:border-0 hover:bg-paper-alt/60">
                  <td className="px-6 py-4 font-medium text-ink">{c.id}</td>
                  <td className="px-4 py-4 text-text-soft">{c.category}</td>
                  <td className="px-4 py-4 text-text-soft">{c.department}</td>
                  <td className="px-4 py-4 text-text-soft">{c.date}</td>
                  <td className="px-4 py-4 text-text-soft">{c.committee}</td>
                  <td className="px-4 py-4">
                    <span
                      className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[c.status]}`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Link
                      to={`/admin/complaints/${c.id}`}
                      className="text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
                    >
                      View case
                    </Link>
                  </td>
                </tr>
              ))}
              {filteredComplaints.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-10 text-center text-sm text-text-soft">
                    No complaints match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}

export default AdminDashboard;
