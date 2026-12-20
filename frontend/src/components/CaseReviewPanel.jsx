import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import PdfViewerModal from "./PdfViewerModal.jsx";
import { errorText, formatDate } from "../services/investigationService.js";
import { AiCheckNote, CompositionChecks, DecisionPanel, EvidenceAssessment, ObjectionResponses, PenaltyBox } from "./AiDecisionDetails.jsx";
import {
  OUTCOME_OPTIONS,
  acceptObjection,
  recordMajorityDecision,
  fetchSolutionPdf,
  getCaseReview,
  regenerateSolution,
  reviseProposal,
  sourceLabel,
  startReview,
  voteOnReview,
} from "../services/reviewService.js";

/**
 * AI-suggested solution + 3-member committee review.
 *  mode="admin":  case page — see the suggestion, choose/restart the panel, follow votes, revise.
 *  mode="member": committee console — read your copy (PDF), agree or disagree, and (as the
 *                 panel's Chairperson) revise the proposal.
 */

const STATUS_PILL = {
  none: { label: "Not started", classes: "border border-line bg-paper-alt text-text-soft" },
  preparing: { label: "Preparing", classes: "bg-gold-light/25 text-ink" },
  voting: { label: "Members deciding", classes: "bg-gold/10 text-gold-deep" },
  agreed: { label: "Agreed — final decision recorded", classes: "bg-ink text-paper" },
  cancelled: { label: "Cancelled", classes: "border border-line bg-paper-alt text-text-soft" },
};

const SEVERITY_CLASSES = {
  High: "bg-red-50 text-red-700",
  Medium: "bg-gold-light/25 text-ink",
  Low: "bg-paper-alt text-text-soft border border-line",
};

function Spinner({ className = "" }) {
  return (
    <svg className={`h-4 w-4 animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

function List({ items }) {
  if (!items?.length) return <p className="mt-1.5 text-sm text-text-soft">—</p>;
  return (
    <ul className="mt-1.5 space-y-1.5">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2 text-sm leading-relaxed text-ink">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold" aria-hidden="true" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function SectionLabel({ children }) {
  return <h4 className="text-xs uppercase tracking-[0.08em] text-text-soft">{children}</h4>;
}

/** The proposal itself: resolution, finding, severity and the full analysis. */
function ProposalView({ proposal, onOpenPdf, pdfBusy, heading }) {
  const [showAll, setShowAll] = useState(false);
  const c = proposal?.content;
  if (!c) return null;
  return (
    <div className="rounded-sm border border-line bg-white p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-serif text-base text-ink">{heading}</h3>
          <p className="mt-0.5 text-xs text-text-soft">
            Version {proposal.version || 1} · {sourceLabel(proposal)}
          </p>
          {proposal.aiNote && proposal.source !== "gemini" && <p className="mt-1 text-xs text-text-soft">{proposal.aiNote}</p>}
        </div>
        {onOpenPdf && (
          <button
            type="button"
            onClick={onOpenPdf}
            disabled={pdfBusy}
            className="inline-flex shrink-0 items-center gap-2 rounded-sm border border-ink px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-ink hover:text-paper disabled:opacity-60"
          >
            {pdfBusy ? <Spinner /> : (
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
                <path d="M6 3.5h8l4 4V19a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4.5a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                <path d="M14 3.5V8h4M8.5 13h7M8.5 16.5h5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            )}
            Open PDF
          </button>
        )}
      </div>

      {c.revisionSummary && (
        <p className="mt-4 rounded-sm border border-gold/30 bg-gold/5 px-3.5 py-2.5 text-xs leading-relaxed text-ink">
          <span className="font-medium">What changed: </span>
          {c.revisionSummary}
        </p>
      )}
      <ObjectionResponses items={c.objectionResponses} />

      <div className="mt-4 border-l-[3px] border-gold bg-paper-alt px-4 py-3.5">
        <SectionLabel>Proposed resolution</SectionLabel>
        <p className="mt-1.5 text-sm leading-relaxed text-ink">{c.proposedResolution}</p>
        <p className="mt-3 text-sm font-medium text-ink">Recommended finding: {proposal.outcomeLabel}</p>
        {c.outcomeRationale && <p className="mt-1 text-xs leading-relaxed text-text-soft">{c.outcomeRationale}</p>}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${SEVERITY_CLASSES[c.severity] || SEVERITY_CLASSES.Medium}`}>
          Severity: {c.severity}
        </span>
        {c.severityReason && <span className="text-xs text-text-soft">{c.severityReason}</span>}
      </div>

      <PenaltyBox penalty={c.penalty} />
      <EvidenceAssessment content={c} />

      <button
        type="button"
        onClick={() => setShowAll((v) => !v)}
        aria-expanded={showAll}
        className="mt-4 text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
      >
        {showAll ? "Hide the full analysis" : "Show the full analysis"}
      </button>

      {showAll && (
        <div className="mt-4 grid gap-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <SectionLabel>Summary</SectionLabel>
            <p className="mt-1.5 text-sm leading-relaxed text-ink">{c.summary}</p>
          </div>
          <div>
            <SectionLabel>Recommended actions</SectionLabel>
            <List items={c.recommendedActions} />
          </div>
          <div>
            <SectionLabel>Interim protective measures</SectionLabel>
            <List items={c.interimMeasures} />
          </div>
          <div>
            <SectionLabel>Investigation steps</SectionLabel>
            <List items={c.investigationSteps} />
          </div>
          <div>
            <SectionLabel>Policy basis</SectionLabel>
            <List items={c.policyBasis} />
          </div>
          <div className="sm:col-span-2">
            <SectionLabel>Points of caution</SectionLabel>
            <List items={c.cautions} />
          </div>
        </div>
      )}
    </div>
  );
}

const VOTE_STYLE = {
  agree: { label: "Agreed", classes: "bg-gold/10 text-gold-deep", dot: "bg-gold" },
  disagree: { label: "Disagreed", classes: "bg-red-50 text-red-700", dot: "bg-red-500" },
  none: { label: "Waiting", classes: "border border-line bg-paper-alt text-text-soft", dot: "bg-line" },
};

/** The 3 seats with each member's response in the current round. */
function PanelSeats({ review, round, onAcceptObjection, busy }) {
  return (
    <ul className="divide-y divide-line rounded-sm border border-line bg-white">
      {review.members.map((m) => {
        const v = round?.votes.find((x) => x.memberId === m.id);
        const style = VOTE_STYLE[v?.decision || "none"];
        return (
          <li key={m.id} className={`px-4 py-3.5 ${m.isYou ? "bg-gold/5" : ""}`}>
            <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1.5">
              <div className="min-w-0">
                <p className="text-sm font-medium text-ink">
                  <span className="mr-1.5 text-xs font-normal text-text-soft">{m.seat}.</span>
                  {m.name}
                  {m.isYou && <span className="ml-1.5 text-xs font-normal text-gold-deep">(you)</span>}
                  {m.isLead && <span className="ml-2 rounded-full bg-ink/5 px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-ink">Panel lead</span>}
                </p>
                <p className="text-xs text-text-soft">
                  {m.designation ? `${m.designation} · ` : ""}
                  {m.committeeRole}
                  {!m.onCommittee && " · from outside the committee"}
                  {" · "}
                  {v?.votedAt ? `responded ${formatDate(v.votedAt)}` : v?.viewedAt ? `opened their PDF ${formatDate(v.viewedAt)}` : "PDF delivered, not opened yet"}
                  {v?.changed ? ` · changed ${v.changed}×` : ""}
                </p>
              </div>
              <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium ${style.classes}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
                {style.label}
              </span>
            </div>
            {v?.reason && <p className="mt-2 border-l-2 border-line pl-2.5 text-xs leading-relaxed text-ink">“{v.reason}”</p>}
            {v?.decision === "disagree" && (
              <AiCheckNote
                aiCheck={v.aiCheck}
                canOverride={review.canRevise && review.status === "voting"}
                busy={busy}
                onAccept={(note) => onAcceptObjection(m.id, note)}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Panel member: agree / disagree with the current proposal. */
function VoteForm({ review, onVote, busy }) {
  const mine = review.you?.vote;
  const [editing, setEditing] = useState(!mine);
  const [decision, setDecision] = useState(mine?.decision || "");
  const [reason, setReason] = useState(mine?.reason || "");
  const [error, setError] = useState("");

  if (!editing && mine) {
    return (
      <div className="rounded-sm border border-line bg-paper-alt px-5 py-4">
        <p className="text-sm text-ink">
          You <span className="font-medium">{mine.decision === "agree" ? "agreed" : "disagreed"}</span> with this proposal on {formatDate(mine.votedAt)}.
          {mine.decision === "agree"
            ? " Waiting for the other members."
            : review.objectionChecksOn
            ? " The AI agent checks your reason against the evidence and the rules — a valid reason is added to the proposal automatically, and you'll see its verdict above."
            : " The Registrar or the panel lead can now revise it."}
        </p>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="mt-2 text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
        >
          Change my response
        </button>
      </div>
    );
  }

  function submit(event) {
    event.preventDefault();
    if (!decision) return setError("Choose Agree or Disagree.");
    if (decision === "disagree" && reason.trim().length < 10) return setError("Please explain why you disagree (at least 10 characters).");
    setError("");
    onVote(decision, reason.trim()).catch((err) => setError(errorText(err)));
  }

  return (
    <form onSubmit={submit} className="rounded-sm border border-ink/20 bg-white p-5">
      <h3 className="font-serif text-base text-ink">Your response to round {review.currentRound.number}</h3>
      <p className="mt-1 text-xs text-text-soft">
        Read your PDF copy first. The final decision is recorded only when all {review.panelSize} members agree with the same proposal.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Your decision">
        {[
          { value: "agree", label: "I agree", hint: "Accept this proposal as the decision." },
          { value: "disagree", label: "I disagree", hint: "The proposal should change — say why." },
        ].map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={decision === o.value}
            onClick={() => {
              setDecision(o.value);
              setError("");
            }}
            className={`rounded-sm border px-4 py-3 text-left transition-colors ${
              decision === o.value
                ? o.value === "agree"
                  ? "border-gold bg-gold/10"
                  : "border-red-300 bg-red-50"
                : "border-line hover:border-ink"
            }`}
          >
            <span className={`block text-sm font-medium ${decision === o.value && o.value === "disagree" ? "text-red-800" : "text-ink"}`}>{o.label}</span>
            <span className="mt-0.5 block text-xs text-text-soft">{o.hint}</span>
          </button>
        ))}
      </div>
      <label htmlFor={`reason-${review.id}`} className="mt-4 block text-sm font-medium text-ink">
        {decision === "disagree" ? "Why do you disagree?" : "Comment"}{" "}
        <span className="font-normal text-text-soft">{decision === "disagree" ? "(required — used to revise the proposal)" : "(optional)"}</span>
      </label>
      {decision === "disagree" && review.objectionChecksOn && (
        <p className="mt-1 text-xs text-text-soft">
          Be specific: point to the evidence (E1, W1 …), the rule, or the part of the decision that should change. The AI agent checks your reason; if it's valid
          it is added to the decision and everyone votes again. If not, you'll see why — and the Registrar or Chairperson can still accept it.
        </p>
      )}
      <textarea
        id={`reason-${review.id}`}
        rows={3}
        maxLength={2000}
        value={reason}
        onChange={(e) => {
          setReason(e.target.value);
          setError("");
        }}
        placeholder={decision === "disagree" ? "e.g. The respondent supervises the complainant, so this should go to the Senior Review Panel." : ""}
        className="mt-1.5 w-full resize-y rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
      />
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
        >
          {busy ? "Saving…" : "Submit my response"}
        </button>
        {mine && (
          <button type="button" onClick={() => setEditing(false)} className="text-xs text-text-soft hover:text-ink">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/** Admin or the panel lead: start the next round. */
function ReviseForm({ review, onRevise, busy }) {
  const round = review.currentRound;
  const content = round?.proposal?.content;
  const [open, setOpen] = useState(round?.tally.disagree > 0);
  const [mode, setMode] = useState("ai");
  const [instructions, setInstructions] = useState("");
  const [resolution, setResolution] = useState(content?.proposedResolution || "");
  const [outcome, setOutcome] = useState(content?.recommendedOutcome || "upheld");
  const [error, setError] = useState("");

  function submit(event) {
    event.preventDefault();
    if (mode === "manual" && resolution.trim().length < 20) return setError("Write the revised proposed resolution (at least 20 characters).");
    setError("");
    const payload =
      mode === "ai"
        ? { mode, instructions: instructions.trim() || undefined }
        : { mode, instructions: instructions.trim() || undefined, content: { proposedResolution: resolution.trim(), recommendedOutcome: outcome } };
    onRevise(payload).catch((err) => setError(errorText(err)));
  }

  const disagreed = round?.tally.disagree || 0;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
      >
        Revise the proposal (starts round {round.number + 1})
      </button>
    );
  }

  return (
    <form onSubmit={submit} className={`rounded-sm border p-5 ${disagreed ? "border-red-200 bg-red-50/40" : "border-line bg-white"}`}>
      <h3 className="font-serif text-base text-ink">Revise the proposal</h3>
      <p className="mt-1 text-xs text-text-soft">
        {disagreed
          ? `${disagreed} member${disagreed === 1 ? "" : "s"} disagreed. A revised proposal starts round ${round.number + 1}; all members respond again.`
          : `Starts round ${round.number + 1}; all members respond again.`}
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="How to revise">
        {[
          { value: "ai", label: "Ask the AI agent to revise it", hint: "Re-examines the evidence and adds the members' accepted reasons (ones the AI agent rejected are left out unless you accept them above)." },
          { value: "manual", label: "Edit it myself", hint: "Change the resolution and the recommended finding." },
        ].map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={mode === o.value}
            onClick={() => setMode(o.value)}
            className={`rounded-sm border px-4 py-3 text-left transition-colors ${mode === o.value ? "border-ink bg-white" : "border-line bg-white/60 hover:border-ink"}`}
          >
            <span className="block text-sm font-medium text-ink">{o.label}</span>
            <span className="mt-0.5 block text-xs text-text-soft">{o.hint}</span>
          </button>
        ))}
      </div>

      {mode === "manual" && (
        <>
          <label htmlFor={`rev-res-${review.id}`} className="mt-4 block text-sm font-medium text-ink">
            Proposed resolution
          </label>
          <textarea
            id={`rev-res-${review.id}`}
            rows={5}
            maxLength={4000}
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
            className="mt-1.5 w-full resize-y rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
          />
          <label htmlFor={`rev-out-${review.id}`} className="mt-3 block text-sm font-medium text-ink">
            Recommended finding
          </label>
          <select
            id={`rev-out-${review.id}`}
            value={outcome}
            onChange={(e) => setOutcome(e.target.value)}
            className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
          >
            {OUTCOME_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </>
      )}

      <label htmlFor={`rev-note-${review.id}`} className="mt-4 block text-sm font-medium text-ink">
        {mode === "ai" ? "Extra instructions for the AI" : "Note to the members"} <span className="font-normal text-text-soft">(optional)</span>
      </label>
      <input
        id={`rev-note-${review.id}`}
        value={instructions}
        maxLength={1000}
        onChange={(e) => setInstructions(e.target.value)}
        placeholder={mode === "ai" ? "e.g. Keep the no-contact directive." : "e.g. Changed to escalate as Mr. Bilal suggested."}
        className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
      />
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={busy} className="rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60">
          {busy ? "Sending…" : mode === "ai" ? "Revise with AI and send to the panel" : "Send revised proposal to the panel"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-text-soft hover:text-ink">
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Admin: choose the 3 members (auto-picked from the case's committee). */
function PanelPicker({ data, onStart, busy, restarting, onCancel }) {
  const opts = data.panelOptions;
  const size = data.panelSize;
  const [selected, setSelected] = useState(opts?.autoPick || []);
  const [error, setError] = useState("");

  if (!opts) return null;

  function toggle(id) {
    setError("");
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= size ? prev : [...prev, id]));
  }

  function submit(event) {
    event.preventDefault();
    if (selected.length !== size) return setError(`Choose exactly ${size} members.`);
    onStart(selected).catch((err) => setError(errorText(err)));
  }

  const row = (m) => {
    const checked = selected.includes(m.id);
    const disabled = !m.eligible || (!checked && selected.length >= size);
    return (
      <li key={`${m.name}-${m.id}`}>
        <label className={`flex items-start gap-2.5 rounded-sm px-2.5 py-2 text-sm ${!m.eligible ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-paper-alt"}`}>
          <input
            type="checkbox"
            checked={checked}
            disabled={disabled}
            onChange={() => m.id && toggle(m.id)}
            className="mt-0.5 h-4 w-4 rounded-sm border-line text-ink focus:ring-gold"
          />
          <span className="min-w-0">
            <span className="font-medium text-ink">{m.name}</span>
            {m.committeeRole && <span className="ml-2 text-xs text-text-soft">{m.committeeRole}</span>}
            <span className="block text-xs text-text-soft">{m.eligible ? m.department : m.reason}</span>
          </span>
        </label>
      </li>
    );
  };

  return (
    <form onSubmit={submit} className="rounded-sm border border-line bg-white p-5">
      <h3 className="font-serif text-base text-ink">{restarting ? "Change the review panel" : `Send to ${size} members of ${data.committee}`}</h3>
      <p className="mt-1 text-xs text-text-soft">
        Each member gets their own PDF copy of the suggested solution and agrees or disagrees.
        {restarting ? " Restarting cancels the current round; the new panel starts again from round 1." : ""}
      </p>
      {!opts.committeeHasEnough && (
        <p className="mt-3 rounded-sm border border-gold/30 bg-gold/5 px-3.5 py-2.5 text-xs leading-relaxed text-ink">
          {data.committee} has {opts.eligibleOnCommittee} member{opts.eligibleOnCommittee === 1 ? "" : "s"} who {opts.eligibleOnCommittee === 1 ? "has" : "have"} signed
          in to the portal, so the case couldn't be sent automatically. Fill the empty seat{size - opts.eligibleOnCommittee === 1 ? "" : "s"} with other signed-in
          committee members below, or link more members to the committee under Committees.
        </p>
      )}
      <p className="mt-4 text-xs font-medium uppercase tracking-[0.08em] text-text-soft">On {data.committee}</p>
      <ul className="mt-1 space-y-0.5">{opts.onCommittee.map(row)}</ul>
      {opts.onCommittee.length === 0 && <p className="mt-1 text-xs text-text-soft">No one on this committee has signed in to the portal yet.</p>}
      {opts.hiddenNote && <p className="mt-1 text-xs text-text-soft">{opts.hiddenNote}</p>}
      {!opts.committeeHasEnough && opts.others.length > 0 && (
        <>
          <p className="mt-4 text-xs font-medium uppercase tracking-[0.08em] text-text-soft">Other signed-in committee members</p>
          <ul className="mt-1 max-h-56 space-y-0.5 overflow-y-auto">{opts.others.map(row)}</ul>
        </>
      )}
      {error && <p role="alert" className="mt-2 text-xs text-red-700">{error}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy || selected.length !== size}
          className="rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
        >
          {busy ? "Sending…" : `Send to these ${size} members`}
        </button>
        <span className="text-xs text-text-soft">
          {selected.length} of {size} chosen
        </span>
        {onCancel && (
          <button type="button" onClick={onCancel} className="text-xs text-text-soft hover:text-ink">
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

/** Admin / Chairperson: record the decision by majority when the dissent wasn't accepted (HEC §8.7). */
function MajorityBox({ majority, busy, onRecord }) {
  const [note, setNote] = useState("");
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="rounded-sm border border-line bg-white p-5">
      <h3 className="font-serif text-base text-ink">Decide by majority</h3>
      <p className="mt-1 text-xs leading-relaxed text-text-soft">
        HEC Policy §8.7 allows a decision by majority, with the dissent recorded. {majority.agree} of {majority.agree + majority.disagree} members agree.
        {majority.available
          ? " The dissenting reason was checked and not accepted, so you can record the decision now. The dissenting member's name and reason go into the decision, the timeline and the decision letter."
          : ` ${majority.blocker}`}
      </p>
      {majority.available && (
        <div className="mt-3 space-y-2">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="Note for the record (optional)"
            aria-label="Note for the record"
            className="w-full rounded-sm border border-line bg-white px-3.5 py-2 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
          />
          {!confirming ? (
            <button type="button" onClick={() => setConfirming(true)} className="rounded-sm border border-ink px-4 py-2 text-sm font-medium text-ink hover:bg-ink hover:text-paper">
              Record majority decision
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs text-ink">Record the decision with the dissent? This closes the review.</span>
              <button type="button" disabled={busy} onClick={() => onRecord(note.trim())} className="rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60">
                {busy ? "Recording…" : "Yes, record it"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className="text-xs text-text-soft hover:text-ink">Cancel</button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function RoundHistory({ rounds, onOpenPdf }) {
  const [open, setOpen] = useState(false);
  if (!rounds?.length) return null;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
      >
        {open ? "Hide" : "Show"} earlier rounds ({rounds.length})
      </button>
      {open && (
        <ol className="mt-3 space-y-3">
          {rounds.map((r) => (
            <li key={r.number} className="rounded-sm border border-line bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-medium text-ink">
                  Round {r.number} · {r.proposal?.outcomeLabel}
                  <span className="ml-2 text-xs font-normal text-text-soft">
                    {r.result === "revised" ? "revised" : r.result} {r.closedAt ? `on ${formatDate(r.closedAt)}` : ""}
                  </span>
                </p>
                <button type="button" onClick={() => onOpenPdf(r.number)} className="text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold">
                  PDF
                </button>
              </div>
              <p className="mt-1 line-clamp-2 text-xs text-text-soft">{r.proposal?.content?.proposedResolution}</p>
              <ul className="mt-2 space-y-1">
                {r.votes.map((v) => (
                  <li key={v.memberId} className="text-xs text-ink">
                    <span className="font-medium">{v.name}</span>: {v.decision ? (v.decision === "agree" ? "agreed" : "disagreed") : "no response"}
                    {v.reason ? ` — “${v.reason}”` : ""}
                    {v.aiCheck && (
                      <span className="ml-1 text-text-soft">
                        [{v.aiCheck.status === "overridden" ? `accepted by ${v.aiCheck.overriddenByName}` : v.aiCheck.status.replace("_", " ")}
                        {v.aiCheck.incorporatedInRound ? `, added in round ${v.aiCheck.incorporatedInRound}` : ""}]
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function CaseReviewPanel({ caseId, mode = "admin", committee, onCaseChanged, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [pdf, setPdf] = useState(null); // { url, filename, title }
  const [pdfBusy, setPdfBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenNote, setRegenNote] = useState("");
  const lastStatus = useRef(null);

  const accept = useCallback(
    (d) => {
      setData(d);
      setError("");
      // A unanimous vote (or a decision recorded while we watched) changes the case itself.
      if (lastStatus.current && lastStatus.current !== "agreed" && d.review?.status === "agreed") onCaseChanged?.();
      lastStatus.current = d.review?.status || "none";
      return d;
    },
    [onCaseChanged]
  );

  const load = useCallback(() => {
    return getCaseReview(caseId)
      .then(accept)
      .catch((err) => setError(errorText(err)));
  }, [caseId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    load();
  }, [load, committee]);

  // Poll while the AI is preparing something.
  const waiting = data?.review?.status === "preparing" || data?.solution?.status === "generating" || Boolean(data?.review?.checkingObjections);
  useEffect(() => {
    if (!waiting) return undefined;
    const t = setInterval(load, 2500);
    return () => clearInterval(t);
  }, [waiting, load]);

  useEffect(() => {
    if (!pdf) return undefined;
    return () => URL.revokeObjectURL(pdf.url);
  }, [pdf]);

  function flash(text) {
    setNotice(text);
    setTimeout(() => setNotice(""), 4000);
  }

  /** Runs an action; errors are left to the caller (forms show them inline). */
  function run(key, promise, message) {
    setBusy(key);
    return promise
      .then((d) => (d && d.caseId ? accept(d) : load()))
      .then(() => {
        if (message) flash(message);
        onChanged?.();
      })
      .finally(() => setBusy(""));
  }
  const showError = (err) => setError(errorText(err));

  function openPdf(round) {
    setPdfBusy(true);
    fetchSolutionPdf(caseId, round)
      .then((blob) => {
        setPdf({
          url: URL.createObjectURL(blob),
          filename: `${caseId}-suggested-solution${round ? `-round-${round}` : ""}.pdf`,
          title: `Suggested solution — ${caseId}${round ? ` (round ${round})` : ""}`,
        });
        if (mode === "member") load(); // marks your copy as opened
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setPdfBusy(false));
  }

  const review = data?.review;
  const round = review?.currentRound;
  const pill = STATUS_PILL[review?.status || "none"];
  const active = review && ["preparing", "voting"].includes(review.status);

  const canStart = useMemo(() => {
    if (mode !== "admin" || !data?.committeeAssigned || data.caseStatus === "Resolved") return false;
    if (!review || review.status === "cancelled") return true;
    return review.status === "agreed" && review.committee !== data.committee;
  }, [mode, data, review]);

  if (!data && !error) {
    return (
      <div className="rounded-sm border border-line bg-paper p-6 text-sm text-text-soft">
        <span className="inline-flex items-center gap-2">
          <Spinner /> Loading the suggested solution…
        </span>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="rounded-sm border border-line bg-paper p-6">
        <p role="alert" className="text-sm text-red-700">{error}</p>
      </div>
    );
  }

  const solution = data.solution;

  return (
    <section className="rounded-sm border border-line bg-paper p-6" aria-labelledby={`review-${caseId}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-xs uppercase tracking-[0.12em] text-gold-deep">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
              <path d="M12 3.5 13.9 9l5.6.4-4.3 3.5 1.4 5.5L12 15.3l-4.6 3.1 1.4-5.5L4.5 9.4l5.6-.4L12 3.5Z" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
            AI agent · committee review
          </p>
          <h2 id={`review-${caseId}`} className="mt-1 font-serif text-lg text-ink">
            Suggested solution &amp; panel decision
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-text-soft">
            {mode === "admin"
              ? `The AI agent suggests a solution for this case. When you assign a committee, the case and the suggestion (as a PDF) go to ${data.panelSize} of its members. Each one agrees or disagrees with reasons; the final decision is recorded only when all ${data.panelSize} agree.`
              : `You are one of the ${data.panelSize} members reviewing this case. Read your PDF copy, then agree or disagree. If you disagree, say why — the proposal is revised and sent back to all ${data.panelSize} of you.`}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-medium ${pill.classes}`}>
          {review?.status === "voting" && round ? `Round ${round.number} · ${pill.label}` : pill.label}
        </span>
      </div>

      {error && <p role="alert" className="mt-4 text-xs text-red-700">{error}</p>}
      {notice && <p role="status" className="mt-4 text-xs font-medium text-gold-deep">✓ {notice}</p>}

      <div className="mt-5 space-y-5">
        {/* Final decision */}
        {review?.status === "agreed" && review.finalDecision && (
          <div className="rounded-sm bg-ink px-5 py-4 text-paper">
            <p className="text-xs uppercase tracking-[0.12em] text-gold-light">
              Final decision ·{" "}
              {review.finalDecision.method === "majority"
                ? `majority of ${review.finalDecision.panel?.length || 2} of ${data.panelSize}`
                : `all ${data.panelSize} members agreed`}{" "}
              · round {review.finalDecision.round}
            </p>
            <p className="mt-1.5 font-serif text-lg">{review.finalDecision.outcomeLabel}</p>
            <p className="mt-1 text-sm leading-relaxed text-paper/85">{review.finalDecision.text}</p>
            <DecisionPanel panel={review.finalDecision.panel} method={review.finalDecision.method} dissent={review.finalDecision.dissent} />
            {review.finalDecision.method === "majority" && review.finalDecision.recordedByName && (
              <p className="mt-2 text-xs text-paper/60">
                Majority decision recorded by {review.finalDecision.recordedByName}
                {review.finalDecision.note ? ` — “${review.finalDecision.note}”` : ""}.
              </p>
            )}
            <p className="mt-2 text-xs text-paper/60">Recorded on the case {formatDate(review.finalDecision.decidedAt)}.</p>
            {mode === "admin" && review.finalDecision.outcomeCode === "escalate" && (
              <p className="mt-2 text-xs text-gold-light">
                Next step: assign the case to the Senior Review Panel under Manage this case — it is then sent to {data.panelSize} of that panel's members.
              </p>
            )}
            {mode === "admin" && review.finalDecision.outcomeCode !== "escalate" && (
              <p className="mt-2 text-xs text-paper/60">The decision letter is now available under Documents.</p>
            )}
          </div>
        )}

        {/* Cancelled */}
        {review?.status === "cancelled" && (
          <p className="rounded-sm border border-line bg-paper-alt px-4 py-3 text-xs text-text-soft">
            The review by {review.committee} was cancelled {formatDate(review.cancelled?.at)}: {review.cancelled?.reason}
          </p>
        )}

        {/* Preparing */}
        {review?.status === "preparing" && (
          <p className="flex items-center gap-2.5 rounded-sm border border-gold/30 bg-gold/5 px-4 py-3 text-sm text-ink">
            <Spinner className="text-gold-deep" />
            {review.preparing?.mode === "ai" && review.preparing?.auto
              ? "The AI agent accepted the members' valid reasons and is adding them to the proposal. All members will be asked to vote again on the revised version."
              : review.preparing?.mode === "ai"
              ? `The AI agent is revising the proposal using the members' reasons (asked by ${review.preparing.byName}). The panel is notified when it's ready.`
              : "The AI agent is preparing the suggested solution. The 3 members are notified as soon as their PDF copies are ready."}
          </p>
        )}

        {/* Panel + votes */}
        {review && review.status !== "cancelled" && review.members.length > 0 && (
          <div>
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-medium text-ink">
                Review panel · {review.committee}
                {round && (
                  <span className="ml-2 font-normal text-text-soft">
                    {round.tally.agree} agreed · {round.tally.disagree} disagreed · {round.tally.pending} waiting
                  </span>
                )}
              </h3>
              {mode === "admin" && active && !picking && (
                <button type="button" onClick={() => setPicking(true)} className="text-xs text-text-soft underline decoration-line underline-offset-4 hover:text-ink">
                  Change the panel
                </button>
              )}
            </div>
            <PanelSeats
              review={review}
              round={round}
              busy={busy === "accept"}
              onAcceptObjection={(memberId, note) =>
                run("accept", acceptObjection(caseId, memberId, note), "Reason accepted — the AI agent is adding it to the proposal.").catch(showError)
              }
            />
            <CompositionChecks checks={review.compositionChecks} />
          </div>
        )}

        {/* New evidence since this proposal */}
        {data.newEvidenceSinceProposal && review?.status === "voting" && (
          <p className="rounded-sm border border-orange-200 bg-orange-50 px-4 py-3 text-xs leading-relaxed text-orange-900">
            New evidence, a witness statement or a reply from the complainant has arrived since this proposal was made.
            {review.canRevise ? " Use “Revise the proposal” → Ask the AI agent so it examines the new material." : " The Registrar or the panel lead can ask the AI agent to revise it."}
          </p>
        )}

        {/* Current proposal */}
        {round?.proposal && (
          <ProposalView
            proposal={round.proposal}
            heading={`Proposal under review — round ${round.number}`}
            onOpenPdf={() => openPdf(round.number)}
            pdfBusy={pdfBusy}
          />
        )}

        {/* Member: vote */}
        {mode === "member" && review?.canVote && round && (
          <VoteForm
            key={`${round.number}-${review.you?.vote?.votedAt || "none"}`}
            review={review}
            busy={busy === "vote"} onVote={(decision, reason) => run("vote", voteOnReview(caseId, decision, reason), decision === "agree" ? "Recorded: you agree." : "Recorded: you disagree. Your reasons go to the Registrar and the panel lead.")} />
        )}

        {/* Majority decision (HEC §8.7) */}
        {review?.status === "voting" && review.majority?.allowed && review.majority.disagree > 0 && (
          <MajorityBox
            majority={review.majority}
            busy={busy === "majority"}
            onRecord={(note) => run("majority", recordMajorityDecision(caseId, note), "Majority decision recorded; the dissent is kept with it.")}
          />
        )}

        {/* Revise */}
        {review?.canRevise && round && (
          <ReviseForm
            key={`${round.number}-${round.tally.disagree > 0}`}
            review={review}
            busy={busy === "revise"}
            onRevise={(payload) => run("revise", reviseProposal(caseId, payload), payload.mode === "ai" ? "The AI agent is revising the proposal." : `Round ${round.number + 1} sent to the panel.`)}
          />
        )}

        {/* No review yet: the standalone suggestion */}
        {!round?.proposal && mode === "admin" && (
          <>
            {solution?.status === "generating" && (
              <p className="flex items-center gap-2.5 rounded-sm border border-gold/30 bg-gold/5 px-4 py-3 text-sm text-ink">
                <Spinner className="text-gold-deep" /> The AI agent is preparing a suggested solution for this case…
              </p>
            )}
            {solution?.status === "ready" && (
              <ProposalView proposal={solution} heading="AI-suggested solution" onOpenPdf={() => openPdf()} pdfBusy={pdfBusy} />
            )}
            {solution?.status === "failed" && <p className="text-xs text-red-700">The last attempt failed: {solution.error}</p>}
            {!active && solution?.status !== "generating" && (
              <div>
                {!regenOpen ? (
                  <button
                    type="button"
                    onClick={() => (solution?.status === "ready" ? setRegenOpen(true) : run("regen", regenerateSolution(caseId), "The AI agent is preparing a suggestion.").catch(showError))}
                    disabled={busy === "regen"}
                    className={
                      solution?.status === "ready"
                        ? "text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
                        : "rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
                    }
                  >
                    {solution?.status === "ready" ? "Ask the AI agent for a new suggestion" : busy === "regen" ? "Starting…" : "Generate a suggested solution"}
                  </button>
                ) : (
                  <div className="rounded-sm border border-line bg-white p-4">
                    <label htmlFor={`regen-${caseId}`} className="block text-sm font-medium text-ink">
                      Instructions for the AI <span className="font-normal text-text-soft">(optional)</span>
                    </label>
                    <input
                      id={`regen-${caseId}`}
                      value={regenNote}
                      maxLength={1000}
                      onChange={(e) => setRegenNote(e.target.value)}
                      placeholder="e.g. Consider that the respondent is the complainant's thesis supervisor."
                      className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
                    />
                    <div className="mt-3 flex items-center gap-3">
                      <button
                        type="button"
                        disabled={busy === "regen"}
                        onClick={() =>
                          run("regen", regenerateSolution(caseId, regenNote.trim()), "The AI agent is preparing a new suggestion.")
                            .then(() => {
                              setRegenOpen(false);
                              setRegenNote("");
                            })
                            .catch(showError)
                        }
                        className="rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
                      >
                        Generate new suggestion
                      </button>
                      <button type="button" onClick={() => setRegenOpen(false)} className="text-xs text-text-soft hover:text-ink">
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Admin: committee not assigned / start / restart */}
        {mode === "admin" && !data.committeeAssigned && (
          <p className="rounded-sm border border-line bg-paper-alt px-4 py-3 text-xs leading-relaxed text-text-soft">
            Assign this case to a committee in <span className="font-medium text-ink">Manage this case</span>. It then goes automatically to {data.panelSize} of that
            committee's members, each with a PDF copy of the suggested solution.
          </p>
        )}
        {mode === "admin" && (canStart || picking) && (
          <PanelPicker
            key={(data.panelOptions?.autoPick || []).join(",")}
            data={data}
            busy={busy === "start"}
            restarting={picking && active}
            onCancel={picking ? () => setPicking(false) : undefined}
            onStart={(ids) =>
              run("start", startReview(caseId, ids), `Sent to the ${data.panelSize} members. They've been emailed.`).then(() => setPicking(false))
            }
          />
        )}

        {review && <RoundHistory rounds={review.previousRounds} onOpenPdf={openPdf} />}
      </div>

      {pdf && <PdfViewerModal url={pdf.url} filename={pdf.filename} title={pdf.title} onClose={() => setPdf(null)} />}
    </section>
  );
}

export default CaseReviewPanel;
