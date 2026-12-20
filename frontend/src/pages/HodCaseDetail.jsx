import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import HodLayout from "../components/HodLayout.jsx";
import { STATUS_META } from "../data/constants.js";
import { getComplaintById } from "../services/complaintService.js";

function StatusBadge({ status }) {
  const meta = STATUS_META[status];
  return <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${meta?.classes || ""}`}>{status}</span>;
}

function HodCaseDetail() {
  const { id } = useParams();
  const [complaint, setComplaint] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getComplaintById(id).then((data) => {
      if (cancelled) return;
      if (!data) setNotFound(true);
      else setComplaint(data);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <HodLayout active="cases" title="Case detail">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading case…</div>
      </HodLayout>
    );
  }

  if (notFound || !complaint) {
    return (
      <HodLayout active="cases" title="Case not found">
        <div className="rounded-sm border border-line bg-paper px-6 py-10 text-center text-sm text-text-soft">
          This case isn't in your department, or no longer exists.{" "}
          <Link to="/hod/cases" className="font-medium text-ink underline underline-offset-4">
            Back to department cases
          </Link>
        </div>
      </HodLayout>
    );
  }

  return (
    <HodLayout active="cases" title={complaint.id} subtitle="Read-only oversight view — nothing on this page can be changed by an HOD.">
      <Link to="/hod/cases" className="text-sm font-medium text-ink underline decoration-line underline-offset-4">
        ← Back to department cases
      </Link>

      <div className="mt-5 grid gap-8 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-serif text-xl text-ink">{complaint.id}</span>
            <StatusBadge status={complaint.status} />
          </div>
          <p className="mt-1 text-sm text-text-soft">
            {complaint.category} &middot; Filed against {complaint.filedAgainst?.role} &middot; {complaint.department}
          </p>
          <p className="mt-1 text-xs text-text-soft">
            Filed {complaint.dateFiled} &middot; Deadline {complaint.deadline} &middot; Committee: {complaint.committee}
          </p>

          <h3 className="mt-6 text-xs uppercase tracking-[0.1em] text-text-soft">Complaint summary</h3>
          <p className="mt-2 text-sm leading-relaxed text-ink">{complaint.description}</p>

          <h3 className="mt-6 text-xs uppercase tracking-[0.1em] text-text-soft">Evidence on file</h3>
          {complaint.evidence?.length ? (
            <ul className="mt-2 space-y-1.5">
              {complaint.evidence.map((item) => (
                <li key={item} className="flex items-center gap-2 text-sm text-text-soft">
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-line" aria-hidden="true" />
                  {item}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-text-soft">No evidence has been attached.</p>
          )}
        </div>

        <div className="rounded-sm border border-line bg-paper-alt p-5">
          <h3 className="font-serif text-lg text-ink">Case timeline</h3>
          <p className="mt-1 text-xs text-text-soft">
            Maintained by the assigned committee and the Registrar. An HOD can watch this timeline but cannot add to it.
          </p>
          <ul className="mt-4 space-y-4 border-l border-line pl-4">
            {complaint.timeline?.map((entry, i) => (
              <li key={i} className="relative text-sm">
                <span className="absolute -left-[21px] top-1 h-2 w-2 rounded-full bg-gold" aria-hidden="true" />
                <p className="text-xs text-text-soft">
                  {entry.date} &middot; {entry.actor}
                </p>
                <p className="mt-0.5 text-ink">{entry.note}</p>
              </li>
            ))}
            {!complaint.timeline?.length && <li className="text-sm text-text-soft">No timeline entries yet.</li>}
          </ul>
        </div>
      </div>
    </HodLayout>
  );
}

export default HodCaseDetail;
