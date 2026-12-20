import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import UserLayout from "../components/UserLayout.jsx";
import { STATUS_META } from "../data/constants.js";
import { getComplaintById, addTimelineEntry, fileAppeal } from "../services/complaintService.js";
import CaseMessagesPanel from "../components/CaseMessagesPanel.jsx";
import DecidedBy from "../components/DecidedBy.jsx";

const TODAY = new Date("2026-09-11");
const STAGES = ["Filed", "Under investigation", "Decision reached", "Closed"];

function stageIndex(status) {
  if (status === "Pending review") return 0;
  if (status === "Under investigation" || status === "Overdue") return 1;
  if (status === "Resolved") return 3;
  return 0;
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${meta.classes}`}>{status}</span>
  );
}

function UserReportDetail() {
  const { id } = useParams();
  const [base, setBase] = useState(null);
  const [loading, setLoading] = useState(true);
  const [extra, setExtra] = useState("");
  const [sent, setSent] = useState(false);
  const [appealSent, setAppealSent] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getComplaintById(id).then((data) => {
      if (!cancelled) {
        setBase(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <UserLayout active="reports" title="Loading…">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading report…</div>
      </UserLayout>
    );
  }

  if (!base) {
    return (
      <UserLayout active="reports" title="Report not found">
        <div className="rounded-sm border border-line bg-paper p-8 text-center">
          <p className="text-sm text-text-soft">
            We couldn't find a report with the ID <span className="font-medium text-ink">{id}</span>.
          </p>
          <Link to="/reports" className="mt-4 inline-block text-sm font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold">
            Back to my reports
          </Link>
        </div>
      </UserLayout>
    );
  }

  const daysSinceDecision =
    base.status === "Resolved"
      ? Math.floor((TODAY - new Date(base.timeline[base.timeline.length - 1].date)) / (1000 * 60 * 60 * 24))
      : null;
  const appealEligible = base.status === "Resolved" && daysSinceDecision !== null && daysSinceDecision <= 14;
  const current = stageIndex(base.status);

  function handleAddInfo(event) {
    event.preventDefault();
    if (!extra.trim()) return;
    addTimelineEntry(base.id, { date: "2026-09-11", actor: "You", note: extra.trim() }).then((updated) => {
      setBase(updated);
      setExtra("");
      setSent(true);
      setTimeout(() => setSent(false), 2500);
    });
  }

  function handleAppeal() {
    fileAppeal(base.id).then((updated) => {
      setBase(updated);
      setAppealSent(true);
    });
  }

  return (
    <UserLayout active="reports" title={base.id} subtitle="Full status, evidence, and timeline for this report.">
      <Link to="/reports" className="inline-flex items-center gap-1.5 text-xs font-medium text-text-soft hover:text-ink">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
          <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Back to my reports
      </Link>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <StatusBadge status={base.status} />
        <span className="text-xs text-text-soft">Committee: {base.committee}</span>
      </div>

      {/* Progress stepper */}
      <div className="mt-6 rounded-sm border border-line bg-paper p-6">
        <div className="flex items-center">
          {STAGES.map((stage, i) => (
            <div key={stage} className="flex flex-1 items-center last:flex-none max-sm:items-start">
              <div className="flex flex-col items-center gap-2 text-center">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-medium ${
                    i <= current ? "bg-ink text-paper" : "border border-line text-text-soft"
                  }`}
                >
                  {i + 1}
                </span>
                <span className={`max-w-[6rem] text-xs max-sm:max-w-[4.6rem] max-sm:text-[11px] max-sm:leading-tight ${i <= current ? "text-ink" : "text-text-soft"}`}>{stage}</span>
              </div>
              {i < STAGES.length - 1 && (
                <span className={`mx-2 h-px flex-1 max-sm:mx-1 max-sm:mt-4 max-sm:min-w-3 ${i < current ? "bg-ink" : "bg-line"}`} aria-hidden="true" />
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <div className="rounded-sm border border-line bg-paper p-6">
            <h2 className="font-serif text-lg text-ink">What you reported</h2>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Category</dt>
                <dd className="mt-1 text-sm text-ink">{base.category}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Filed against</dt>
                <dd className="mt-1 text-sm text-ink">{base.filedAgainst.role}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Department</dt>
                <dd className="mt-1 text-sm text-ink">{base.department}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Date filed</dt>
                <dd className="mt-1 text-sm text-ink">{base.dateFiled}</dd>
              </div>
            </dl>
            <h3 className="mt-6 text-xs uppercase tracking-[0.08em] text-text-soft">Your statement</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink">{base.description}</p>

            {base.outcome && (
              <>
                <h3 className="mt-6 text-xs uppercase tracking-[0.08em] text-text-soft">Committee decision</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink">{base.outcome}</p>
                <DecidedBy decidedBy={base.decidedBy} className="mt-3 rounded-sm border border-line bg-paper-alt px-4 py-3" />
              </>
            )}

            <h3 className="mt-6 text-xs uppercase tracking-[0.08em] text-text-soft">Evidence you submitted</h3>
            <ul className="mt-2 space-y-1.5">
              {base.evidence.map((item) => (
                <li key={item} className="flex items-center gap-2 text-sm text-text-soft">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-line" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-sm border border-line bg-paper p-6">
            <h2 className="font-serif text-lg text-ink">Timeline</h2>
            <ul className="mt-5 space-y-4 border-l border-line pl-4">
              {base.timeline.map((entry, i) => (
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
        </div>

          <CaseMessagesPanel caseId={base.id} />

        <div className="space-y-6">
          {base.status !== "Resolved" && (
            <form onSubmit={handleAddInfo} className="rounded-sm border border-line bg-paper-alt p-5">
              <h2 className="font-serif text-lg text-ink">Add more information</h2>
              <p className="mt-1 text-xs text-text-soft">
                Share anything new that could help the committee — an additional witness, or a follow-up incident.
              </p>
              <textarea
                rows={4}
                value={extra}
                onChange={(e) => setExtra(e.target.value)}
                placeholder="Add details for the committee…"
                className="mt-4 w-full resize-none rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
              />
              <button
                type="submit"
                disabled={!extra.trim()}
                className="mt-4 w-full rounded-sm bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
              >
                Send to committee
              </button>
              {sent && (
                <p role="status" className="mt-3 text-xs font-medium text-gold-deep">
                  ✓ Sent to the committee.
                </p>
              )}
            </form>
          )}

          {base.status === "Resolved" && (
            <div className="rounded-sm border border-line bg-paper-alt p-5">
              <h2 className="font-serif text-lg text-ink">Not satisfied with the outcome?</h2>
              <p className="mt-1 text-xs text-text-soft">
                {appealEligible
                  ? "You can appeal this decision to a different, senior reviewer within 14 days of the written outcome."
                  : "The 14-day appeal window for this case has closed."}
              </p>
              {appealEligible && !appealSent && (
                <button
                  type="button"
                  onClick={handleAppeal}
                  className="mt-4 w-full rounded-sm border border-ink px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-paper"
                >
                  File an appeal
                </button>
              )}
              {appealSent && (
                <p role="status" className="mt-3 text-xs font-medium text-gold-deep">
                  ✓ Appeal filed. The Senior Review Panel will be in touch.
                </p>
              )}
            </div>
          )}

          <div className="rounded-sm border border-line bg-paper p-5">
            <h2 className="font-serif text-lg text-ink">Need to talk to someone?</h2>
            <p className="mt-1 text-xs leading-relaxed text-text-soft">
              You can ask the HRS UOK chatbot questions about this case, or contact the campus counselling
              centre directly if you need support beyond this platform.
            </p>
          </div>
        </div>
      </div>
    </UserLayout>
  );
}

export default UserReportDetail;
