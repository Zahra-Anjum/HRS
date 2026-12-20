import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import SeniorLayout from "../components/SeniorLayout.jsx";
import { Card, StatTile, ForwardedCaseRow, EmptyNote, BarList, SensitivityMix, MonthlyChart, RulesCard, StatusBadge } from "../components/SeniorWidgets.jsx";
import { getSeniorDashboard } from "../services/seniorService.js";
import { errorText } from "../services/investigationService.js";

/**
 * Registrar — administrative oversight. Sees sensitive and high-priority
 * cases, and keeps the process on time: deadlines, cases still waiting for
 * a committee, committee workload, and where cases are coming from.
 */
function CaseRef({ row }) {
  return row.forwarded ? (
    <Link to={`/registrar/cases/${row.id}`} className="font-medium text-ink underline decoration-line underline-offset-4">
      {row.id}
    </Link>
  ) : (
    <span className="font-medium text-ink" title="Not forwarded to your office — details stay with the Registrar and committee">
      {row.id}
    </span>
  );
}

function DaysCell({ days }) {
  if (days < 0) return <span className="font-medium text-red-700">{Math.abs(days)}d overdue</span>;
  return <span className="font-medium text-orange-800">{days}d left</span>;
}

function RegistrarDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getSeniorDashboard()
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  const title = "Registrar's dashboard";
  if (error) {
    return (
      <SeniorLayout active="dashboard" title={title}>
        <p role="alert" className="text-sm text-red-700">{error}</p>
      </SeniorLayout>
    );
  }
  if (!data) {
    return (
      <SeniorLayout active="dashboard" title={title}>
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading…</div>
      </SeniorLayout>
    );
  }

  const s = data.snapshot;

  return (
    <SeniorLayout
      active="dashboard"
      badge={data.attentionTotal}
      title={title}
      subtitle="Sensitive and high-priority complaints, overdue cases, appeals and escalations are forwarded to you automatically. Below them: what's at risk of missing the HEC deadline, and where the process is stuck."
    >
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {data.stats.map((st) => (
          <StatTile key={st.key} label={st.label} value={st.value} hint={st.hint} tone={st.tone} />
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0 space-y-6">
          <Card
            title={`Needs your attention${data.attentionTotal ? ` (${data.attentionTotal})` : ""}`}
            action={
              <Link to="/registrar/cases" className="text-sm font-medium text-ink underline decoration-line underline-offset-4">
                All forwarded cases
              </Link>
            }
          >
            <p className="-mt-2 mb-4 text-xs text-text-soft">Most serious first, then nearest deadline.</p>
            <div className="space-y-3">
              {data.attention.length ? (
                data.attention.map((c) => <ForwardedCaseRow key={c.id} c={c} base="/registrar" />)
              ) : (
                <EmptyNote>Nothing is waiting for you.</EmptyNote>
              )}
            </div>
          </Card>

          <Card title="Deadline watch">
            <p className="-mt-2 mb-4 text-xs text-text-soft">
              Every open case past, or within 7 days of, its HEC investigation deadline — university-wide. Underlined references are
              with your office; others show the reference only.
            </p>
            {data.deadlineWatch.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs uppercase tracking-[0.08em] text-text-soft">
                      <th className="py-2 pr-3 font-medium">Case</th>
                      <th className="py-2 pr-3 font-medium">Department</th>
                      <th className="py-2 pr-3 font-medium">Committee</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 text-right font-medium">Deadline</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.deadlineWatch.map((r) => (
                      <tr key={r.id} className="border-b border-line/60">
                        <td className="py-2.5 pr-3"><CaseRef row={r} /></td>
                        <td className="py-2.5 pr-3 text-ink">{r.department}</td>
                        <td className="py-2.5 pr-3 text-text-soft">{r.committee === "Unassigned" ? "Not assigned" : r.committee}</td>
                        <td className="py-2.5 pr-3"><StatusBadge status={r.status} /></td>
                        <td className="py-2.5 text-right"><DaysCell days={r.daysLeft} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyNote>No case is overdue or due within a week.</EmptyNote>
            )}
          </Card>

          <Card title="Waiting for a committee">
            <p className="-mt-2 mb-4 text-xs text-text-soft">Open cases the Registrar hasn't assigned to an inquiry committee yet (HEC Sec. 4), longest-waiting first.</p>
            {data.awaitingCommittee.length ? (
              <ul className="divide-y divide-line/70">
                {data.awaitingCommittee.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                    <span className="flex items-center gap-2">
                      <CaseRef row={r} />
                      <span className="text-text-soft">
                        {r.category} &middot; {r.department}
                      </span>
                    </span>
                    <span className={`text-xs ${r.daysWaiting >= 3 ? "font-medium text-orange-800" : "text-text-soft"}`}>
                      waiting {r.daysWaiting} day{r.daysWaiting === 1 ? "" : "s"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyNote>Every open case has a committee.</EmptyNote>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="Committee workload">
            {data.committeeWorkload.length ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-line text-xs uppercase tracking-[0.08em] text-text-soft">
                      <th className="py-2 pr-2 font-medium">Committee</th>
                      <th className="py-2 pr-2 text-right font-medium">Open</th>
                      <th className="py-2 pr-2 text-right font-medium">Overdue</th>
                      <th className="py-2 text-right font-medium">Avg age</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.committeeWorkload.map((w) => (
                      <tr key={w.committee} className="border-b border-line/60">
                        <td className="py-2.5 pr-2 text-ink">{w.committee === "Unassigned" ? "Not yet assigned" : w.committee}</td>
                        <td className="py-2.5 pr-2 text-right tabular-nums text-ink">{w.open}</td>
                        <td className={`py-2.5 pr-2 text-right tabular-nums ${w.overdue ? "font-medium text-red-700" : "text-text-soft"}`}>{w.overdue}</td>
                        <td className="py-2.5 text-right tabular-nums text-text-soft">{w.avgAgeDays}d</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-text-soft">No open cases.</p>
            )}
          </Card>

          <Card title="HEC deadline compliance">
            <p className="font-serif text-4xl text-ink">{s.compliancePct === null ? "—" : `${s.compliancePct}%`}</p>
            <p className="mt-1 text-sm text-text-soft">
              {s.decidedTotal
                ? `${s.decidedOnTime} of ${s.decidedTotal} decisions were made within the investigation window. Average ${s.avgResolutionDays} days from filing to decision.`
                : "No decisions recorded yet."}
            </p>
          </Card>

          <Card title="Open cases by department">
            <BarList
              rows={data.departmentBreakdown
                .filter((d) => d.open > 0)
                .map((d) => ({ label: d.department, value: d.open, sub: d.overdue ? `${d.overdue} overdue` : "" }))}
              emptyText="No open cases."
            />
          </Card>

          <Card title="Open cases by sensitivity">
            <SensitivityMix mix={data.sensitivityMix} />
          </Card>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Card title="Filed vs resolved — last 6 months">
          <MonthlyChart data={data.monthlyTrend} />
        </Card>
        <Card title="Open cases by category">
          <BarList rows={data.categoryBreakdown.map((c) => ({ label: c.label, value: c.count }))} emptyText="No open cases." />
        </Card>
      </div>

      <div className="mt-6">
        <RulesCard rules={data.rules} office="Registrar" />
      </div>
    </SeniorLayout>
  );
}

export default RegistrarDashboard;
