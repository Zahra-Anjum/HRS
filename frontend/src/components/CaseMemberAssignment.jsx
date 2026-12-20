import { useCallback, useEffect, useMemo, useState } from "react";
import { assignCaseToMembers, getCaseAssignments, unassignCaseMember } from "../services/assignmentService.js";
import { errorText, formatDate } from "../services/investigationService.js";

/**
 * Admin case page: choose which committee members personally handle this
 * case. Only accounts registered as "Committee member" are offered.
 *
 * Individual assignment is off by default (cases go to committees): then
 * this box appears only when the case still has people given to it
 * individually earlier, so the Registrar can see and remove them.
 */
function CaseMemberAssignment({ caseId, committee, onChanged }) {
  const [data, setData] = useState(null);
  const [selected, setSelected] = useState([]);
  const [note, setNote] = useState("");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  const load = useCallback(() => {
    getCaseAssignments(caseId)
      .then((d) => {
        setData(d);
        setSelected([]);
      })
      .catch((err) => setError(errorText(err)));
  }, [caseId]);

  // Reload when the Registrar changes the case's committee in "Manage this case".
  useEffect(() => {
    load();
  }, [load, committee]);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.candidates || []).filter(
      (m) => !m.assigned && (!q || `${m.name} ${m.email} ${m.department}`.toLowerCase().includes(q))
    );
  }, [data, query]);

  function toggle(id) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setError("");
  }

  function assign(event) {
    event.preventDefault();
    if (!selected.length) return setError("Choose at least one committee member.");
    setBusy(true);
    assignCaseToMembers(caseId, selected, note.trim())
      .then((d) => {
        setData(d);
        setSelected([]);
        setNote("");
        setSaved("Assigned. They've been emailed and will see it under Assigned to me.");
        onChanged?.();
        setTimeout(() => setSaved(""), 4000);
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  }

  function remove(memberId, name) {
    if (!window.confirm(`Take ${name} off this case?`)) return;
    setBusy(true);
    unassignCaseMember(caseId, memberId)
      .then(setData)
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  }

  const legacy = Boolean(data) && data.individualAssignment === false;
  if (legacy && data.assigned.length === 0) return null;

  return (
    <div className="rounded-sm border border-line bg-paper p-5">
      <h2 className="font-serif text-lg text-ink">{legacy ? "Earlier individual assignments" : "Assign to committee members"}</h2>
      <p className="mt-1 text-xs text-text-soft">
        {legacy
          ? "Cases are now assigned to committees, not to individual people. These people were given this case individually before — remove them once the committee has the case."
          : "Only people who created an HRS account as a committee member are listed. The members you choose see this case under Assigned to me and can message the complainant and collect witness statements."}
      </p>

      {!data && !error && <p className="mt-4 text-xs text-text-soft">Loading…</p>}
      {error && !data && <p role="alert" className="mt-4 text-xs text-red-700">{error}</p>}

      {data && (
        <>
          <h3 className="mt-5 text-sm font-medium text-ink">Assigned now</h3>
          {data.assigned.length === 0 ? (
            <p className="mt-1 text-xs text-text-soft">No one yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {data.assigned.map((a) => (
                <li key={a.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-ink">{a.memberName}</p>
                    <p className="text-xs text-text-soft">
                      By {a.assignedByName} on {formatDate(a.assignedAt)}
                      {a.note ? ` · “${a.note}”` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => remove(a.memberId, a.memberName)}
                    disabled={busy}
                    className="shrink-0 text-xs text-red-700 hover:underline disabled:opacity-50"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}

          {legacy ? null : !data.committeeAssigned ? (
            <p className="mt-4 rounded-sm border border-line bg-paper-alt px-4 py-3 text-xs text-text-soft">
              Assign this case to a committee in Manage this case first. Then choose the members who will handle it.
            </p>
          ) : data.status === "Resolved" ? (
            <p className="mt-4 text-xs text-text-soft">This case is resolved, so no one new can be assigned.</p>
          ) : (
            <form onSubmit={assign} className="mt-5">
              <label htmlFor={`assign-search-${caseId}`} className="block text-sm font-medium text-ink">
                Add members
              </label>
              <input
                id={`assign-search-${caseId}`}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search by name, email or department"
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
              />
              <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto rounded-sm border border-line bg-white p-1.5">
                {candidates.length === 0 && (
                  <li className="px-2.5 py-3 text-xs text-text-soft">
                    {data.candidates.length === 0
                      ? "No committee member has registered or signed in yet."
                      : "No other signed-in committee members match."}
                  </li>
                )}
                {candidates.map((m) => {
                  const suspended = m.status === "Suspended";
                  return (
                    <li key={m.id}>
                      <label
                        className={`flex items-start gap-2.5 rounded-sm px-2.5 py-2 text-sm ${
                          suspended ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-paper-alt"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={selected.includes(m.id)}
                          onChange={() => toggle(m.id)}
                          disabled={suspended}
                          className="mt-0.5 h-4 w-4 rounded-sm border-line text-ink focus:ring-gold"
                        />
                        <span className="min-w-0">
                          <span className="font-medium text-ink">{m.name}</span>
                          {m.onCaseCommittee && (
                            <span className="ml-2 rounded-full bg-gold/10 px-2 py-0.5 text-[11px] font-medium text-gold-deep">
                              On {data.committee}
                            </span>
                          )}
                          <span className="block text-xs text-text-soft">
                            {[m.designation, m.department].filter((x) => x && x !== "—").join(", ") || m.email}
                            {` · ${m.openAssignments} open case${m.openAssignments === 1 ? "" : "s"}`}
                            {suspended ? " · account suspended" : ""}
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
              {data.hiddenNote && <p className="mt-1.5 text-xs text-text-soft">{data.hiddenNote}</p>}
              <label htmlFor={`assign-note-${caseId}`} className="mt-3 block text-sm font-medium text-ink">
                Note to the members <span className="font-normal text-text-soft">(optional)</span>
              </label>
              <input
                id={`assign-note-${caseId}`}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="e.g. Please complete the hearing before 15 October."
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
              />
              {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
              <button
                type="submit"
                disabled={busy || !selected.length}
                className="mt-3 w-full rounded-sm bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
              >
                {busy ? "Assigning…" : selected.length > 1 ? `Assign ${selected.length} members` : "Assign member"}
              </button>
              {saved && <p role="status" className="mt-2 text-xs font-medium text-gold-deep">✓ {saved}</p>}
            </form>
          )}
        </>
      )}
    </div>
  );
}

export default CaseMemberAssignment;
