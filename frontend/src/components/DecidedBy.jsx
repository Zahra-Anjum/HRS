// Who made a case's decision: how many committee members, with their
// designations and committee roles (Complaint.decidedBy).

const METHOD = {
  "unanimous-panel": "unanimous",
  "member-report": "recorded by one member",
  "majority-panel": "majority (HEC §8.7)",
};

function DecidedBy({ decidedBy, tone = "light", className = "" }) {
  const members = decidedBy?.members || [];
  if (!members.length) return null;
  const n = decidedBy.count || members.length;
  const dark = tone === "dark";
  return (
    <div className={`${dark ? "text-paper" : ""} ${className}`}>
      <p className={`text-xs font-medium ${dark ? "text-gold-light" : "text-ink"}`}>
        Decided by {n} committee member{n === 1 ? "" : "s"}
        {METHOD[decidedBy.method] ? ` · ${METHOD[decidedBy.method]}` : ""}
        {decidedBy.committee ? ` · ${decidedBy.committee}` : ""}
      </p>
      <ul className="mt-1.5 space-y-1">
        {members.map((m) => (
          <li key={`${m.name}-${m.committeeRole}`} className={`text-xs ${dark ? "text-paper/85" : "text-ink"}`}>
            <span className="font-medium">{m.name}</span>
            <span className={dark ? "text-paper/60" : "text-text-soft"}>
              {" — "}
              {m.designation || "designation not recorded"}
              {m.committeeRole ? ` · ${m.committeeRole}` : ""}
            </span>
          </li>
        ))}
      </ul>
      {decidedBy.dissent?.length > 0 && (
        <>
          <p className={`mt-2 text-xs font-medium ${dark ? "text-gold-light" : "text-ink"}`}>Dissent recorded</p>
          <ul className="mt-1 space-y-1">
            {decidedBy.dissent.map((d) => (
              <li key={`d-${d.name}`} className={`text-xs ${dark ? "text-paper/85" : "text-ink"}`}>
                <span className="font-medium">{d.name}</span>
                <span className={dark ? "text-paper/60" : "text-text-soft"}>
                  {" — "}
                  {d.designation || "designation not recorded"}
                  {d.committeeRole ? ` · ${d.committeeRole}` : ""}
                  {d.reason ? `: “${d.reason}”` : ""}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

export default DecidedBy;
