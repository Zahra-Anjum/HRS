import { useCallback, useEffect, useState } from "react";
import { LevelBadge, RemarkList } from "./SeniorWidgets.jsx";
import { getAdminReferralView, forwardCaseToOffice } from "../services/seniorService.js";
import { errorText, formatDate } from "../services/investigationService.js";

/**
 * Admin case page: the case's sensitivity, whether it has been forwarded to
 * the Vice Chancellor / Registrar (and whether they've reviewed it), their
 * remarks, and a manual "forward" for cases the rules didn't catch.
 * `refreshKey` reloads it after the Registrar saves "Manage this case".
 */
const OFFICE_LABEL = { "Vice Chancellor": "Vice Chancellor", Registrar: "Registrar" };

function SeniorReferralPanel({ caseId, refreshKey }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [office, setOffice] = useState("Vice Chancellor");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState("");

  const load = useCallback(() => {
    getAdminReferralView(caseId)
      .then(setData)
      .catch((err) => setError(errorText(err)));
  }, [caseId]);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  function forward(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    forwardCaseToOffice(caseId, office, note.trim())
      .then((d) => {
        setData(d);
        setNote("");
        setSaved(`Forwarded to the ${office}.`);
        setTimeout(() => setSaved(""), 4000);
      })
      .catch((err) => setError(errorText(err)))
      .finally(() => setBusy(false));
  }

  return (
    <div className="rounded-sm border border-line bg-paper p-5">
      <h2 className="font-serif text-lg text-ink">Vice Chancellor</h2>
      <p className="mt-1 text-xs text-text-soft">High-profile (sensitive) cases are forwarded to the Vice Chancellor automatically.</p>

      {!data && !error && <p className="mt-4 text-xs text-text-soft">Loading…</p>}
      {error && <p role="alert" className="mt-3 text-xs text-red-700">{error}</p>}

      {data && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-xs uppercase tracking-[0.08em] text-text-soft">Sensitivity</span>
            <LevelBadge level={data.sensitivity.level} score={data.sensitivity.score} />
          </div>
          {data.sensitivity.reasons.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {data.sensitivity.reasons.map((x) => (
                <li key={x} className="rounded-full border border-line bg-paper-alt px-2.5 py-0.5 text-[11px] text-ink">
                  {x}
                </li>
              ))}
            </ul>
          )}

          {data.mode === "high-profile" && (
            <p className={`mt-3 rounded-sm px-3 py-2 text-xs ${data.highProfile?.length ? "bg-orange-50 text-orange-900" : "bg-paper-alt text-text-soft"}`}>
              {data.highProfile?.length
                ? `High-profile case: ${data.highProfile.join("; ")}. It goes to the Vice Chancellor.`
                : "Not a high-profile case, so you handle it. Only high-profile cases go to the Vice Chancellor."}
            </p>
          )}

          <div className="mt-4 space-y-2">
            {data.referrals.some((r) => !r.retired) ? (
              data.referrals
                .filter((r) => !r.retired)
                .map((r) => (
                  <div key={r.office} className="rounded-sm border border-line bg-paper-alt px-3 py-2.5 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-ink">{r.officeLabel}</span>
                      <span className={`text-xs ${r.acknowledged ? "text-gold-deep" : "font-medium text-orange-800"}`}>
                        {r.acknowledged ? `Reviewed ${formatDate(r.acknowledgedAt)}` : "Not reviewed yet"}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-text-soft">
                      Since {formatDate(r.forwardedAt)} · {r.triggers[r.triggers.length - 1]?.reason || r.reason}
                    </p>
                  </div>
                ))
            ) : (
              <p className="text-sm text-text-soft">Not with the Vice Chancellor.</p>
            )}
            {data.referrals
              .filter((r) => r.retired)
              .map((r) => (
                <p key={`retired-${r.office}`} className="text-xs text-text-soft">
                  Was with the {r.officeLabel} under the earlier rules; closed on {formatDate(r.retiredAt)}
                  {r.retiredReason ? ` — ${r.retiredReason}` : " (not high-profile)."}
                </p>
              ))}
          </div>

          {data.officeAccounts === 0 && (
            <p className="mt-3 rounded-sm bg-orange-50 px-3 py-2 text-xs text-orange-900">
              No Vice Chancellor account exists yet, so nobody can see forwarded cases. Invite one under Users (role "Vice
              Chancellor").
            </p>
          )}

          {data.remarks.length > 0 && (
            <div className="mt-4">
              <p className="mb-2 text-xs uppercase tracking-[0.08em] text-text-soft">Remarks from the Vice Chancellor</p>
              <RemarkList remarks={data.remarks} />
            </div>
          )}

          {data.rules && (
            <details className="mt-4 rounded-sm border border-line bg-paper-alt px-3.5 py-2.5 text-xs">
              <summary className="cursor-pointer font-medium text-ink">How forwarding works</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-4 text-ink">
                <li>Every complaint is scored for sensitivity when it is filed, and again whenever its priority, status, appeal or outcome changes.</li>
                <li>
                  The score decides the level — {(data.rules.levels || []).map((l) => `${l.level}: ${l.rule.toLowerCase()}`).join("; ")}.
                </li>
                <li>
                  {data.rules.note || "The level, priority and case events decide whether it goes to the Vice Chancellor (below)."} The Vice
                  Chancellor is emailed (without case details) and sees the case on the VC dashboard.
                </li>
                <li>The Vice Chancellor marks the case reviewed and may send you remarks or directives, shown here. You act on them with the tools on this page; the Vice Chancellor can't change the case.</li>
                <li>Forwarding is never undone. If the case gets worse later (priority raised, overdue, appeal, escalation), it goes back to the Vice Chancellor's "Needs your attention" list.</li>
              </ol>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {Object.entries(data.rules.offices || {}).map(([office, list]) => (
                  <div key={office}>
                    <p className="font-medium text-ink">{office}</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-text-soft">
                      {list.map((r) => (
                        <li key={r}>{r}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
              <p className="mt-3 font-medium text-ink">Scoring</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4 text-text-soft">
                {(data.rules.scoring || []).map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </details>
          )}

          <form onSubmit={forward} className="mt-4 border-t border-line pt-4">
            <p className="text-sm font-medium text-ink">Forward by hand</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <select
                value={office}
                onChange={(e) => setOffice(e.target.value)}
                aria-label="Office"
                className="rounded-sm border border-line bg-white px-3 py-2 text-sm text-ink focus:border-gold focus:outline-none"
              >
                {data.offices.map((o) => (
                  <option key={o} value={o}>
                    {OFFICE_LABEL[o] || o}
                  </option>
                ))}
              </select>
              <input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={300}
                placeholder="Reason (optional)"
                aria-label="Reason for forwarding"
                className="min-w-[140px] flex-1 rounded-sm border border-line bg-white px-3 py-2 text-sm text-ink focus:border-gold focus:outline-none"
              />
              <button type="submit" disabled={busy} className="rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink-light disabled:opacity-60">
                Forward
              </button>
            </div>
            {saved && <p role="status" className="mt-2 text-xs font-medium text-gold-deep">{saved}</p>}
          </form>
        </>
      )}
    </div>
  );
}

export default SeniorReferralPanel;
