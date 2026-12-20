// Parts of the AI agent's decision that come from examining the evidence and
// the rules: what each evidence item shows, the penalty the rules allow, the
// panel's composition, and how the AI judged each "disagree" reason.
import { useState } from "react";
import { AI_CHECK_LABEL } from "../services/reviewService.js";

const SUPPORT = {
  complainant: { label: "Supports the complaint", classes: "bg-red-50 text-red-800" },
  respondent: { label: "Supports the respondent", classes: "bg-sky-50 text-sky-900" },
  both: { label: "Points both ways", classes: "bg-gold-light/25 text-ink" },
  neither: { label: "Neutral", classes: "bg-paper-alt text-text-soft border border-line" },
  unclear: { label: "Unclear", classes: "bg-paper-alt text-text-soft border border-line" },
};
const WEIGHT = { strong: "Strong", moderate: "Moderate", weak: "Weak", none: "No weight" };

function Label({ children }) {
  return <h4 className="text-xs uppercase tracking-[0.08em] text-text-soft">{children}</h4>;
}

/** One line on what the AI actually looked at. */
export function EvidenceReviewedLine({ reviewed }) {
  if (!reviewed) return null;
  const notRead = (reviewed.items || []).filter((i) => i.kind !== "description" && !i.read);
  const bits = [
    reviewed.mode === "files" ? `Examined ${reviewed.filesRead} of ${reviewed.files} evidence file${reviewed.files === 1 ? "" : "s"}` : `${reviewed.files} evidence file${reviewed.files === 1 ? "" : "s"} (labels only)`,
    `${reviewed.witnessStatements} witness statement${reviewed.witnessStatements === 1 ? "" : "s"}`,
    `${reviewed.complainantReplies} ${reviewed.complainantReplies === 1 ? "reply" : "replies"} from the complainant`,
  ];
  return (
    <div className="text-xs text-text-soft">
      <p>{bits.join(" · ")}</p>
      {notRead.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {notRead.map((i) => (
            <li key={i.ref} className="text-orange-800">
              {i.ref} “{i.label}”: {i.note || "not examined"}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** What each evidence item, statement and reply shows, and how much weight it carries. */
export function EvidenceAssessment({ content }) {
  const [open, setOpen] = useState(true);
  const items = content?.evidenceAssessment || [];
  if (!items.length && !content?.evidenceReviewed) return null;
  return (
    <div className="mt-4 rounded-sm border border-line bg-paper-alt/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label>Evidence examined</Label>
        {items.length > 0 && (
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-xs text-text-soft underline decoration-line underline-offset-4 hover:text-ink">
            {open ? "Hide" : "Show"} each item
          </button>
        )}
      </div>
      <div className="mt-1.5">
        <EvidenceReviewedLine reviewed={content.evidenceReviewed} />
      </div>
      {open && items.length > 0 && (
        <ul className="mt-3 space-y-2.5">
          {items.map((e) => {
            const s = SUPPORT[e.supports] || SUPPORT.unclear;
            return (
              <li key={e.ref} className="rounded-sm border border-line bg-white px-3.5 py-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded bg-ink px-1.5 py-0.5 font-mono text-[11px] text-paper">{e.ref}</span>
                  {e.item && <span className="text-xs font-medium text-ink">{e.item}</span>}
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${s.classes}`}>{s.label}</span>
                  <span className="text-[11px] text-text-soft">Weight: {WEIGHT[e.weight] || e.weight}</span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-ink">{e.whatItShows}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const LEVEL = {
  none: { label: "No penalty", classes: "bg-paper-alt text-text-soft border border-line" },
  minor: { label: "Minor penalty", classes: "bg-gold-light/25 text-ink" },
  major: { label: "Major penalty", classes: "bg-red-50 text-red-800" },
};
const RESPONDENT = { student: "student", employee: "employee", third_party: "third party" };

/** The penalty, chosen from the list the rules allow for this respondent. */
export function PenaltyBox({ penalty }) {
  if (!penalty) return null;
  const l = LEVEL[penalty.level] || LEVEL.none;
  return (
    <div className="mt-4 rounded-sm border border-line bg-white p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Label>Penalty under the rules</Label>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${l.classes}`}>{l.label}</span>
        <span className="text-xs text-text-soft">respondent: {RESPONDENT[penalty.respondentType] || penalty.respondentType}</span>
      </div>
      {penalty.measures?.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-ink">
          {penalty.measures.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
      {penalty.reasoning && <p className="mt-2 text-xs leading-relaxed text-text-soft">{penalty.reasoning}</p>}
      {penalty.legalBasis && <p className="mt-1 text-xs text-ink">Legal basis: {penalty.legalBasis}</p>}
    </div>
  );
}

/** How each accepted objection was added to the decision. */
export function ObjectionResponses({ items }) {
  if (!items?.length) return null;
  return (
    <div className="mt-3 rounded-sm border border-gold/30 bg-gold/5 px-3.5 py-2.5">
      <p className="text-xs font-medium text-ink">Members' points added to this version</p>
      <ul className="mt-1.5 space-y-1.5">
        {items.map((o, i) => (
          <li key={i} className="text-xs leading-relaxed text-ink">
            <span className="font-medium">{o.member}:</span> {o.point}
            <span className="block text-text-soft">→ {o.howAddressed}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const CHECK_STYLE = { met: "text-gold-deep", "not met": "text-red-700", confirm: "text-orange-800" };
const CHECK_ICON = { met: "✓", "not met": "✗", confirm: "?" };

/** Inquiry committee composition (HEC §7.2; AJK Act s.3). */
export function CompositionChecks({ checks }) {
  const [open, setOpen] = useState(false);
  if (!checks?.length) return null;
  const issues = checks.filter((c) => c.status !== "met").length;
  return (
    <div className="mt-2.5 text-xs">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="text-text-soft underline decoration-line underline-offset-4 hover:text-ink">
        Panel composition under HEC §7.2 / AJK Act s.3 — {issues ? `${issues} point${issues === 1 ? "" : "s"} to confirm` : "all met"}
      </button>
      {open && (
        <ul className="mt-2 space-y-1.5 rounded-sm border border-line bg-white px-3.5 py-2.5">
          {checks.map((c) => (
            <li key={c.rule} className="flex gap-2">
              <span className={`w-3 shrink-0 font-semibold ${CHECK_STYLE[c.status] || ""}`} aria-hidden="true">
                {CHECK_ICON[c.status] || "•"}
              </span>
              <span>
                <span className="font-medium text-ink">{c.rule}</span> <span className={CHECK_STYLE[c.status]}>({c.status})</span>
                <span className="block text-text-soft">{c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const AI_CHECK_CLASSES = {
  checking: "bg-gold-light/25 text-ink",
  valid: "bg-gold/10 text-gold-deep",
  partly_valid: "bg-gold/10 text-gold-deep",
  overridden: "bg-ink/10 text-ink",
  not_valid: "bg-orange-50 text-orange-900",
  unchecked: "bg-paper-alt text-text-soft border border-line",
};

/** Under a "disagree" reason: the AI agent's verdict, and (for the Registrar/Chairperson) the override. */
export function AiCheckNote({ aiCheck, canOverride, onAccept, busy }) {
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState("");
  if (!aiCheck) return null;
  const label = aiCheck.status === "overridden" ? `${AI_CHECK_LABEL.overridden} ${aiCheck.overriddenByName}` : AI_CHECK_LABEL[aiCheck.status] || aiCheck.status;
  return (
    <div className="mt-2 ml-2.5">
      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${AI_CHECK_CLASSES[aiCheck.status] || ""}`}>
        {aiCheck.status === "checking" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-gold" aria-hidden="true" />}
        {label}
        {aiCheck.incorporated && aiCheck.incorporatedInRound ? ` · in round ${aiCheck.incorporatedInRound}` : ""}
      </span>
      {aiCheck.explanation && <p className="mt-1.5 text-xs leading-relaxed text-ink">{aiCheck.explanation}</p>}
      {aiCheck.acceptedPoints?.length > 0 && aiCheck.status === "partly_valid" && (
        <p className="mt-1 text-xs text-gold-deep">Accepted: {aiCheck.acceptedPoints.join(" · ")}</p>
      )}
      {aiCheck.rejectedPoints?.length > 0 && aiCheck.status === "partly_valid" && (
        <p className="mt-0.5 text-xs text-orange-800">Not accepted: {aiCheck.rejectedPoints.join(" · ")}</p>
      )}
      {aiCheck.legalReference && <p className="mt-0.5 text-[11px] text-text-soft">Rules: {aiCheck.legalReference}</p>}
      {aiCheck.source === "rules" && aiCheck.status !== "overridden" && <p className="mt-0.5 text-[11px] text-text-soft">Checked by the built-in rules{aiCheck.note ? ` — ${aiCheck.note}` : ""}</p>}
      {aiCheck.overrideNote && <p className="mt-0.5 text-[11px] text-text-soft">Note: {aiCheck.overrideNote}</p>}

      {canOverride && ["not_valid", "unchecked"].includes(aiCheck.status) && (
        <div className="mt-2">
          {!confirm ? (
            <button type="button" onClick={() => setConfirm(true)} className="text-xs font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold">
              Accept this reason anyway
            </button>
          ) : (
            <div className="rounded-sm border border-line bg-paper-alt p-3">
              <p className="text-xs text-ink">The AI agent will add this reason to the decision and all members vote again.</p>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
                placeholder="Why you're accepting it (optional, shown to the panel)"
                aria-label="Why you're accepting this reason"
                className="mt-2 w-full rounded-sm border border-line bg-white px-3 py-2 text-xs text-ink focus:border-gold focus:outline-none"
              />
              <div className="mt-2 flex items-center gap-3">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAccept(note.trim()).then(() => setConfirm(false))}
                  className="rounded-sm bg-ink px-3 py-1.5 text-xs font-medium text-paper hover:bg-ink-light disabled:opacity-60"
                >
                  {busy ? "Accepting…" : "Accept and revise"}
                </button>
                <button type="button" onClick={() => setConfirm(false)} className="text-xs text-text-soft hover:text-ink">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The members who issued the final decision, with designations. */
export function DecisionPanel({ panel, method, dissent }) {
  if (!panel?.length) return null;
  const majority = method === "majority";
  return (
    <>
    <p className="mt-3 text-xs font-medium text-gold-light">
      {majority
        ? `Decided by a majority of ${panel.length} of ${panel.length + (dissent?.length || 0)} review members (HEC §8.7):`
        : `Decided unanimously by ${panel.length} committee member${panel.length === 1 ? "" : "s"}:`}
    </p>
    <ul className="mt-1 space-y-0.5 text-xs text-paper/80">
      {panel.map((p) => (
        <li key={p.name}>
          <span className="font-medium text-paper">{p.name}</span> — {p.designation || "designation not recorded"} · {p.committeeRole}
        </li>
      ))}
    </ul>
    {majority && dissent?.length > 0 && (
      <>
        <p className="mt-2 text-xs font-medium text-gold-light">Dissent recorded:</p>
        <ul className="mt-1 space-y-0.5 text-xs text-paper/80">
          {dissent.map((d) => (
            <li key={d.name}>
              <span className="font-medium text-paper">{d.name}</span> — {d.designation || "designation not recorded"} · {d.committeeRole}
              {d.reason ? <span className="block italic text-paper/70">“{d.reason}”</span> : null}
            </li>
          ))}
        </ul>
      </>
    )}
    </>
  );
}
