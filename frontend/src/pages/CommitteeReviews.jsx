import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import CommitteeLayout from "../components/CommitteeLayout.jsx";
import CaseReviewPanel from "../components/CaseReviewPanel.jsx";
import { STATUS_META } from "../data/constants.js";
import { getMyReviews } from "../services/reviewService.js";
import { errorText, formatDate } from "../services/investigationService.js";

const GROUPS = [
  { key: "mine", title: "Waiting for your response", test: (r) => r.needsMyVote },
  { key: "open", title: "Waiting for other members / being revised", test: (r) => !r.needsMyVote && ["voting", "preparing"].includes(r.status) },
  { key: "agreed", title: "Decided", test: (r) => r.status === "agreed" },
  { key: "cancelled", title: "Cancelled", test: (r) => r.status === "cancelled" },
];

function ReviewCard({ item, open, onToggle, onChanged }) {
  const c = item.case;
  const round = item.currentRound;
  const meta = STATUS_META[c.status] || STATUS_META["Pending review"];
  const myVote = item.you?.vote;

  return (
    <li id={`review-${item.caseId}`} className={`scroll-mt-4 rounded-sm border bg-paper ${item.needsMyVote ? "border-gold" : "border-line"}`}>
      <button
        type="button"
        onClick={() => onToggle(item.caseId)}
        aria-expanded={open}
        className="flex w-full flex-col gap-3 px-6 py-5 text-left sm:flex-row sm:items-start sm:justify-between"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-serif text-lg text-ink">{item.caseId}</span>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${meta.classes}`}>{c.status}</span>
            {item.needsMyVote && <span className="rounded-full bg-gold px-2.5 py-1 text-xs font-medium text-paper">Your response needed</span>}
          </div>
          <p className="mt-1 text-sm text-text-soft">
            {c.category}, against a {String(c.filedAgainst?.role || "").toLowerCase()}, {c.department} · {item.committee}
          </p>
          <p className="mt-1 text-xs text-text-soft">
            {round ? `Round ${round.number} · ${round.tally.agree} of ${item.panelSize} agreed` : "Preparing"}
            {myVote ? ` · you ${myVote.decision === "agree" ? "agreed" : "disagreed"}` : ""}
            {` · sent ${formatDate(item.startedAt)}`}
            {item.you?.isLead ? " · you lead this panel" : ""}
          </p>
        </div>
        <span className="shrink-0 text-xs text-text-soft">{open ? "Hide" : "Open review"}</span>
      </button>

      {open && (
        <div className="space-y-6 border-t border-line px-6 py-6">
          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            <div>
              <h3 className="text-xs uppercase tracking-[0.08em] text-text-soft">Complaint</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-ink">{c.description}</p>
            </div>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-text-soft">Filed by</dt>
                <dd className="text-ink">{c.filedBy?.anonymous ? "Anonymous" : c.filedBy?.name || "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-soft">Priority</dt>
                <dd className="text-ink">{c.priority}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-soft">Filed</dt>
                <dd className="text-ink">{formatDate(c.dateFiled)}</dd>
              </div>
              <div>
                <dt className="text-xs text-text-soft">Deadline</dt>
                <dd className="text-ink">{formatDate(c.deadline)}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-text-soft">Evidence on file</dt>
                <dd className="text-ink">{c.evidence?.length ? c.evidence.map((e) => e.label).join("; ") : "None listed"}</dd>
              </div>
            </dl>
          </div>
          <CaseReviewPanel caseId={item.caseId} mode="member" onChanged={onChanged} />
        </div>
      )}
    </li>
  );
}

/** Committee console: cases sent to you (as one of 3 members) to agree or disagree with the AI-suggested solution. */
function CommitteeReviews() {
  const [searchParams] = useSearchParams();
  const focus = searchParams.get("case");
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");
  // Open cards are tracked by case so a card stays open when it moves group after you respond.
  const [openCases, setOpenCases] = useState(() => new Set(focus ? [focus] : []));

  const load = useCallback(() => {
    getMyReviews()
      .then((list) => {
        setItems(list);
        const waiting = list.filter((r) => r.needsMyVote);
        if (!focus && waiting.length === 1) setOpenCases(new Set([waiting[0].caseId]));
      })
      .catch((err) => setError(errorText(err)));
  }, [focus]);

  function toggle(caseId) {
    setOpenCases((prev) => {
      const next = new Set(prev);
      if (next.has(caseId)) next.delete(caseId);
      else next.add(caseId);
      return next;
    });
  }

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (focus && items) setTimeout(() => document.getElementById(`review-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 100);
  }, [focus, items]);

  function changed() {
    window.dispatchEvent(new Event("hrs-reviews-changed"));
    getMyReviews().then(setItems).catch(() => {});
  }

  return (
    <CommitteeLayout
      active="reviews"
      title="Case reviews"
      subtitle="Cases sent to you and two other members with an AI-suggested solution. Agree or disagree; the decision is final when all three agree."
    >
      {error && <p role="alert" className="rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}
      {!items && !error && <div className="py-24 text-center text-sm text-text-soft">Loading your reviews…</div>}
      {items && items.length === 0 && (
        <div className="rounded-sm border border-line bg-paper px-6 py-12 text-center">
          <p className="font-serif text-lg text-ink">No reviews yet</p>
          <p className="mx-auto mt-2 max-w-md text-sm text-text-soft">
            When the Registrar assigns a case to your committee and you are one of the 3 members chosen to review it, it appears here with your PDF copy of the
            suggested solution, and you get an email.
          </p>
        </div>
      )}
      {items && items.length > 0 && (
        <div className="space-y-8">
          {GROUPS.map((g) => {
            const list = items.filter(g.test);
            if (!list.length) return null;
            return (
              <section key={g.key}>
                <h2 className="text-xs font-medium uppercase tracking-[0.1em] text-text-soft">
                  {g.title} ({list.length})
                </h2>
                <ul className="mt-3 space-y-4">
                  {list.map((r) => (
                    <ReviewCard key={r.id} item={r} open={openCases.has(r.caseId)} onToggle={toggle} onChanged={changed} />
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </CommitteeLayout>
  );
}

export default CommitteeReviews;
