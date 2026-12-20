import { useEffect, useMemo, useState } from "react";
import CommitteeLayout from "../components/CommitteeLayout.jsx";
import { getComplaints } from "../services/complaintService.js";
import DecidedBy from "../components/DecidedBy.jsx";

const CURRENT_MEMBER_COMMITTEE = "Inquiry Committee A";

const outcomeFilters = ["All", "Upheld", "No violation"];

function outcomeKind(outcome = "") {
  return outcome.toLowerCase().startsWith("upheld") ? "Upheld" : "No violation";
}

function CommitteeHistory() {
  const [resolvedCases, setResolvedCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("All");
  const [expandedId, setExpandedId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getComplaints({ committee: CURRENT_MEMBER_COMMITTEE, status: "Resolved" }).then((data) => {
      if (!cancelled) {
        setResolvedCases(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const filtered = useMemo(() => {
    if (filter === "All") return resolvedCases;
    return resolvedCases.filter((c) => outcomeKind(c.outcome) === filter);
  }, [filter, resolvedCases]);

  const upheldCount = resolvedCases.filter((c) => outcomeKind(c.outcome) === "Upheld").length;

  if (loading) {
    return (
      <CommitteeLayout active="history" title="Case history">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading case history…</div>
      </CommitteeLayout>
    );
  }

  return (
    <CommitteeLayout
      active="history"
      title="Case history"
      subtitle="Cases you've closed with Inquiry Committee A, kept for your records."
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div className="rounded-sm border border-line bg-paper p-5">
          <p className="text-xs uppercase tracking-[0.1em] text-text-soft">Total closed</p>
          <p className="mt-2.5 font-serif text-3xl text-ink">{resolvedCases.length}</p>
        </div>
        <div className="rounded-sm border border-line bg-paper p-5">
          <p className="text-xs uppercase tracking-[0.1em] text-text-soft">Upheld</p>
          <p className="mt-2.5 font-serif text-3xl text-ink">{upheldCount}</p>
        </div>
        <div className="rounded-sm border border-line bg-paper p-5">
          <p className="text-xs uppercase tracking-[0.1em] text-text-soft">No violation found</p>
          <p className="mt-2.5 font-serif text-3xl text-ink">{resolvedCases.length - upheldCount}</p>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap gap-2">
        {outcomeFilters.map((f) => (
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

      <div className="mt-5 space-y-3">
        {filtered.map((c) => {
          const expanded = expandedId === c.id;
          return (
            <div key={c.id} className="rounded-sm border border-line bg-paper">
              <button
                type="button"
                onClick={() => setExpandedId(expanded ? null : c.id)}
                className="flex w-full flex-col gap-2 px-6 py-5 text-left sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-serif text-lg text-ink">{c.id}</span>
                    <span className="inline-block rounded-full bg-paper-alt px-2.5 py-1 text-xs font-medium text-text-soft border border-line">
                      {outcomeKind(c.outcome)}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-text-soft">
                    {c.category} &middot; {c.filedAgainst.role} &middot; {c.department}
                  </p>
                </div>
                <span className="text-xs text-text-soft">Closed {c.timeline[c.timeline.length - 1].date}</span>
              </button>

              {expanded && (
                <div className="border-t border-line px-6 py-5">
                  <h3 className="text-xs uppercase tracking-[0.08em] text-text-soft">Summary</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink">{c.description}</p>
                  <h3 className="mt-4 text-xs uppercase tracking-[0.08em] text-text-soft">Outcome</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink">{c.outcome}</p>
                  <DecidedBy decidedBy={c.decidedBy} className="mt-3 rounded-sm border border-line bg-paper-alt px-4 py-3" />
                  <h3 className="mt-4 text-xs uppercase tracking-[0.08em] text-text-soft">Timeline</h3>
                  <ul className="mt-3 space-y-3 border-l border-line pl-4">
                    {c.timeline.map((entry, i) => (
                      <li key={i} className="relative text-sm">
                        <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-gold" aria-hidden="true" />
                        <p className="text-xs text-text-soft">
                          {entry.date} &middot; {entry.actor}
                        </p>
                        <p className="mt-0.5 text-ink">{entry.note}</p>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="rounded-sm border border-line bg-paper px-6 py-10 text-center text-sm text-text-soft">
            No closed cases match this filter yet.
          </div>
        )}
      </div>
    </CommitteeLayout>
  );
}

export default CommitteeHistory;
