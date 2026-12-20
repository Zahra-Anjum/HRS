import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import AdminLayout from "../components/AdminLayout.jsx";
import EvidenceGallery from "../components/EvidenceGallery.jsx";
import PdfViewerModal from "../components/PdfViewerModal.jsx";
import { STATUS_META, COMPLAINT_STATUSES } from "../data/constants.js";
import { getComplaintById, updateComplaint, addTimelineEntry, fetchCaseDocument } from "../services/complaintService.js";
import { getCommittees, getCommitteeRosters } from "../services/committeeService.js";
import CommitteeRoster from "../components/CommitteeRoster.jsx";
import CaseInvestigationTools from "../components/CaseInvestigationTools.jsx";
import CaseMemberAssignment from "../components/CaseMemberAssignment.jsx";
import CaseReviewPanel from "../components/CaseReviewPanel.jsx";
import SeniorReferralPanel from "../components/SeniorReferralPanel.jsx";
import DecidedBy from "../components/DecidedBy.jsx";

const TODAY = new Date("2026-09-11");

function daysRemaining(deadline) {
  return Math.ceil((new Date(deadline) - TODAY) / (1000 * 60 * 60 * 24));
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status];
  return (
    <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium ${meta.classes}`}>
      {status}
    </span>
  );
}

function AdminComplaintDetail() {
  const { id } = useParams();

  const [base, setBase] = useState(null);
  const [committees, setCommittees] = useState([]);
  const [rosters, setRosters] = useState([]); // members of each committee, checked against this case
  const [loading, setLoading] = useState(true);

  const [status, setStatus] = useState("Pending review");
  const [committee, setCommittee] = useState("Unassigned");
  const [priority, setPriority] = useState("Medium");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  // Generated PDFs (case summary / decision letter)
  const [docLoading, setDocLoading] = useState("");
  const [docError, setDocError] = useState("");
  const [docPreview, setDocPreview] = useState(null); // { url, filename, title }

  useEffect(() => {
    let cancelled = false;
    Promise.all([getComplaintById(id), getCommittees()]).then(([complaint, committeeList]) => {
      if (cancelled) return;
      setBase(complaint);
      setCommittees(committeeList);
      if (complaint) {
        setStatus(complaint.status);
        setCommittee(complaint.committee);
        setPriority(complaint.priority);
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Who is on each committee — shown under "Assign to committee".
  useEffect(() => {
    let cancelled = false;
    getCommitteeRosters(id)
      .then((list) => !cancelled && setRosters(list || []))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id]);
  const selectedRoster = rosters.find((r) => r.name === committee);

  // Release the PDF blob URL when the preview closes or the page unmounts.
  useEffect(() => {
    if (!docPreview) return undefined;
    return () => URL.revokeObjectURL(docPreview.url);
  }, [docPreview]);

  const remaining = base ? daysRemaining(base.deadline) : null;
  const committeeOptions = useMemo(() => ["Unassigned", ...committees.map((c) => c.name)], [committees]);

  if (loading) {
    return (
      <AdminLayout active="complaints" title="Loading…">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading case file…</div>
      </AdminLayout>
    );
  }

  if (!base) {
    return (
      <AdminLayout active="complaints" title="Case not found">
        <div className="rounded-sm border border-line bg-paper p-8 text-center">
          <p className="text-sm text-text-soft">
            We couldn't find a complaint with the ID <span className="font-medium text-ink">{id}</span>.
          </p>
          <Link
            to="/admin/complaints"
            className="mt-4 inline-block text-sm font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
          >
            Back to complaints
          </Link>
        </div>
      </AdminLayout>
    );
  }

  const decisionIssued = base.status === "Resolved" || base.status === "Appeal in review";

  function openDocument(type) {
    const meta = {
      summary: { title: `Case summary — ${base.id}`, filename: `${base.id}-case-summary.pdf` },
      "decision-letter": { title: `Decision letter — ${base.id}`, filename: `${base.id}-decision-letter.pdf` },
    }[type];
    setDocLoading(type);
    setDocError("");
    fetchCaseDocument(base.id, type)
      .then((blob) => setDocPreview({ url: URL.createObjectURL(blob), ...meta }))
      .catch((err) => setDocError(err.message || "Couldn't generate the document."))
      .finally(() => setDocLoading(""));
  }

  function handleAssign(event) {
    event.preventDefault();
    setSaving(true);
    const summary = `Assigned to ${committee}. Priority set to ${priority}. Status updated to "${status}".${
      note.trim() ? ` Note: ${note.trim()}` : ""
    }`;

    updateComplaint(base.id, { status, committee, priority })
      .then(() => addTimelineEntry(base.id, { date: "2026-09-11", actor: "Registrar", note: summary }))
      .then((updated) => {
        setBase(updated);
        setNote("");
        setSaved(true);
        setTimeout(() => setSaved(false), 2500);
      })
      .finally(() => setSaving(false));
  }

  return (
    <AdminLayout active="complaints" title={base.id} subtitle="Full case file, evidence, and administrative actions.">
      <Link
        to="/admin/complaints"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-text-soft hover:text-ink"
      >
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" aria-hidden="true">
          <path d="M15 5 8 12l7 7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        Back to complaints
      </Link>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <StatusBadge status={base.status} />
        <span className="text-xs text-text-soft">
          {base.status === "Resolved"
            ? "Closed"
            : remaining < 0
            ? `${Math.abs(remaining)} day${Math.abs(remaining) === 1 ? "" : "s"} overdue`
            : `${remaining} day${remaining === 1 ? "" : "s"} left on 30-day window`}
        </span>
        <span className="text-xs text-text-soft">&middot; Priority: {base.priority}</span>
      </div>

      {/* Phones and tablets: the case page is one long column, so offer quick jumps */}
      <nav aria-label="Jump to a section" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:hidden">
        {[
          ["case-manage", "Manage case"],
          ["case-overview", "Overview"],
          ["case-review", "Committee review"],
          ["case-timeline", "Timeline"],
          ["case-investigation", "Investigation"],
          ["case-vc", "Vice Chancellor"],
          ["case-documents", "Documents"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}
            className="shrink-0 rounded-full border border-line bg-paper px-3 py-1.5 text-xs font-medium text-ink active:bg-paper-alt"
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-6">
          <div id="case-overview" className="scroll-mt-20 rounded-sm border border-line bg-paper p-6">
            <h2 className="font-serif text-lg text-ink">Complaint overview</h2>
            <dl className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Category</dt>
                <dd className="mt-1 text-sm text-ink">{base.category}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Department</dt>
                <dd className="mt-1 text-sm text-ink">{base.department}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Filed by</dt>
                <dd className="mt-1 text-sm text-ink">
                  {base.filedBy.anonymous
                    ? "Anonymous"
                    : `${base.filedBy.name}${base.filedBy.regNumber && base.filedBy.regNumber !== "—" ? ` (${base.filedBy.regNumber})` : ""}`}
                </dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Filed against</dt>
                <dd className="mt-1 text-sm text-ink">{base.filedAgainst.role}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Date filed</dt>
                <dd className="mt-1 text-sm text-ink">{base.dateFiled}</dd>
              </div>
              <div>
                <dt className="text-xs uppercase tracking-[0.08em] text-text-soft">Investigation deadline</dt>
                <dd className="mt-1 text-sm text-ink">{base.deadline}</dd>
              </div>
            </dl>

            <h3 className="mt-6 text-xs uppercase tracking-[0.08em] text-text-soft">Description</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink">{base.description}</p>

            {base.outcome && (
              <>
                <h3 className="mt-6 text-xs uppercase tracking-[0.08em] text-text-soft">Recorded outcome</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink">{base.outcome}</p>
                <DecidedBy decidedBy={base.decidedBy} className="mt-3 rounded-sm border border-line bg-paper-alt px-4 py-3" />
              </>
            )}

            <h3 className="mt-6 text-xs uppercase tracking-[0.08em] text-text-soft">
              Evidence on file{base.evidenceItems?.length ? ` (${base.evidenceItems.length})` : ""}
            </h3>
            <EvidenceGallery caseId={base.id} items={base.evidenceItems} />
          </div>

          <div id="case-review" className="scroll-mt-20">
            <CaseReviewPanel
              caseId={base.id}
              mode="admin"
              committee={base.committee}
              onCaseChanged={() => getComplaintById(base.id).then((c) => c && setBase(c))}
            />
          </div>

          <div id="case-timeline" className="scroll-mt-20 rounded-sm border border-line bg-paper p-6">
            <h2 className="font-serif text-lg text-ink">Case timeline</h2>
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

          <div id="case-investigation" className="scroll-mt-20">
            <CaseInvestigationTools caseId={base.id} mode="admin" />
          </div>
        </div>

        <div className="space-y-6">
          <form id="case-manage" onSubmit={handleAssign} className="scroll-mt-20 rounded-sm border border-line bg-paper-alt p-5">
            <h2 className="font-serif text-lg text-ink">Manage this case</h2>
            <p className="mt-1 text-xs text-text-soft">
              Changes are logged to the case timeline and visible to the assigned committee.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label htmlFor="committee" className="block text-sm font-medium text-ink">
                  Assign to committee
                </label>
                <select
                  id="committee"
                  value={committee}
                  onChange={(e) => setCommittee(e.target.value)}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                >
                  {committeeOptions.map((c) => {
                    const r = rosters.find((x) => x.name === c);
                    return (
                      <option key={c} value={c}>
                        {r
                          ? `${c} — ${r.members.length} ${r.signedInOnly ? "signed-in " : ""}member${r.members.length === 1 ? "" : "s"} · Chair: ${
                              r.members.find((m) => m.isChair)?.name || r.chair || "not signed in yet"
                            }`
                          : c}
                      </option>
                    );
                  })}
                </select>
                {committee !== "Unassigned" && selectedRoster && (
                  <CommitteeRoster committee={selectedRoster} showCaseHints={committee !== base.committee} className="mt-2.5" />
                )}
              </div>

              <div>
                <label htmlFor="status" className="block text-sm font-medium text-ink">
                  Status
                </label>
                <select
                  id="status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                >
                  {COMPLAINT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="priority" className="block text-sm font-medium text-ink">
                  Priority
                </label>
                <select
                  id="priority"
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </div>

              <div>
                <label htmlFor="note" className="block text-sm font-medium text-ink">
                  Internal note (optional)
                </label>
                <textarea
                  id="note"
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g. Requested extension approved through 30 Sept."
                  className="mt-1.5 w-full resize-none rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-sm bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
              >
                {saving ? "Saving…" : "Save changes"}
              </button>
              {saved && (
                <p role="status" className="text-xs font-medium text-gold-deep">
                  ✓ Case updated.
                </p>
              )}
            </div>
          </form>

          <CaseMemberAssignment caseId={base.id} committee={base.committee} onChanged={() => getComplaintById(base.id).then((c) => c && setBase(c))} />

          <div id="case-vc" className="scroll-mt-20">
            <SeniorReferralPanel caseId={base.id} refreshKey={`${base.priority}|${base.status}|${base.caseOutcomeCode || ""}`} />
          </div>

          <div id="case-documents" className="scroll-mt-20 rounded-sm border border-line bg-paper p-5">
            <h2 className="font-serif text-lg text-ink">Documents</h2>
            <div className="mt-4 space-y-2.5">
              <button
                type="button"
                onClick={() => openDocument("summary")}
                disabled={Boolean(docLoading)}
                className="flex w-full items-center justify-between rounded-sm border border-line px-4 py-2.5 text-sm text-ink hover:border-ink disabled:opacity-60"
              >
                Case summary (PDF)
                <span className="text-xs text-text-soft">{docLoading === "summary" ? "Generating…" : "Generate"}</span>
              </button>
              <button
                type="button"
                onClick={() => openDocument("decision-letter")}
                disabled={!decisionIssued || Boolean(docLoading)}
                className="flex w-full items-center justify-between rounded-sm border border-line px-4 py-2.5 text-sm text-ink hover:border-ink disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-line"
              >
                Decision letter
                <span className="text-xs text-text-soft">
                  {docLoading === "decision-letter" ? "Generating…" : decisionIssued ? "Download" : "Not yet issued"}
                </span>
              </button>
              {docError && (
                <p role="alert" className="text-xs text-red-700">
                  {docError}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {docPreview && (
        <PdfViewerModal
          url={docPreview.url}
          filename={docPreview.filename}
          title={docPreview.title}
          onClose={() => setDocPreview(null)}
        />
      )}
    </AdminLayout>
  );
}

export default AdminComplaintDetail;
