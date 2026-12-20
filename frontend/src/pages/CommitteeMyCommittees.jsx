import { useEffect, useState } from "react";
import CommitteeLayout from "../components/CommitteeLayout.jsx";
import CommitteeRoster from "../components/CommitteeRoster.jsx";
import { getMyCommittees } from "../services/committeeService.js";
import { errorText } from "../services/investigationService.js";

/** Committee console: the committees you sit on, and who your fellow members are. */
function CommitteeMyCommittees() {
  const [list, setList] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getMyCommittees()
      .then((d) => !cancelled && setList(d || []))
      .catch((err) => !cancelled && setError(errorText(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <CommitteeLayout
      active="committees"
      title="My committees"
      subtitle="The inquiry committees you sit on and your fellow members — with their designations and roles. Cases assigned to these committees appear under My cases and Case reviews."
    >
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {!list && !error && <p className="py-16 text-center text-sm text-text-soft">Loading…</p>}
      {list && list.length === 0 && (
        <div className="rounded-sm border border-dashed border-line bg-paper px-6 py-10 text-center text-sm text-text-soft">
          You aren't linked to any committee yet. Ask the Registrar to add you under Committees — your name there must match your account name.
        </div>
      )}
      {list && list.length > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          {list.map((c) => (
            <section key={c.id}>
              <CommitteeRoster committee={c} />
              <p className="mt-2 text-xs text-text-soft">
                {c.openCases} open · {c.resolvedCases} resolved
                {c.isSeniorReviewPanel ? " · Senior Review Panel (escalations and appeals)" : ""}
              </p>
            </section>
          ))}
        </div>
      )}
    </CommitteeLayout>
  );
}

export default CommitteeMyCommittees;
