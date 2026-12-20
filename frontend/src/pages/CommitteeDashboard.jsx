import { useEffect, useMemo, useState } from "react";
import CommitteeLayout from "../components/CommitteeLayout.jsx";
import { getAssignedCases, updateCaseOutcome } from "../services/committeeService.js";
import CaseInvestigationTools from "../components/CaseInvestigationTools.jsx";

const CURRENT_MEMBER = "Dr. Ayesha Raza";
const TODAY = new Date("2026-09-11");

const OUTCOME_OPTIONS = [
  { value: "in_progress", label: "Investigation in progress" },
  { value: "decision_pending", label: "Decision pending — awaiting hearing" },
  { value: "upheld", label: "Resolved — complaint upheld" },
  { value: "no_violation", label: "Resolved — no violation found" },
  { value: "escalate", label: "Escalate to senior review" },
];

const statusMeta = {
  in_progress: { label: "Investigation in progress", classes: "bg-gold/10 text-gold-deep" },
  decision_pending: { label: "Decision pending", classes: "bg-gold-light/25 text-ink" },
  escalate: { label: "Escalated to senior review", classes: "bg-paper-alt text-ink border border-line" },
  upheld: { label: "Resolved — upheld", classes: "bg-ink text-paper" },
  no_violation: { label: "Resolved — no violation", classes: "bg-paper-alt text-text-soft border border-line" },
};

const filterOptions = [
  { key: "all", label: "All" },
  { key: "open", label: "Open" },
  { key: "decision_pending", label: "Decision pending" },
  { key: "overdue", label: "Overdue" },
  { key: "resolved", label: "Resolved" },
];

function daysRemaining(deadline) {
  const diffMs = new Date(deadline) - TODAY;
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

function isResolved(status) {
  return status === "upheld" || status === "no_violation";
}

function isOpen(status) {
  return !isResolved(status);
}

function DeadlineTag({ deadline, status }) {
  if (isResolved(status)) {
    return <span className="text-xs text-text-soft">Closed</span>;
  }
  const remaining = daysRemaining(deadline);
  if (remaining < 0) {
    return (
      <span className="text-xs font-medium text-red-700">
        {Math.abs(remaining)} day{Math.abs(remaining) === 1 ? "" : "s"} overdue
      </span>
    );
  }
  if (remaining <= 5) {
    return (
      <span className="text-xs font-medium text-gold-deep">
        {remaining} day{remaining === 1 ? "" : "s"} left
      </span>
    );
  }
  return <span className="text-xs text-text-soft">{remaining} days left</span>;
}

function StatCard({ label, value, tone = "ink" }) {
  const valueColor = tone === "gold" ? "text-gold-deep" : tone === "red" ? "text-red-700" : "text-ink";
  const barColor = tone === "gold" ? "bg-gold" : tone === "red" ? "bg-red-400" : "bg-ink";
  return (
    <div className="group relative overflow-hidden rounded-sm border border-line bg-paper p-5 transition-transform hover:-translate-y-0.5">
      <span className={`absolute inset-x-0 top-0 h-0.5 ${barColor} opacity-0 transition-opacity group-hover:opacity-100`} aria-hidden="true" />
      <p className="text-xs uppercase tracking-[0.1em] text-text-soft">{label}</p>
      <p className={`mt-2.5 font-serif text-3xl ${valueColor}`}>{value}</p>
    </div>
  );
}

function CaseCard({ caseItem, onSubmitUpdate }) {
  const [expanded, setExpanded] = useState(false);
  const [outcome, setOutcome] = useState(caseItem.status);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const meta = statusMeta[caseItem.status];
  const overdue = isOpen(caseItem.status) && daysRemaining(caseItem.deadline) < 0;

  function handleSubmit(event) {
    event.preventDefault();
    if (!note.trim()) return;
    onSubmitUpdate(caseItem.id, outcome, note.trim());
    setNote("");
    setSent(true);
    setTimeout(() => setSent(false), 2500);
  }

  return (
    <div className={`rounded-sm border bg-paper ${overdue ? "border-red-200" : "border-line"}`}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full flex-col gap-3 px-6 py-5 text-left sm:flex-row sm:items-center sm:justify-between sm:gap-6"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-serif text-lg text-ink">{caseItem.id}</span>
            <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${meta.classes}`}>
              {meta.label}
            </span>
          </div>
          <p className="mt-1 text-sm text-text-soft">
            {caseItem.category} &middot; {caseItem.filedAgainstRole} &middot; {caseItem.department}
          </p>
          <p className="mt-2 line-clamp-2 max-w-2xl text-sm text-text-soft">{caseItem.summary}</p>
        </div>

        <div className="flex shrink-0 items-center gap-5 sm:flex-col sm:items-end sm:gap-1.5">
          <DeadlineTag deadline={caseItem.deadline} status={caseItem.status} />
          <span className="text-xs text-text-soft">
            {expanded ? "Hide details" : "Review case"}
          </span>
        </div>
      </button>

      {expanded && (
        <div className="border-t border-line px-6 py-6">
          <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
            {/* Case details + timeline */}
            <div>
              <h3 className="text-xs uppercase tracking-[0.1em] text-text-soft">Complaint summary</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink">{caseItem.summary}</p>

              <h3 className="mt-6 text-xs uppercase tracking-[0.1em] text-text-soft">Evidence on file</h3>
              <ul className="mt-2 space-y-1.5">
                {caseItem.evidence.map((item) => (
                  <li key={item} className="flex items-center gap-2 text-sm text-text-soft">
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-line" aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>

              <h3 className="mt-6 text-xs uppercase tracking-[0.1em] text-text-soft">Case timeline</h3>
              <ul className="mt-3 space-y-4 border-l border-line pl-4">
                {caseItem.timeline.map((entry, i) => (
                  <li key={i} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-gold" aria-hidden="true" />
                    <p className="text-xs text-text-soft">{entry.date} &middot; {entry.actor}</p>
                    <p className="mt-0.5 text-ink">{entry.note}</p>
                  </li>
                ))}
              </ul>
            </div>

            {/* Status update form */}
            <div className="rounded-sm border border-line bg-paper-alt p-5">
              <h3 className="font-serif text-lg text-ink">Report to the Registrar</h3>
              <p className="mt-1 text-xs text-text-soft">
                Update the status this admin will see. Every update is logged on this case's timeline.
              </p>

              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div>
                  <label htmlFor={`outcome-${caseItem.id}`} className="block text-sm font-medium text-ink">
                    Current outcome
                  </label>
                  <select
                    id={`outcome-${caseItem.id}`}
                    value={outcome}
                    onChange={(e) => setOutcome(e.target.value)}
                    className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                  >
                    {OUTCOME_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor={`note-${caseItem.id}`} className="block text-sm font-medium text-ink">
                    Note to the Registrar
                  </label>
                  <textarea
                    id={`note-${caseItem.id}`}
                    rows={4}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Hearing completed on 12 Sept, awaiting written decision from the panel."
                    className="mt-1.5 w-full resize-none rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
                  />
                </div>

                {overdue && (
                  <p className="text-xs text-red-700">
                    This case is past its 30-day deadline. Consider requesting an extension from the Registrar along with your update.
                  </p>
                )}

                <button
                  type="submit"
                  className="w-full rounded-sm bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
                  disabled={!note.trim()}
                >
                  Send update to the Registrar
                </button>

                {sent && (
                  <p role="status" className="text-xs font-medium text-gold-deep">
                    ✓ Update sent to admin.
                  </p>
                )}
              </form>
            </div>
          </div>

          {/* Message the complainant + witness links for this case */}
          <div className="mt-8">
            <CaseInvestigationTools caseId={caseItem.id} mode="committee" caseResolved={isResolved(caseItem.status)} />
          </div>
        </div>
      )}
    </div>
  );
}

function CommitteeDashboard() {
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("all");

  useEffect(() => {
    let cancelled = false;
    getAssignedCases().then((data) => {
      if (!cancelled) {
        setCases(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleSubmitUpdate(caseId, outcome, note) {
    updateCaseOutcome(caseId, outcome, note).then((updated) => {
      setCases((prev) => prev.map((c) => (c.id === caseId ? updated : c)));
    });
  }

  const stats = useMemo(() => {
    const assigned = cases.length;
    const open = cases.filter((c) => isOpen(c.status)).length;
    const decisionPending = cases.filter((c) => c.status === "decision_pending").length;
    const resolved = cases.filter((c) => isResolved(c.status)).length;
    const overdue = cases.filter((c) => isOpen(c.status) && daysRemaining(c.deadline) < 0).length;
    return { assigned, open, decisionPending, resolved, overdue };
  }, [cases]);

  const filteredCases = useMemo(() => {
    switch (filter) {
      case "open":
        return cases.filter((c) => isOpen(c.status));
      case "decision_pending":
        return cases.filter((c) => c.status === "decision_pending");
      case "overdue":
        return cases.filter((c) => isOpen(c.status) && daysRemaining(c.deadline) < 0);
      case "resolved":
        return cases.filter((c) => isResolved(c.status));
      default:
        return cases;
    }
  }, [cases, filter]);

  if (loading) {
    return (
      <CommitteeLayout active="cases" title="My cases">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading your cases…</div>
      </CommitteeLayout>
    );
  }

  return (
    <CommitteeLayout
      active="cases"
      title="My cases"
      subtitle={`You're viewing only the complaints assigned to you, ${CURRENT_MEMBER}. Report your findings to the Registrar as each case moves forward.`}
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard label="Assigned to me" value={stats.assigned} />
        <StatCard label="Open cases" value={stats.open} />
        <StatCard label="Decision pending" value={stats.decisionPending} tone="gold" />
        <StatCard label="Resolved by me" value={stats.resolved} />
        <StatCard label="Overdue" value={stats.overdue} tone={stats.overdue > 0 ? "red" : "ink"} />
      </div>

      <div className="mt-8 flex flex-wrap gap-2">
        {filterOptions.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
              filter === f.key
                ? "bg-ink text-paper"
                : "border border-line text-text-soft hover:border-ink hover:text-ink"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="mt-5 space-y-4">
        {filteredCases.map((c) => (
          <CaseCard key={c.id} caseItem={c} onSubmitUpdate={handleSubmitUpdate} />
        ))}
        {filteredCases.length === 0 && (
          <div className="rounded-sm border border-line bg-paper px-6 py-10 text-center text-sm text-text-soft">
            No cases match this filter.
          </div>
        )}
      </div>
    </CommitteeLayout>
  );
}

export default CommitteeDashboard;
