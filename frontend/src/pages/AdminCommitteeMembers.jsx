import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AdminLayout from "../components/AdminLayout.jsx";
import { getCommitteeMembersSummary } from "../services/assignmentService.js";
import { errorText, formatDate } from "../services/investigationService.js";

/**
 * Admin: the people who registered as committee members and have signed in,
 * with the committees they sit on. Cases are assigned to committees (case
 * page → Manage this case), not to individual people.
 */
function AdminCommitteeMembers() {
  const [members, setMembers] = useState(null);
  const [hiddenNote, setHiddenNote] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  function loadMembers() {
    return getCommitteeMembersSummary()
      .then((d) => {
        setMembers(d?.members || []);
        setHiddenNote(d?.hiddenNote || "");
      })
      .catch((err) => setError(errorText(err)));
  }

  useEffect(() => {
    loadMembers();
  }, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (members || []).filter((m) => !q || `${m.name} ${m.email} ${m.department}`.toLowerCase().includes(q));
  }, [members, query]);

  return (
    <AdminLayout
      active="committee-members"
      title="Committee members"
      subtitle="People who created an HRS account as a committee member and have signed in. Cases are assigned to committees — put people on a committee under Committees."
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-soft">
          {members ? `${members.length} signed-in committee member${members.length === 1 ? "" : "s"}` : "Loading…"}
        </p>
        <label htmlFor="member-search" className="sr-only">Search members</label>
        <input
          id="member-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by name, email or department"
          className="w-full rounded-sm border border-line bg-white px-3.5 py-2 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none sm:w-80"
        />
      </div>
      <p className="mt-2 text-xs text-text-soft">
        Cases go to committees, not to individual people: assign a case to a committee on the case page (Manage this case),
        and that committee's members get it. Demo accounts nobody has used are left out — a person appears here once they
        register or sign in.
      </p>
      {hiddenNote && <p className="mt-1 text-xs text-orange-800">{hiddenNote}</p>}

      {error && <p role="alert" className="mt-6 rounded-sm border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</p>}

      {members && members.length === 0 && (
        <div className="mt-6 rounded-sm border border-line bg-paper px-6 py-10 text-center text-sm text-text-soft">
          No committee member has registered or signed in yet. They can sign up from the Register page by choosing Committee member,
          or sign in with the account the Registrar created for them.
        </div>
      )}

      <ul className="mt-6 space-y-4">
        {shown.map((m) => {
          const suspended = m.status === "Suspended";
          return (
            <li key={m.id} className="rounded-sm border border-line bg-paper p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-serif text-lg text-ink">{m.name}</p>
                    {suspended && (
                      <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-medium text-red-700">Suspended</span>
                    )}
                  </div>
                  <p className="text-sm text-text-soft">
                    {[m.designation, m.department].filter((x) => x && x !== "—").join(", ")}
                    {m.designation || (m.department && m.department !== "—") ? " · " : ""}
                    {m.email}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {m.committees.length ? (
                      m.committees.map((c) => (
                        <span key={c.name} className="rounded-full border border-line px-2.5 py-0.5 text-xs text-text-soft">
                          {c.role}, {c.name}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-text-soft">
                        Not on a committee yet — add them from <Link to="/admin/committees" className="underline underline-offset-4 hover:text-ink">Committees</Link>.
                      </span>
                    )}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-serif text-2xl text-ink">{m.committeeOpenCases ?? 0}</p>
                  <p className="text-xs text-text-soft">
                    open case{m.committeeOpenCases === 1 ? "" : "s"}
                    {m.committees.length ? ` on ${m.committees.length === 1 ? "their committee" : "their committees"}` : ""}
                  </p>
                  {m.openAssignments > 0 && (
                    <p className="mt-1 text-[11px] text-text-soft">
                      + {m.openAssignments} given to them individually earlier
                    </p>
                  )}
                </div>
              </div>
              <p className="mt-2 text-xs text-text-soft">
                Joined {formatDate(m.joined)}
                {m.lastSignedInAt ? ` · last signed in ${formatDate(m.lastSignedInAt)}` : ""}
              </p>
            </li>
          );
        })}
      </ul>
    </AdminLayout>
  );
}

export default AdminCommitteeMembers;
