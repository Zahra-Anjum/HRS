import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "../components/AdminLayout.jsx";
import { CATEGORIES, DEPARTMENTS, COMPLAINT_STATUSES, STATUS_META } from "../data/constants.js";
import { getComplaints } from "../services/complaintService.js";

const ALL = "All";

function StatusBadge({ status }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${meta.classes}`}>
      {status}
    </span>
  );
}

function AdminComplaints() {
  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(ALL);
  const [category, setCategory] = useState(ALL);
  const [department, setDepartment] = useState(ALL);
  const [sort, setSort] = useState("newest");

  useEffect(() => {
    let cancelled = false;
    getComplaints().then((data) => {
      if (!cancelled) {
        setComplaints(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    let rows = complaints.filter((c) => {
      if (status !== ALL && c.status !== status) return false;
      if (category !== ALL && c.category !== category) return false;
      if (department !== ALL && c.department !== department) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const haystack = `${c.id} ${c.category} ${c.department} ${c.filedAgainst.role}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    rows = [...rows].sort((a, b) => {
      if (sort === "newest") return new Date(b.dateFiled) - new Date(a.dateFiled);
      if (sort === "oldest") return new Date(a.dateFiled) - new Date(b.dateFiled);
      if (sort === "deadline") return new Date(a.deadline) - new Date(b.deadline);
      return 0;
    });

    return rows;
  }, [complaints, search, status, category, department, sort]);

  function resetFilters() {
    setSearch("");
    setStatus(ALL);
    setCategory(ALL);
    setDepartment(ALL);
    setSort("newest");
  }

  const hasFilters = search || status !== ALL || category !== ALL || department !== ALL;

  if (loading) {
    return (
      <AdminLayout active="complaints" title="Complaints" subtitle="Search, filter, and open any complaint filed across the university.">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading complaints…</div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout
      active="complaints"
      title="Complaints"
      subtitle="Search, filter, and open any complaint filed across the university."
    >
      <div className="rounded-sm border border-line bg-paper p-5">
        <div className="grid gap-4 md:grid-cols-[1.3fr_1fr_1fr_1fr]">
          <div>
            <label htmlFor="search" className="block text-xs font-medium uppercase tracking-[0.08em] text-text-soft">
              Search
            </label>
            <input
              id="search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Case ID, category, department…"
              className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="status" className="block text-xs font-medium uppercase tracking-[0.08em] text-text-soft">
              Status
            </label>
            <select
              id="status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
            >
              <option value={ALL}>All statuses</option>
              {COMPLAINT_STATUSES.filter((s) => s !== "Appeal in review").map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="category" className="block text-xs font-medium uppercase tracking-[0.08em] text-text-soft">
              Category
            </label>
            <select
              id="category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
            >
              <option value={ALL}>All categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="department" className="block text-xs font-medium uppercase tracking-[0.08em] text-text-soft">
              Department
            </label>
            <select
              id="department"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
            >
              <option value={ALL}>All departments</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <p className="text-xs text-text-soft">
            Showing {filtered.length} of {complaints.length} complaints
          </p>
          <div className="flex items-center gap-3">
            <label htmlFor="sort" className="text-xs text-text-soft">
              Sort by
            </label>
            <select
              id="sort"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="rounded-sm border border-line bg-white px-3 py-1.5 text-xs text-ink focus:border-gold focus:outline-none"
            >
              <option value="newest">Newest filed</option>
              <option value="oldest">Oldest filed</option>
              <option value="deadline">Deadline (soonest)</option>
            </select>
            {hasFilters && (
              <button type="button" onClick={resetFilters} className="text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold">
                Clear filters
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-sm border border-line bg-paper">
        {/* Phones: one card per case instead of a wide table */}
        <ul className="divide-y divide-line sm:hidden">
          {filtered.map((c) => (
            <li key={c.id}>
              <Link to={`/admin/complaints/${c.id}`} className="block px-4 py-3.5 active:bg-paper-alt">
                <div className="flex items-start justify-between gap-3">
                  <span className="font-medium text-ink">{c.id}</span>
                  <StatusBadge status={c.status} />
                </div>
                <p className="mt-1 text-sm text-ink">{c.category}</p>
                <p className="mt-0.5 text-xs text-text-soft">
                  {c.department} · against {String(c.filedAgainst?.role || "").toLowerCase()} · <span className="whitespace-nowrap">filed {c.dateFiled}</span>
                </p>
                <p className="mt-0.5 text-xs text-text-soft">{c.committee}</p>
              </Link>
            </li>
          ))}
          {filtered.length === 0 && <li className="px-4 py-10 text-center text-sm text-text-soft">No complaints match these filters.</li>}
        </ul>
        <div className="overflow-x-auto max-sm:hidden">
          <table className="w-full min-w-[860px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-[0.06em] text-text-soft">
                <th className="px-6 py-3 font-medium">Case ID</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium">Department</th>
                <th className="px-4 py-3 font-medium">Filed against</th>
                <th className="px-4 py-3 font-medium">Filed</th>
                <th className="px-4 py-3 font-medium">Committee</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-6 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((c) => (
                <tr key={c.id} className="border-b border-line last:border-0 hover:bg-paper-alt/60">
                  <td className="px-6 py-4 font-medium text-ink">{c.id}</td>
                  <td className="px-4 py-4 text-text-soft">{c.category}</td>
                  <td className="px-4 py-4 text-text-soft">{c.department}</td>
                  <td className="px-4 py-4 text-text-soft">{c.filedAgainst.role}</td>
                  <td className="px-4 py-4 text-text-soft">{c.dateFiled}</td>
                  <td className="px-4 py-4 text-text-soft">{c.committee}</td>
                  <td className="px-4 py-4">
                    <StatusBadge status={c.status} />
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
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-10 text-center text-sm text-text-soft">
                    No complaints match these filters.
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

export default AdminComplaints;
