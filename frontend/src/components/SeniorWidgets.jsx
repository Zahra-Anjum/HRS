// Shared building blocks for the Vice Chancellor and Registrar dashboards.
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { STATUS_META } from "../data/constants.js";
import { TRIGGER_LABEL, LEVEL_META } from "../services/seniorService.js";
import { formatDate } from "../services/investigationService.js";


// Validated categorical pair (blue / aqua) for "filed" vs "resolved".
const SERIES = { filed: "#2a78d6", resolved: "#1baf7a" };

export function Card({ title, action, children, className = "" }) {
  return (
    <section className={`min-w-0 rounded-sm border border-line bg-paper p-5 sm:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="font-serif text-lg text-ink">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatTile({ label, value, hint, tone = "ink" }) {
  const valueColor = tone === "red" ? "text-red-700" : tone === "gold" ? "text-gold-deep" : "text-ink";
  return (
    <div className="rounded-sm border border-line bg-paper p-4 sm:p-5">
      <p className="text-xs uppercase tracking-[0.1em] text-text-soft">{label}</p>
      <p className={`mt-2 font-serif text-3xl ${valueColor}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-text-soft">{hint}</p>}
    </div>
  );
}

export function LevelBadge({ level, score }) {
  const meta = LEVEL_META[level] || LEVEL_META.Standard;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${meta.classes}`}>
      <span className="h-2 w-2 rounded-full" style={{ background: meta.color }} aria-hidden="true" />
      {level}
      {typeof score === "number" && <span className="font-normal opacity-70">· {score}</span>}
    </span>
  );
}

export function StatusBadge({ status }) {
  const meta = STATUS_META[status];
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${meta?.classes || "bg-paper-alt text-text-soft"}`}>{status}</span>;
}

export function DaysLeft({ daysLeft, status }) {
  if (status === "Resolved" || daysLeft === null || daysLeft === undefined) return <span className="text-xs text-text-soft">Closed</span>;
  if (daysLeft < 0) {
    const n = Math.abs(daysLeft);
    return <span className="text-xs font-medium text-red-700">{n} day{n === 1 ? "" : "s"} overdue</span>;
  }
  if (daysLeft <= 7) return <span className="text-xs font-medium text-orange-800">{daysLeft} day{daysLeft === 1 ? "" : "s"} left</span>;
  return <span className="text-xs text-text-soft">{daysLeft} days left</span>;
}

/** One forwarded case, as a clickable card. */
export function ForwardedCaseRow({ c, base }) {
  const why = c.latestTrigger?.reason || c.forwardReason;
  // Routine re-checks and pre-existing cases just show the reason.
  const event = c.latestTrigger?.type && !["backfill", "status_changed"].includes(c.latestTrigger.type) ? TRIGGER_LABEL[c.latestTrigger.type] : null;
  const role = c.respondentRole || "";
  const against = /^[A-Z]{2,}\b/.test(role) ? role : role.toLowerCase(); // keep "HOD" as is
  return (
    <Link
      to={`${base}/cases/${c.id}`}
      className="block rounded-sm border border-line bg-paper px-5 py-4 transition-colors hover:border-ink"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-serif text-lg text-ink">{c.id}</span>
            <LevelBadge level={c.level} />
            <StatusBadge status={c.status} />
            {!c.acknowledged && c.status !== "Resolved" && (
              <span className="rounded-full bg-ink px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-paper">New</span>
            )}
          </div>
          <p className="mt-1 text-sm text-text-soft">
            {c.category} &middot; {c.department} &middot; Against {against}
            {c.priority === "High" && <span className="text-red-700"> &middot; High priority</span>}
          </p>
          {why && (
            <p className="mt-1.5 text-xs text-ink">
              <span className="text-text-soft">{event ? `${event}: ` : "Why it's here: "}</span>
              {why}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-row items-center gap-3 sm:flex-col sm:items-end sm:gap-1">
          <DaysLeft daysLeft={c.daysLeft} status={c.status} />
          <span className="text-xs text-text-soft">{c.committee === "Unassigned" ? "No committee yet" : c.committee}</span>
          {c.remarksCount > 0 && <span className="text-xs text-text-soft">{c.remarksCount} remark{c.remarksCount === 1 ? "" : "s"}</span>}
        </div>
      </div>
    </Link>
  );
}

export function EmptyNote({ children }) {
  return <div className="rounded-sm border border-dashed border-line bg-paper px-5 py-8 text-center text-sm text-text-soft">{children}</div>;
}

/**
 * Horizontal bar list — magnitude by category. Value printed at the bar tip,
 * so nothing depends on hovering; the row is also focusable with a full label.
 */
export function BarList({ rows, color = "#2a78d6", emptyText = "Nothing to show yet." }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <p className="text-sm text-text-soft">{emptyText}</p>;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} tabIndex={0} aria-label={`${r.label}: ${r.value}${r.sub ? ` (${r.sub})` : ""}`} className="group outline-none" title={`${r.label}: ${r.value}${r.sub ? ` — ${r.sub}` : ""}`}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-sm text-ink">{r.label}</span>
            {r.sub && <span className="shrink-0 text-xs text-text-soft">{r.sub}</span>}
          </div>
          <div className="mt-1.5 flex items-center gap-2">
            <div className="h-2.5 flex-1">
              <div
                className="h-2.5 rounded-r-[4px] transition-opacity group-hover:opacity-80 group-focus:opacity-80"
                style={{ width: `${Math.max(2, (r.value / max) * 100)}%`, background: r.color || color }}
              />
            </div>
            <span className="w-8 shrink-0 text-right text-sm font-medium tabular-nums text-ink">{r.value}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Open cases by sensitivity level (status colors + text labels). */
export function SensitivityMix({ mix }) {
  return <BarList rows={mix.map((m) => ({ label: m.label, value: m.count, color: LEVEL_META[m.label]?.color }))} emptyText="No open cases." />;
}

function niceStep(max) {
  if (max <= 4) return 1;
  const raw = max / 4;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow;
}

const monthLabel = (m) => new Date(`${m}-01T00:00:00Z`).toLocaleString(undefined, { month: "short", timeZone: "UTC" });

function columnPath(x, y, w, h) {
  if (h <= 0) return "";
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

/** Filed vs resolved per month — grouped columns, hover/focus tooltip, table view. */
export function MonthlyChart({ data }) {
  const [hover, setHover] = useState(null);
  const [asTable, setAsTable] = useState(false);
  const W = 560;
  const H = 210;
  const pad = { l: 34, r: 8, t: 12, b: 28 };
  const innerW = W - pad.l - pad.r;
  const innerH = H - pad.t - pad.b;

  const { step, top } = useMemo(() => {
    const max = Math.max(1, ...data.flatMap((d) => [d.filed, d.resolved]));
    const s = niceStep(max);
    return { step: s, top: Math.ceil(max / s) * s };
  }, [data]);

  const ticks = [];
  for (let v = 0; v <= top; v += step) ticks.push(v);
  const band = innerW / Math.max(1, data.length);
  const barW = Math.min(18, band / 3);
  const yOf = (v) => pad.t + innerH - (v / top) * innerH;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-xs text-text-soft" aria-hidden="true">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: SERIES.filed }} /> Filed
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: SERIES.resolved }} /> Resolved
          </span>
        </div>
        <button type="button" onClick={() => setAsTable((v) => !v)} className="text-xs font-medium text-ink underline decoration-line underline-offset-4">
          {asTable ? "Show chart" : "Show as table"}
        </button>
      </div>

      {asTable ? (
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-line text-xs uppercase tracking-[0.08em] text-text-soft">
              <th className="py-2 font-medium">Month</th>
              <th className="py-2 text-right font-medium">Filed</th>
              <th className="py-2 text-right font-medium">Resolved</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.month} className="border-b border-line/60">
                <td className="py-2 text-ink">{monthLabel(d.month)} {d.month.slice(0, 4)}</td>
                <td className="py-2 text-right tabular-nums text-ink">{d.filed}</td>
                <td className="py-2 text-right tabular-nums text-ink">{d.resolved}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative mx-auto max-w-[760px]">
          <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Complaints filed and resolved per month, last six months">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={W - pad.r} y1={yOf(t)} y2={yOf(t)} stroke={t === 0 ? "#c3c2b7" : "#e6ecef"} strokeWidth="1" />
                <text x={pad.l - 8} y={yOf(t) + 4} textAnchor="end" fontSize="11" fill="#55707d" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {t}
                </text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = pad.l + band * i + band / 2;
              const x1 = cx - barW - 1;
              const x2 = cx + 1;
              const active = hover === i;
              return (
                <g
                  key={d.month}
                  tabIndex={0}
                  role="button"
                  aria-label={`${monthLabel(d.month)}: ${d.filed} filed, ${d.resolved} resolved`}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  style={{ outline: "none", cursor: "default" }}
                >
                  <rect x={pad.l + band * i} y={pad.t} width={band} height={innerH} fill={active ? "rgba(13,36,56,0.04)" : "transparent"} />
                  <path d={columnPath(x1, yOf(d.filed), barW, yOf(0) - yOf(d.filed))} fill={SERIES.filed} opacity={hover === null || active ? 1 : 0.55} />
                  <path d={columnPath(x2, yOf(d.resolved), barW, yOf(0) - yOf(d.resolved))} fill={SERIES.resolved} opacity={hover === null || active ? 1 : 0.55} />
                  <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill="#55707d">
                    {monthLabel(d.month)}
                  </text>
                </g>
              );
            })}
          </svg>
          {hover !== null && data[hover] && (
            <div
              className="pointer-events-none absolute top-1 rounded-sm border border-line bg-white px-3 py-2 text-xs shadow-sm"
              style={{ left: `${((pad.l + band * hover + band / 2) / W) * 100}%`, transform: "translateX(-50%)" }}
              role="status"
            >
              <p className="font-medium text-text-soft">
                {monthLabel(data[hover].month)} {data[hover].month.slice(0, 4)}
              </p>
              {["filed", "resolved"].map((k) => (
                <p key={k} className="mt-1 flex items-center gap-2">
                  <span className="h-[2px] w-3" style={{ background: SERIES[k] }} aria-hidden="true" />
                  <span className="font-semibold tabular-nums text-ink">{data[hover][k]}</span>
                  <span className="text-text-soft">{k === "filed" ? "Filed" : "Resolved"}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** "How cases reach this office" — the routing rules in plain language. */
export function RulesCard({ rules, office }) {
  if (!rules) return null;
  return (
    <details className="rounded-sm border border-line bg-paper p-5 sm:p-6">
      <summary className="cursor-pointer font-serif text-lg text-ink">How cases reach your office</summary>
      <div className="mt-4 grid gap-6 text-sm md:grid-cols-2">
        <div>
          <p className="text-xs uppercase tracking-[0.08em] text-text-soft">Forwarded to you automatically when</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink">
            {(rules.offices?.[office] || []).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-text-soft">
            {rules.mode === "high-profile" ? `${rules.note} ` : ""}The Registrar can also forward any case by hand. If a case with your office
            later becomes more serious (priority raised, overdue, appealed, escalated), it comes back to "Needs your attention".
          </p>
        </div>
        <div>
          <p className="text-xs uppercase tracking-[0.08em] text-text-soft">How sensitivity is scored</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink">
            {(rules.scoring || []).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-text-soft">{(rules.levels || []).map((l) => `${l.level}: ${l.rule}`).join(" · ")}</p>
        </div>
      </div>
    </details>
  );
}

export function RemarkList({ remarks }) {
  if (!remarks?.length) return <p className="text-sm text-text-soft">No remarks yet.</p>;
  return (
    <ul className="space-y-3">
      {remarks.map((r) => (
        <li key={r.id} className="rounded-sm border border-line bg-paper-alt px-4 py-3">
          <p className="text-xs text-text-soft">
            <span className="font-medium text-ink">{r.byName}</span> &middot; {r.office === "Vice Chancellor" ? "Office of the Vice Chancellor" : "Registrar's Office"} &middot;{" "}
            {formatDate(r.date)}
          </p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-ink">{r.text}</p>
        </li>
      ))}
    </ul>
  );
}
