// One inquiry committee's members: committee role, designation, department,
// when they last signed in, and any conflict-of-interest flags for the case
// being assigned. Only people who have registered or signed in are listed —
// the backend leaves out unused demo accounts and typed-in names, and
// `hiddenNote` says how many were left out.

import { formatDate } from "../services/investigationService.js";

const CHECK_CLASS = { met: "text-gold-deep", "not met": "text-red-700", confirm: "text-orange-800" };
const CHECK_ICON = { met: "✓", "not met": "✗", confirm: "?" };

function CommitteeRoster({ committee, showCaseHints = false, className = "" }) {
  if (!committee) return null;
  const issues = (committee.composition || []).filter((c) => c.status !== "met");
  return (
    <div className={`rounded-sm border border-line bg-white ${className}`}>
      <div className="border-b border-line px-4 py-3">
        <p className="text-sm font-medium text-ink">
          {committee.name}
          <span className="ml-2 text-xs font-normal text-text-soft">
            {committee.members.length} {committee.signedInOnly ? "signed-in " : ""}member{committee.members.length === 1 ? "" : "s"} · {committee.openCases} open case{committee.openCases === 1 ? "" : "s"}
          </span>
        </p>
        {committee.scope && <p className="mt-0.5 text-xs text-text-soft">Covers: {committee.scope}</p>}
      </div>

      <ul className="divide-y divide-line">
        {committee.members.length === 0 && !committee.hiddenNote && (
          <li className="px-4 py-3 text-xs text-text-soft">No one on this committee has registered or signed in to the portal yet.</li>
        )}
        {committee.members.map((m) => (
          <li key={`${m.name}-${m.committeeRole}`} className={`px-4 py-2.5 ${m.isYou ? "bg-gold/5" : ""}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <p className="text-sm text-ink">
                <span className="font-medium">{m.name}</span>
                {m.isYou && <span className="ml-1.5 text-xs text-gold-deep">(you)</span>}
                {m.isChair && <span className="ml-2 rounded-full bg-ink px-2 py-0.5 text-[10px] font-medium uppercase tracking-[0.06em] text-paper">Chair</span>}
              </p>
              <span className={`text-[11px] ${m.hasAccount && m.accountStatus === "Portal account" ? "text-gold-deep" : "text-orange-800"}`}>
                {m.accountStatus === "Portal account" && m.lastSignedInAt ? `Last signed in ${formatDate(m.lastSignedInAt)}` : m.accountStatus}
              </span>
            </div>
            <p className="text-xs text-text-soft">
              {m.designation || "Designation not recorded"} · {m.committeeRole}
              {m.department ? ` · ${m.department}` : ""}
              {m.email ? ` · ${m.email}` : ""}
            </p>
            {m.flags?.map((f) => (
              <p key={f} className="mt-1 text-xs font-medium text-orange-800">
                ⚠ {f}
              </p>
            ))}
          </li>
        ))}
      </ul>
      {(committee.hiddenNote || committee.chairHidden) && (
        <div className="border-t border-line px-4 py-2 text-xs text-text-soft">
          {committee.hiddenNote}
          {committee.chairHidden && <span className="block text-orange-800">The Chairperson hasn't signed in yet.</span>}
        </div>
      )}

      <div className="border-t border-line px-4 py-2.5 text-xs">
        {showCaseHints && (
          <p className={committee.canReview ? "text-text-soft" : "font-medium text-orange-800"}>
            {committee.canReview
              ? `Saving sends this case to 3 of the ${committee.reviewers} signed-in members (Chair first) to review the AI-suggested decision.`
              : committee.reviewers === 0
                ? "No member of this committee has signed in to the portal yet — you'll pick the 3-member panel below after saving."
                : `Only ${committee.reviewers} member${committee.reviewers === 1 ? " has" : "s have"} signed in to the portal — you'll pick the rest of the 3-member panel below after saving.`}
          </p>
        )}
        <details className={showCaseHints ? "mt-1.5" : ""}>
          <summary className="cursor-pointer text-text-soft">
            Composition under HEC §7.2 / AJK Act s.3 — {issues.length ? `${issues.length} point${issues.length === 1 ? "" : "s"} to confirm` : "all met"}
          </summary>
          <ul className="mt-1.5 space-y-1">
            {(committee.composition || []).map((c) => (
              <li key={c.rule} className="flex gap-2">
                <span className={`w-3 shrink-0 font-semibold ${CHECK_CLASS[c.status] || ""}`} aria-hidden="true">
                  {CHECK_ICON[c.status] || "•"}
                </span>
                <span className="text-ink">
                  {c.rule} <span className={CHECK_CLASS[c.status]}>({c.status})</span>
                  <span className="block text-text-soft">{c.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  );
}

export default CommitteeRoster;
