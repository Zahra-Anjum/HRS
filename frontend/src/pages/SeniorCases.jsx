import { useEffect, useMemo, useState } from "react";
import SeniorLayout from "../components/SeniorLayout.jsx";
import { ForwardedCaseRow, EmptyNote } from "../components/SeniorWidgets.jsx";
import { getForwardedCases, OFFICE_BASE } from "../services/seniorService.js";
import { getCurrentUser } from "../services/authService.js";
import { errorText } from "../services/investigationService.js";

/** Every case forwarded to the signed-in office (Vice Chancellor or Registrar). */
const TABS = [
  { key: "attention", label: "Needs review", test: (c) => !c.acknowledged && c.status !== "Resolved" },
  { key: "open", label: "Open", test: (c) => c.status !== "Resolved" },
  { key: "closed", label: "Closed", test: (c) => c.status === "Resolved" },
  { key: "all", label: "All", test: () => true },
];

function SeniorCases() {
  const base = OFFICE_BASE[getCurrentUser()?.role] || "/vc";
  const [cases, setCases] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("attention");
  const [level, setLevel] = useState("All");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let cancelled = false;
    getForwardedCases()
      .then((d) => {
        if (cancelled) return;
        setCases(d);
        // Land on "Open" when nothing needs review.
        if (!d.some(TABS[0].test)) setTab("open");
      })
      .catch((err) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  const counts = useMemo(() => Object.fromEntries(TABS.map((t) => [t.key, (cases || []).filter(t.test).length])), [cases]);

  const shown = useMemo(() => {
    const t = TABS.find((x) => x.key === tab) || TABS[3];
    const q = search.trim().toLowerCase();
    return (cases || []).filter(
      (c) => t.test(c) && (level === "All" || c.level === level) && (!q || `${c.id} ${c.department} ${c.category}`.toLowerCase().includes(q))
    );
  }, [cases, tab, level, search]);

  return (
    <SeniorLayout
      active="cases"
      badge={counts.attention || 0}
      title="Forwarded cases"
      subtitle="Every complaint the system has forwarded to your office, with the reason it was sent."
    >
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!cases && !error && <div className="py-24 text-center text-sm text-text-soft">Loading…</div>}

      {cases && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex flex-wrap gap-1 rounded-sm border border-line bg-paper p-1" role="tablist" aria-label="Filter cases">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={`rounded-sm px-3 py-1.5 text-sm ${tab === t.key ? "bg-ink text-paper" : "text-text-soft hover:text-ink"}`}
                >
                  {t.label} <span className="opacity-70">({counts[t.key]})</span>
                </button>
              ))}
            </div>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              aria-label="Sensitivity"
              className="rounded-sm border border-line bg-white px-3 py-2 text-sm text-ink focus:border-gold focus:outline-none"
            >
              {["All", "Critical", "Sensitive", "Standard"].map((l) => (
                <option key={l} value={l}>
                  {l === "All" ? "All sensitivity levels" : l}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search case, department, category"
              aria-label="Search cases"
              className="min-w-[220px] flex-1 rounded-sm border border-line bg-white px-3 py-2 text-sm text-ink focus:border-gold focus:outline-none"
            />
          </div>

          <div className="mt-5 space-y-3">
            {shown.length ? (
              shown.map((c) => <ForwardedCaseRow key={c.id} c={c} base={base} />)
            ) : (
              <EmptyNote>{cases.length ? "No cases match these filters." : "No cases have been forwarded to your office yet."}</EmptyNote>
            )}
          </div>
        </>
      )}
    </SeniorLayout>
  );
}

export default SeniorCases;
