import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import SeniorLayout from "../components/SeniorLayout.jsx";
import { Card, LevelBadge, StatusBadge, DaysLeft, RemarkList } from "../components/SeniorWidgets.jsx";
import DecidedBy from "../components/DecidedBy.jsx";
import { getForwardedCase, acknowledgeCase, addOfficeRemark, OFFICE_BASE, TRIGGER_LABEL } from "../services/seniorService.js";
import { getCurrentUser } from "../services/authService.js";
import { errorText, formatDate, formatDateTime } from "../services/investigationService.js";

/**
 * One case forwarded to the Vice Chancellor's or Registrar's office.
 * Read-only on the case itself (the inquiry stays with the committee and
 * admin); the office can mark it reviewed and leave remarks / directives
 * for the Registrar.
 */
function Field({ label, children }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{children}</dd>
    </div>
  );
}

function SeniorCaseDetail() {
  const { id } = useParams();
  const base = OFFICE_BASE[getCurrentUser()?.role] || "/vc";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [remark, setRemark] = useState("");
  const [remarkError, setRemarkError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    let cancelled = false;
    getForwardedCase(id)
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, [id]);

  function markReviewed() {
    setBusy(true);
    acknowledgeCase(id)
      .then((d) => {
        setData(d);
        setSaved("Marked as reviewed.");
        setTimeout(() => setSaved(""), 3000);
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  }

  function submitRemark(e) {
    e.preventDefault();
    if (remark.trim().length < 3) return setRemarkError("Write at least a few words.");
    setBusy(true);
    setRemarkError("");
    addOfficeRemark(id, remark.trim())
      .then((d) => {
        setData(d);
        setRemark("");
        setSaved("Remark sent to the Registrar.");
        setTimeout(() => setSaved(""), 3000);
      })
      .catch((err) => setRemarkError(errorText(err)))
      .finally(() => setBusy(false));
  }

  const back = (
    <Link to={`${base}/cases`} className="inline-flex items-center gap-1.5 text-sm text-text-soft hover:text-ink">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
        <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Back to forwarded cases
    </Link>
  );

  if (error && !data) {
    return (
      <SeniorLayout active="cases" title={`Case ${id}`}>
        {back}
        <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>
      </SeniorLayout>
    );
  }
  if (!data) {
    return (
      <SeniorLayout active="cases" title={`Case ${id}`}>
        <div className="py-24 text-center text-sm text-text-soft">Loading…</div>
      </SeniorLayout>
    );
  }

  const c = data.case;
  const r = data.referral;

  return (
    <SeniorLayout active="cases" title={`Case ${c.id}`} subtitle={`${c.category} · ${c.department}`}>
      {back}

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <LevelBadge level={data.sensitivity.level} score={data.sensitivity.score} />
        <StatusBadge status={c.status} />
        <span className={`text-xs ${c.priority === "High" ? "font-medium text-red-700" : "text-text-soft"}`}>Priority: {c.priority}</span>
        <DaysLeft daysLeft={c.daysLeft} status={c.status} />
        <span className="ml-auto flex items-center gap-3">
          {saved && <span role="status" className="text-xs font-medium text-gold-deep">{saved}</span>}
          {r.acknowledged ? (
            <span className="text-xs text-text-soft">
              Reviewed by {r.acknowledgedByName} · {formatDate(r.acknowledgedAt)}
            </span>
          ) : (
            <button
              type="button"
              onClick={markReviewed}
              disabled={busy}
              className="rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink-light disabled:opacity-60"
            >
              Mark as reviewed
            </button>
          )}
        </span>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="min-w-0 space-y-6">
          <Card title="Why this case is with your office">
            <p className="text-sm text-ink">{r.triggers[r.triggers.length - 1]?.reason || r.reason}</p>
            {data.sensitivity.reasons.length > 0 && (
              <>
                <p className="mt-4 text-xs uppercase tracking-[0.08em] text-text-soft">What makes it {data.sensitivity.level.toLowerCase()}</p>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {data.sensitivity.reasons.map((x) => (
                    <li key={x} className="rounded-full border border-line bg-paper-alt px-3 py-1 text-xs text-ink">
                      {x}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="mt-4 text-xs uppercase tracking-[0.08em] text-text-soft">History</p>
            <ol className="mt-2 space-y-1.5 text-sm">
              {r.triggers.map((t, i) => (
                <li key={i} className="flex flex-wrap gap-x-2 text-ink">
                  <span className="text-text-soft">{formatDateTime(t.date)}</span>
                  <span className="font-medium">{TRIGGER_LABEL[t.type] || t.type}</span>
                  {t.byName && t.byName !== "System" && <span className="text-text-soft">by {t.byName}</span>}
                </li>
              ))}
            </ol>
            {data.otherOffices.map((o) => (
              <p key={o.office} className="mt-4 rounded-sm bg-paper-alt px-3 py-2 text-xs text-text-soft">
                Also with the {o.officeLabel} since {formatDate(o.forwardedAt)} —{" "}
                {o.acknowledged ? `reviewed by ${o.acknowledgedByName}` : "not reviewed yet"}.
              </p>
            ))}
          </Card>

          <Card title="Complaint">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Field label="Category">{c.category}</Field>
              <Field label="Department">{c.department}</Field>
              <Field label="Filed by">
                {c.filedBy?.anonymous ? "Anonymous" : `${c.filedBy?.name || "—"}${c.filedBy?.regNumber && c.filedBy.regNumber !== "—" ? ` (${c.filedBy.regNumber})` : ""}`}
              </Field>
              <Field label="Against">
                {c.filedAgainst?.role}
                {c.filedAgainst?.name ? ` — ${c.filedAgainst.name}` : ""}
              </Field>
              <Field label="Committee">{c.committee === "Unassigned" ? "Not assigned yet" : c.committee}</Field>
              <Field label="Filed / deadline">
                {formatDate(c.dateFiled)} → {formatDate(c.deadline)}
              </Field>
              {c.outcome && <Field label="Outcome">{c.outcome}</Field>}
              {c.decidedBy?.members?.length > 0 && (
                <div className="sm:col-span-2">
                  <DecidedBy decidedBy={c.decidedBy} className="rounded-sm border border-line bg-paper-alt px-4 py-3" />
                </div>
              )}
              {c.appeal?.filed && <Field label="Appeal">Filed {formatDate(c.appeal.filedAt)}{c.appeal.reason ? ` — ${c.appeal.reason}` : ""}</Field>}
            </dl>
            <p className="mt-5 text-xs uppercase tracking-[0.08em] text-text-soft">Description</p>
            <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-ink">{c.description}</p>
            <p className="mt-5 text-xs uppercase tracking-[0.08em] text-text-soft">Evidence on file</p>
            {c.evidence.length ? (
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-ink">
                {c.evidence.map((e, i) => (
                  <li key={i}>{e.label}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-sm text-text-soft">None yet.</p>
            )}
            <p className="mt-2 text-xs text-text-soft">Files are viewed by the Registrar and the assigned committee; ask the Registrar if you need a copy.</p>
          </Card>

          <Card title="Timeline">
            <ol className="space-y-3 border-l border-line pl-5">
              {c.timeline.map((t, i) => (
                <li key={i} className="relative">
                  <span className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-gold" aria-hidden="true" />
                  <p className="text-xs text-text-soft">
                    {formatDateTime(t.date)} · {t.actor}
                  </p>
                  <p className="text-sm text-ink">{t.note}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="Remarks & directives">
            <p className="-mt-2 mb-4 text-xs text-text-soft">
              Seen by the Registrar only — never by the complainant, the respondent, the HOD or the committee.
            </p>
            <RemarkList remarks={data.remarks} />
            {c.status !== "Resolved" || c.appeal?.filed ? (
              <form onSubmit={submitRemark} className="mt-4">
                <label htmlFor="remark" className="block text-sm font-medium text-ink">
                  Add a remark
                </label>
                <textarea
                  id="remark"
                  rows={4}
                  maxLength={1000}
                  value={remark}
                  onChange={(e) => setRemark(e.target.value)}
                  placeholder="e.g. Put interim protective measures in place and report back within 48 hours."
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                />
                {remarkError && <p role="alert" className="mt-1 text-xs text-red-700">{remarkError}</p>}
                <div className="mt-2 flex items-center justify-between">
                  <span className="text-xs text-text-soft">{remark.length}/1000 · the Registrar is emailed (without the text)</span>
                  <button type="submit" disabled={busy} className="rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink-light disabled:opacity-60">
                    Send remark
                  </button>
                </div>
              </form>
            ) : null}
          </Card>
        </div>
      </div>
    </SeniorLayout>
  );
}

export default SeniorCaseDetail;
