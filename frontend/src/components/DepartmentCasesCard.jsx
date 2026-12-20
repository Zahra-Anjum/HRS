import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { STATUS_META } from "../data/constants.js";
import { getDepartmentSummary } from "../services/departmentCasesService.js";

const STATUS_ORDER = ["Pending review", "Under investigation", "Overdue", "Appeal in review", "Resolved"];

/** Admin dashboard: the departments with the most cases, linking to the full department view. */
function DepartmentCasesCard({ limit = 6 }) {
  const [rows, setRows] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getDepartmentSummary()
      .then((d) => !cancelled && setRows(d.departments.filter((r) => r.total > 0)))
      .catch(() => !cancelled && setRows([]));
    return () => {
      cancelled = true;
    };
  }, []);

  const top = (rows || []).slice(0, limit);
  const max = Math.max(1, ...top.map((r) => r.total));

  return (
    <div className="mt-8 rounded-sm border border-line bg-paper p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg text-ink">Cases by department</h2>
          <p className="mt-1 text-xs text-text-soft">Departments with the most open cases. Bars show each department's cases by status.</p>
        </div>
        <Link
          to="/admin/departments"
          className="text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
        >
          See all departments
        </Link>
      </div>

      {!rows && <p className="mt-6 text-sm text-text-soft">Loading…</p>}
      {rows && rows.length === 0 && <p className="mt-6 text-sm text-text-soft">No cases have been filed yet.</p>}
      {top.length > 0 && (
        <ul className="mt-6 space-y-3">
          {top.map((r) => (
            <li key={r.department}>
              <Link
                to={`/admin/departments?dept=${encodeURIComponent(r.department)}`}
                className="group flex items-center gap-3"
              >
                <span className="w-36 shrink-0 truncate text-xs text-text-soft group-hover:text-ink sm:w-48">{r.department}</span>
                <span className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-paper-alt">
                  <span className="flex h-full" style={{ width: `${(r.total / max) * 100}%` }}>
                    {STATUS_ORDER.map((s) =>
                      r.byStatus[s] ? (
                        <span key={s} className="h-full" style={{ width: `${(r.byStatus[s] / r.total) * 100}%`, backgroundColor: STATUS_META[s].dot }} />
                      ) : null
                    )}
                  </span>
                </span>
                <span className="w-16 shrink-0 text-right text-xs text-text-soft">
                  <span className="font-medium text-ink">{r.total}</span> · {r.open} open
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {top.length > 0 && (
        <ul className="mt-5 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line pt-4">
          {STATUS_ORDER.map((s) => (
            <li key={s} className="flex items-center gap-1.5 text-[11px] text-text-soft">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: STATUS_META[s].dot }} aria-hidden="true" />
              {s}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default DepartmentCasesCard;
