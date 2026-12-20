import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import SeniorLayout from "../components/SeniorLayout.jsx";
import { Card, StatTile, ForwardedCaseRow, EmptyNote, BarList, SensitivityMix, MonthlyChart, RulesCard } from "../components/SeniorWidgets.jsx";
import { getSeniorDashboard } from "../services/seniorService.js";
import { errorText } from "../services/investigationService.js";

/**
 * Vice Chancellor — the competent authority. Sees the most serious cases
 * (critical, against an HOD, appeals, escalations, sensitive cases past
 * the deadline) plus a university-wide picture: hotspots, compliance with
 * the HEC deadline, and how the caseload is moving.
 */
function VcDashboard() {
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

  const title = "Vice Chancellor's dashboard";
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
  const monitored = data.forwardedOpen.filter((c) => c.acknowledged);

  return (
    <SeniorLayout
      active="dashboard"
      badge={data.attentionTotal}
      title={title}
      subtitle="High-profile (sensitive) cases are forwarded to you automatically: Critical complaints, complaints against a Head of Department or senior management, and escalations to the Senior Review Panel. The Registrar handles every case and acts on your directives."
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
              <Link to="/vc/cases" className="text-sm font-medium text-ink underline decoration-line underline-offset-4">
                All forwarded cases
              </Link>
            }
          >
            <p className="-mt-2 mb-4 text-xs text-text-soft">Most serious first, then nearest deadline. Open a case and mark it reviewed, or add a directive for the Registrar.</p>
            <div className="space-y-3">
              {data.attention.length ? (
                data.attention.map((c) => <ForwardedCaseRow key={c.id} c={c} base="/vc" />)
              ) : (
                <EmptyNote>Nothing is waiting for you. New critical cases will appear here as soon as they are filed.</EmptyNote>
              )}
            </div>
          </Card>

          {data.appeals.length > 0 && (
            <Card title="Appeals with your office">
              <p className="-mt-2 mb-4 text-xs text-text-soft">A party disagreed with the committee's decision (HEC Sec. 6).</p>
              <div className="space-y-3">
                {data.appeals.map((c) => (
                  <ForwardedCaseRow key={c.id} c={c} base="/vc" />
                ))}
              </div>
            </Card>
          )}

          <Card title="Being monitored">
            <p className="-mt-2 mb-4 text-xs text-text-soft">Open cases with your office that you've already reviewed.</p>
            <div className="space-y-3">
              {monitored.length ? (
                monitored.map((c) => <ForwardedCaseRow key={c.id} c={c} base="/vc" />)
              ) : (
                <EmptyNote>No reviewed cases are open.</EmptyNote>
              )}
            </div>
          </Card>
        </div>

        <div className="min-w-0 space-y-6">
          <Card title="University at a glance">
            <dl className="grid grid-cols-2 gap-4">
              {[
                ["Open cases", s.open],
                ["Overdue", s.overdue],
                ["Awaiting triage", s.pendingTriage],
                ["Avg. days to decide", s.decidedTotal ? s.avgResolutionDays : "—"],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">{k}</dt>
                  <dd className={`mt-1 font-serif text-2xl ${k === "Overdue" && v > 0 ? "text-red-700" : "text-ink"}`}>{v}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Card title="Open cases by sensitivity">
            <SensitivityMix mix={data.sensitivityMix} />
            <p className="mt-3 text-xs text-text-soft">All open cases university-wide, scored the same way as the cases forwarded to you.</p>
          </Card>

          <Card title="Department hotspots">
            <BarList
              rows={data.departmentHotspots.map((d) => ({
                label: d.department,
                value: d.open,
                sub: [d.critical && `${d.critical} critical`, d.sensitive && `${d.sensitive} sensitive`, d.overdue && `${d.overdue} overdue`].filter(Boolean).join(" · "),
              }))}
              emptyText="No open cases in any department."
            />
            <p className="mt-3 text-xs text-text-soft">Open cases per department, ranked by seriousness. Counts only — case details stay with the committee.</p>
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
        <RulesCard rules={data.rules} office="Vice Chancellor" />
      </div>
    </SeniorLayout>
  );
}

export default VcDashboard;
