import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import AdminLayout from "../components/AdminLayout.jsx";
import { STATUS_META } from "../data/constants.js";
import { getComplaints } from "../services/complaintService.js";
import { getDepartmentSummary } from "../services/departmentCasesService.js";

const STATUS_ORDER = ["Pending review", "Under investigation", "Overdue", "Appeal in review", "Resolved"];
const ALL = "All";

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META["Pending review"];
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${meta.classes}`}>{status}</span>;
}

/** Thin stacked bar showing how a department's cases split by status. */
function StatusBar({ row, active }) {
  const track = active ? "bg-paper/85" : "bg-paper-alt";
  if (!row.total) return <div className={`h-1.5 rounded-full ${track}`} aria-hidden="true" />;
  return (
    <div className={`flex h-1.5 overflow-hidden rounded-full ${track}`} aria-hidden="true">
      {STATUS_ORDER.map((s) =>
        row.byStatus[s] ? (
          <span key={s} style={{ width: `${(row.byStatus[s] / row.total) * 100}%`, backgroundColor: STATUS_META[s].dot }} />
        ) : null
      )}
    </div>
  );
}

function SummaryCard({ label, value, hint, tone = "ink" }) {
  const color = tone === "red" ? "text-red-700" : tone === "gold" ? "text-gold-deep" : "text-ink";
  return (
    <div className="rounded-sm border border-line bg-paper p-5">
      <p className="text-xs uppercase tracking-[0.1em] text-text-soft">{label}</p>
      <p className={`mt-2 font-serif text-3xl ${color}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-text-soft">{hint}</p>}
    </div>
  );
}

function DepartmentButton({ row, active, onSelect }) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(row.department)}
        aria-current={active ? "true" : undefined}
        className={`w-full rounded-sm border px-4 py-3 text-left transition-colors ${
          active ? "border-ink bg-ink text-paper" : "border-transparent hover:border-line hover:bg-paper-alt"
        }`}
      >
        <span className="flex items-start justify-between gap-3">
          <span className={`text-sm font-medium ${active ? "text-paper" : "text-ink"}`}>{row.department}</span>
          <span className={`shrink-0 font-serif text-lg leading-none ${active ? "text-gold-light" : "text-ink"}`}>{row.total}</span>
        </span>
        <span className={`mt-1 block text-xs ${active ? "text-paper/70" : "text-text-soft"}`}>
          {row.total ? `${row.open} open` : "No cases"}
          {row.byStatus.Overdue ? ` · ${row.byStatus.Overdue} overdue` : ""}
          {!row.listed ? " · not in Settings" : ""}
        </span>
        <span className="mt-2 block">
          <StatusBar row={row} active={active} />
        </span>
      </button>
    </li>
  );
}

function AdminDepartmentCases() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  // Results and the status filter are stored with the department they belong
  // to, so switching department shows "loading" and resets the filter without
  // resetting state inside an effect.
  const [loaded, setLoaded] = useState({ dept: null, rows: null, error: "" });
  const [filter, setFilter] = useState({ dept: null, value: ALL });
  const detailRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    getDepartmentSummary()
      .then((data) => !cancelled && setSummary(data))
      .catch((err) => !cancelled && setError(err.message || "Couldn't load departments."));
    return () => {
      cancelled = true;
    };
  }, []);

  // Selected department lives in the URL (?dept=…) so Back and shared links work.
  const selected = useMemo(() => {
    const fromUrl = searchParams.get("dept");
    if (fromUrl) return fromUrl;
    return summary?.departments.find((d) => d.total > 0)?.department || summary?.departments[0]?.department || "";
  }, [searchParams, summary]);

  useEffect(() => {
    if (!selected) return undefined;
    let cancelled = false;
    getComplaints({ department: selected })
      .then((rows) => !cancelled && setLoaded({ dept: selected, rows, error: "" }))
      .catch((err) => !cancelled && setLoaded({ dept: selected, rows: null, error: err.message || "Couldn't load this department's cases." }));
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const cases = loaded.dept === selected ? loaded.rows : null;
  const casesError = loaded.dept === selected ? loaded.error : "";
  const statusFilter = filter.dept === selected ? filter.value : ALL;
  const setStatusFilter = (value) => setFilter({ dept: selected, value });

  const { withCases, withoutCases } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = (summary?.departments || []).filter((d) => !q || d.department.toLowerCase().includes(q));
    return { withCases: rows.filter((d) => d.total > 0), withoutCases: rows.filter((d) => d.total === 0) };
  }, [summary, query]);

  const selectedRow = summary?.departments.find((d) => d.department === selected);
  const visibleCases = useMemo(
    () => (cases || []).filter((c) => statusFilter === ALL || c.status === statusFilter),
    [cases, statusFilter]
  );

  function selectDepartment(name) {
    setSearchParams({ dept: name });
    // On phones the case list sits below the department list — bring it into view.
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setTimeout(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  }

  const subtitle = "Every department's complaints at a glance. Choose a department to see its cases.";

  if (error) {
    return (
      <AdminLayout active="departments" title="Department cases" subtitle={subtitle}>
        <p role="alert" className="rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>
      </AdminLayout>
    );
  }

  if (!summary) {
    return (
      <AdminLayout active="departments" title="Department cases" subtitle={subtitle}>
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading departments…</div>
      </AdminLayout>
    );
  }

  const { totals } = summary;

  return (
    <AdminLayout active="departments" title="Department cases" subtitle={subtitle}>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard label="Departments with cases" value={totals.departmentsWithCases} hint={`of ${totals.departments} departments`} />
        <SummaryCard label="Total cases" value={totals.cases} hint="Across all departments" />
        <SummaryCard label="Open cases" value={totals.open} hint="Not yet resolved" tone="gold" />
        <SummaryCard label="Overdue" value={totals.overdue} hint="Past the HEC deadline" tone="red" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[260px_1fr]">
        {/* Department list */}
        <div className="rounded-sm border border-line bg-paper p-4 lg:self-start">
          <label htmlFor="dept-search" className="block text-xs font-medium uppercase tracking-[0.08em] text-text-soft">
            Find a department
          </label>
          <input
            id="dept-search"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Computer Science"
            className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
          />

          <ul className="mt-3 space-y-1">
            {withCases.map((row) => (
              <DepartmentButton key={row.department} row={row} active={row.department === selected} onSelect={selectDepartment} />
            ))}
            {withCases.length === 0 && <li className="px-2 py-3 text-xs text-text-soft">No department with cases matches.</li>}
          </ul>

          {withoutCases.length > 0 && (
            <div className="mt-3 border-t border-line pt-3">
              <button
                type="button"
                onClick={() => setShowEmpty((v) => !v)}
                aria-expanded={showEmpty}
                className="flex w-full items-center justify-between px-2 py-1.5 text-xs font-medium text-text-soft hover:text-ink"
              >
                {plural(withoutCases.length, "department")} with no cases
                <span aria-hidden="true">{showEmpty ? "−" : "+"}</span>
              </button>
              {showEmpty && (
                <ul className="mt-1 space-y-1">
                  {withoutCases.map((row) => (
                    <DepartmentButton key={row.department} row={row} active={row.department === selected} onSelect={selectDepartment} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Selected department */}
        <div ref={detailRef} className="min-w-0 scroll-mt-4 space-y-6">
          {selectedRow ? (
            <div className="rounded-sm border border-line bg-paper p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.1em] text-gold-deep">Department</p>
                  <h2 className="mt-1 font-serif text-2xl text-ink">{selectedRow.department}</h2>
                  <p className="mt-1 text-sm text-text-soft">
                    {plural(selectedRow.total, "case")} · {selectedRow.open} open
                    {selectedRow.highPriority ? ` · ${selectedRow.highPriority} high priority` : ""}
                    {selectedRow.lastFiled ? ` · last filed ${new Date(selectedRow.lastFiled).toISOString().slice(0, 10)}` : ""}
                  </p>
                </div>
                <Link
                  to="/admin/complaints"
                  className="text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
                >
                  All complaints
                </Link>
              </div>

              {selectedRow.total > 0 && (
                <>
                  <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter by status">
                    <button
                      type="button"
                      onClick={() => setStatusFilter(ALL)}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        statusFilter === ALL ? "bg-ink text-paper" : "border border-line text-text-soft hover:border-ink hover:text-ink"
                      }`}
                    >
                      All ({selectedRow.total})
                    </button>
                    {STATUS_ORDER.filter((s) => selectedRow.byStatus[s]).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setStatusFilter(s)}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                          statusFilter === s ? "bg-ink text-paper" : "border border-line text-text-soft hover:border-ink hover:text-ink"
                        }`}
                      >
                        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_META[s].dot }} aria-hidden="true" />
                        {s} ({selectedRow.byStatus[s]})
                      </button>
                    ))}
                  </div>
                  {selectedRow.committees.length > 0 && (
                    <p className="mt-4 text-xs text-text-soft">
                      Handled by:{" "}
                      {selectedRow.committees.map((c, i) => (
                        <span key={c.name}>
                          {i > 0 && ", "}
                          <span className="text-ink">{c.name}</span> ({c.count})
                        </span>
                      ))}
                    </p>
                  )}
                </>
              )}
            </div>
          ) : (
            <div className="rounded-sm border border-line bg-paper p-6 text-sm text-text-soft">
              Choose a department to see its cases.
            </div>
          )}

          {selectedRow && (
            <div className="rounded-sm border border-line bg-paper">
              {casesError && <p role="alert" className="px-6 py-5 text-sm text-red-700">{casesError}</p>}
              {!cases && !casesError && <p className="px-6 py-10 text-center text-sm text-text-soft">Loading cases…</p>}
              {cases && cases.length === 0 && (
                <div className="px-6 py-12 text-center">
                  <p className="font-serif text-lg text-ink">No cases from {selectedRow.department}</p>
                  <p className="mt-1 text-sm text-text-soft">Nothing has been filed for this department yet.</p>
                </div>
              )}
              {cases && cases.length > 0 && (
                <ul className="divide-y divide-line sm:hidden">
                  {visibleCases.map((c) => (
                    <li key={c.id}>
                      <Link to={`/admin/complaints/${c.id}`} className="block px-4 py-3.5 active:bg-paper-alt">
                        <div className="flex items-start justify-between gap-3">
                          <span className="font-medium text-ink">{c.id}</span>
                          <StatusBadge status={c.status} />
                        </div>
                        <p className="mt-1 text-sm text-ink">
                          {c.category} <span className="text-xs text-text-soft">against a {String(c.filedAgainst?.role || "").toLowerCase()}</span>
                        </p>
                        <p className="mt-0.5 text-xs text-text-soft">
                          <span className={c.priority === "High" ? "font-medium text-red-700" : ""}>{c.priority} priority</span> · <span className="whitespace-nowrap">filed {c.dateFiled}</span> · {c.committee}
                        </p>
                      </Link>
                    </li>
                  ))}
                  {visibleCases.length === 0 && (
                    <li className="px-4 py-10 text-center text-sm text-text-soft">No {statusFilter.toLowerCase()} cases in this department.</li>
                  )}
                </ul>
              )}
              {cases && cases.length > 0 && (
                <div className="overflow-x-auto max-sm:hidden">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead>
                      <tr className="border-b border-line text-xs uppercase tracking-[0.06em] text-text-soft">
                        <th className="whitespace-nowrap px-5 py-3 font-medium">Case ID</th>
                        <th className="px-3 py-3 font-medium">Category</th>
                        <th className="px-3 py-3 font-medium">Filed</th>
                        <th className="px-3 py-3 font-medium">Committee</th>
                        <th className="px-3 py-3 font-medium">Status</th>
                        <th className="px-5 py-3 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleCases.map((c) => (
                        <tr key={c.id} className="border-b border-line last:border-0 hover:bg-paper-alt/60">
                          <td className="whitespace-nowrap px-5 py-4">
                            <span className="block font-medium text-ink">{c.id}</span>
                            <span className={`block text-xs ${c.priority === "High" ? "font-medium text-red-700" : "text-text-soft"}`}>{c.priority} priority</span>
                          </td>
                          <td className="px-3 py-4">
                            <span className="block text-ink">{c.category}</span>
                            <span className="block text-xs text-text-soft">against a {String(c.filedAgainst?.role || "").toLowerCase()}</span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-4 text-text-soft">{c.dateFiled}</td>
                          <td className="px-3 py-4 text-text-soft">{c.committee}</td>
                          <td className="whitespace-nowrap px-3 py-4">
                            <StatusBadge status={c.status} />
                          </td>
                          <td className="whitespace-nowrap px-5 py-4 text-right">
                            <Link
                              to={`/admin/complaints/${c.id}`}
                              className="text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
                            >
                              View case
                            </Link>
                          </td>
                        </tr>
                      ))}
                      {visibleCases.length === 0 && (
                        <tr>
                          <td colSpan={6} className="px-6 py-10 text-center text-sm text-text-soft">
                            No {statusFilter.toLowerCase()} cases in this department.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </AdminLayout>
  );
}

export default AdminDepartmentCases;
