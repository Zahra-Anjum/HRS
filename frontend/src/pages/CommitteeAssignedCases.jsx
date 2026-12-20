import { useCallback, useEffect, useState } from "react";
import CommitteeLayout from "../components/CommitteeLayout.jsx";
import CaseInvestigationTools from "../components/CaseInvestigationTools.jsx";
import { STATUS_META } from "../data/constants.js";
import { getMyAssignedCases } from "../services/assignmentService.js";
import { updateCaseOutcome } from "../services/committeeService.js";
import { errorText, formatDate } from "../services/investigationService.js";

const OUTCOME_OPTIONS = [
  { value: "in_progress", label: "Investigation in progress" },
  { value: "decision_pending", label: "Decision pending — awaiting hearing" },
  { value: "upheld", label: "Resolved — complaint upheld" },
  { value: "no_violation", label: "Resolved — no violation found" },
  { value: "escalate", label: "Escalate to senior review" },
];

function daysLeft(deadline) {
  return Math.ceil((new Date(deadline) - new Date()) / (1000 * 60 * 60 * 24));
}

function OutcomeForm({ caseItem, onUpdated }) {
  const [outcome, setOutcome] = useState(caseItem.caseOutcomeCode || "in_progress");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  function submit(event) {
    event.preventDefault();
    if (note.trim().length < 3) return setError("Add a short note for the Registrar.");
    setBusy(true);
    updateCaseOutcome(caseItem.id, outcome, note.trim())
      .then(() => {
        setNote("");
        setSent(true);
        setTimeout(() => setSent(false), 2500);
        onUpdated();
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  }

  return (
    <form onSubmit={submit} className="rounded-sm border border-line bg-paper-alt p-5">
      <h3 className="font-serif text-lg text-ink">Report to the Registrar</h3>
      <label htmlFor={`a-outcome-${caseItem.id}`} className="mt-4 block text-sm font-medium text-ink">Current outcome</label>
      <select
        id={`a-outcome-${caseItem.id}`}
        value={outcome}
        onChange={(e) => setOutcome(e.target.value)}
        className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
      >
        {OUTCOME_OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
      <label htmlFor={`a-note-${caseItem.id}`} className="mt-4 block text-sm font-medium text-ink">Note to the Registrar</label>
      <textarea
        id={`a-note-${caseItem.id}`}
        rows={3}
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setError("");
        }}
        className="mt-1.5 w-full resize-none rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
      />
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      <button
        type="submit"
        disabled={busy || !note.trim()}
        className="mt-4 w-full rounded-sm bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
      >
        {busy ? "Sending…" : "Send update to the Registrar"}
      </button>
      {sent && <p role="status" className="mt-2 text-xs font-medium text-gold-deep">✓ Update sent to the Registrar.</p>}
    </form>
  );
}

function AssignedCaseCard({ caseItem, onUpdated }) {
  const [open, setOpen] = useState(false);
  const meta = STATUS_META[caseItem.status] || STATUS_META["Pending review"];
  const resolved = caseItem.status === "Resolved";
  const left = daysLeft(caseItem.deadline);
  const a = caseItem.assignment;

  return (
    <li className={`rounded-sm border bg-paper ${!resolved && left < 0 ? "border-red-200" : "border-line"}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full flex-col gap-3 px-6 py-5 text-left sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-serif text-lg text-ink">{caseItem.id}</span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${meta.classes}`}>{caseItem.status}</span>
          </div>
          <p className="mt-1 text-sm text-text-soft">
            {caseItem.category}, against a {String(caseItem.filedAgainst?.role || "").toLowerCase()}, {caseItem.department} · {caseItem.committee}
          </p>
          <p className="mt-1 text-xs text-text-soft">
            Assigned by {a.assignedByName} on {formatDate(a.assignedAt)}
            {a.coAssigned.length ? ` · with ${a.coAssigned.join(", ")}` : " · you're the only assigned member"}
          </p>
          {a.note && <p className="mt-2 text-sm text-ink">Registrar's note: {a.note}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-4 sm:flex-col sm:items-end sm:gap-1.5">
          {!resolved && (
            <span className={`text-xs font-medium ${left < 0 ? "text-red-700" : left <= 5 ? "text-gold-deep" : "text-text-soft"}`}>
              {left < 0 ? `${Math.abs(left)} days overdue` : `${left} days left`}
            </span>
          )}
          <span className="text-xs text-text-soft">{open ? "Hide details" : "Open case"}</span>
        </div>
      </button>

      {open && (
        <div className="border-t border-line px-6 py-6">
          <div className="grid gap-8 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <h3 className="text-sm font-medium text-ink">Complaint</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink">{caseItem.description}</p>
              <h3 className="mt-6 text-sm font-medium text-ink">Evidence on file</h3>
              <ul className="mt-1.5 space-y-1 text-sm text-text-soft">
                {caseItem.evidence.length ? caseItem.evidence.map((e, i) => <li key={i}>{e}</li>) : <li>None listed.</li>}
              </ul>
              <h3 className="mt-6 text-sm font-medium text-ink">Timeline</h3>
              <ul className="mt-3 space-y-3 border-l border-line pl-4">
                {caseItem.timeline.map((t, i) => (
                  <li key={i} className="relative text-sm">
                    <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-gold" aria-hidden="true" />
                    <p className="text-xs text-text-soft">{t.date} · {t.actor}</p>
                    <p className="text-ink">{t.note}</p>
                  </li>
                ))}
              </ul>
            </div>
            {!resolved ? <OutcomeForm caseItem={caseItem} onUpdated={onUpdated} /> : <p className="text-sm text-text-soft">{caseItem.outcome || "This case is resolved."}</p>}
          </div>
          <div className="mt-8">
            <CaseInvestigationTools caseId={caseItem.id} mode="committee" caseResolved={resolved} />
          </div>
        </div>
      )}
    </li>
  );
}

/** Committee console: cases the Registrar assigned to this member personally. */
function CommitteeAssignedCases() {
  const [cases, setCases] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    getMyAssignedCases().then(setCases).catch((err) => setError(errorText(err)));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const open = (cases || []).filter((c) => c.status !== "Resolved").length;

  return (
    <CommitteeLayout
      active="assigned"
      title="Assigned to me"
      subtitle="Cases the Registrar has assigned to you personally. Your committee's other cases stay under My cases."
    >
      {error && <p role="alert" className="rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {!cases && !error && <div className="py-24 text-center text-sm text-text-soft">Loading your assigned cases…</div>}
      {cases && cases.length === 0 && (
        <div className="rounded-sm border border-line bg-paper px-6 py-12 text-center">
          <p className="font-serif text-lg text-ink">Nothing assigned to you yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-text-soft">
            When the Registrar assigns you a case, it appears here and you get an email. You can still work on your committee's cases
            under My cases.
          </p>
        </div>
      )}
      {cases && cases.length > 0 && (
        <>
          <p className="text-sm text-text-soft">{open} open of {cases.length} assigned</p>
          <ul className="mt-4 space-y-4">
            {cases.map((c) => (
              <AssignedCaseCard key={c.id} caseItem={c} onUpdated={load} />
            ))}
          </ul>
        </>
      )}
    </CommitteeLayout>
  );
}

export default CommitteeAssignedCases;
