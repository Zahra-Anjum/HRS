import { useEffect, useState } from "react";
import AdminLayout from "../components/AdminLayout.jsx";
import {
  getCommittees,
  getCommitteeMemberAccounts,
  createCommittee,
  addCommitteeMember,
  removeCommitteeMember,
  deleteCommittee,
  updateCommitteeAppointment,
} from "../services/committeeService.js";

const MIN_MEMBERS = 3; // HEC Policy on Protection Against Harassment (Revised 2025) — Sec. 4
const MEMBER_ROLES = ["Member", "Member (Student Affairs)", "Secretary", "External member", "Legal advisor"];
const inputClass =
  "w-full rounded-sm border border-line bg-white px-3 py-2 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none";

// Members are chosen from committee-member accounts that have signed in (by account id).
const emptyMember = (role = "Member") => ({ user: "", role });
const accountLabel = (a) => [a.name, [a.designation, a.department].filter(Boolean).join(", ")].filter(Boolean).join(" — ");
const initialMembers = () => [emptyMember("Chairperson"), emptyMember(), emptyMember()];

/** HEC §7.2: the Vice Chancellor appoints the committee — the Registrar records the order. */
function AppointmentRow({ committee, onUpdated }) {
  const [editing, setEditing] = useState(false);
  const [ref, setRef] = useState(committee.appointmentRef || "");
  const [date, setDate] = useState(committee.appointmentDate ? String(committee.appointmentDate).slice(0, 10) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    updateCommitteeAppointment(committee.id, { appointmentRef: ref.trim() || undefined, appointmentDate: date || undefined })
      .then((updated) => {
        onUpdated(updated);
        setEditing(false);
      })
      .catch((err) => setError(err.message))
      .finally(() => setBusy(false));
  }
  return (
    <div className="mt-4 rounded-sm border border-line bg-white px-4 py-3 text-sm">
      {!editing ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className={committee.appointmentRef ? "text-ink" : "text-orange-800"}>
            {committee.appointmentRef
              ? `Appointed by the Vice Chancellor — order ${committee.appointmentRef}${committee.appointmentDate ? `, dated ${String(committee.appointmentDate).slice(0, 10)}` : ""}`
              : "Vice Chancellor's appointment order not recorded (HEC §7.2: the VC appoints the committee and its Chair)."}
          </p>
          <button type="button" onClick={() => setEditing(true)} className="text-xs text-text-soft underline underline-offset-4 hover:text-ink">
            {committee.appointmentRef ? "Edit" : "Record it"}
          </button>
        </div>
      ) : (
        <form onSubmit={save} className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-text-soft">
            Order / notification no.
            <input value={ref} onChange={(e) => setRef(e.target.value)} maxLength={120} placeholder="e.g. UOK/VC/2026/114" className={`${inputClass} mt-1 w-56`} />
          </label>
          <label className="text-xs text-text-soft">
            Dated
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={`${inputClass} mt-1 w-44`} />
          </label>
          <button type="submit" disabled={busy} className="rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60">
            {busy ? "Saving…" : "Save"}
          </button>
          <button type="button" onClick={() => setEditing(false)} className="text-xs text-text-soft hover:text-ink">Cancel</button>
          {error && <p role="alert" className="w-full text-xs text-red-700">{error}</p>}
        </form>
      )}
    </div>
  );
}

function CommitteeCard({ committee, accounts = [], onUpdated, onDeleted }) {
  const [expanded, setExpanded] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const onThisCommittee = new Set(committee.members.filter((m) => m.user).map((m) => String(m.user)));
  const addable = accounts.filter((a) => !onThisCommittee.has(a.id));
  // Members who never registered or signed in (unused demo accounts, typed-in
  // names) are hidden unless the Registrar chooses to see them — e.g. to remove them.
  const [showNotSignedIn, setShowNotSignedIn] = useState(false);
  const filterOn = committee.signedInOnly !== false && typeof committee.notSignedIn === "number";
  const listed = filterOn && !showNotSignedIn ? committee.members.filter((m) => m.signedIn) : committee.members;
  const [newMember, setNewMember] = useState(emptyMember());
  const [busy, setBusy] = useState(false);
  const [memberError, setMemberError] = useState("");

  function handleAddMember(event) {
    event.preventDefault();
    if (!newMember.user) {
      setMemberError("Choose the member to add.");
      return;
    }
    setBusy(true);
    setMemberError("");
    addCommitteeMember(committee.id, { user: newMember.user, role: newMember.role })
      .then((updated) => {
        onUpdated(updated);
        setNewMember(emptyMember());
      })
      .catch((err) => setMemberError(err.message))
      .finally(() => setBusy(false));
  }

  function handleRemove(name) {
    if (!window.confirm(`Remove ${name} from ${committee.name}?`)) return;
    setBusy(true);
    setMemberError("");
    removeCommitteeMember(committee.id, name)
      .then(onUpdated)
      .catch((err) => setMemberError(err.message))
      .finally(() => setBusy(false));
  }

  function handleDelete() {
    setBusy(true);
    setDeleteError("");
    deleteCommittee(committee.id)
      .then(() => onDeleted(committee))
      .catch((err) => {
        setDeleteError(err.message);
        setConfirmDelete(false);
      })
      .finally(() => setBusy(false));
  }

  return (
    <div className="rounded-sm border border-line bg-paper">
      <div className="flex flex-col gap-3 px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
        <button type="button" onClick={() => setExpanded((v) => !v)} className="min-w-0 flex-1 text-left">
          <h2 className="font-serif text-lg text-ink">{committee.name}</h2>
          <p className="mt-1 text-sm text-text-soft">{committee.scope}</p>
          <p className="mt-1 text-xs text-text-soft">
            Chair: {!filterOn || committee.chairSignedIn ? committee.chair : "hasn't signed in yet"}
            {committee.appointmentRef ? (
              <span> &middot; VC order {committee.appointmentRef}</span>
            ) : (
              <span className="text-orange-800"> &middot; VC appointment order not recorded</span>
            )}
          </p>
        </button>
        <div className="flex shrink-0 items-center gap-6 sm:flex-col sm:items-end sm:gap-1">
          <button type="button" onClick={() => setExpanded((v) => !v)} className="flex gap-5" aria-label={`${expanded ? "Hide" : "View"} members of ${committee.name}`}>
            <span className="text-center sm:text-right">
              <span className="block font-serif text-xl text-ink">{committee.activeCases}</span>
              <span className="block text-xs text-text-soft">Active</span>
            </span>
            <span className="text-center sm:text-right">
              <span className="block font-serif text-xl text-ink">{committee.resolvedCases}</span>
              <span className="block text-xs text-text-soft">Resolved</span>
            </span>
            <span className="text-center sm:text-right">
              <span className="block font-serif text-xl text-ink">{committee.avgResolutionDays}d</span>
              <span className="block text-xs text-text-soft">Avg. time</span>
            </span>
          </button>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => setExpanded((v) => !v)} className="text-xs text-text-soft hover:text-ink">
              {expanded ? "Hide members" : "View members"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirmDelete(true);
                setDeleteError("");
              }}
              className="rounded-sm border border-red-300 px-2.5 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 disabled:opacity-50"
            >
              Delete
            </button>
          </div>
        </div>
      </div>

      {(confirmDelete || deleteError) && (
        <div className="border-t border-line px-6 py-3">
          {confirmDelete && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-sm border border-red-200 bg-red-50 px-3 py-2">
              <span className="text-xs text-red-800">
                Delete {committee.name}? {committee.isSeniorReviewPanel ? "Escalations and appeals go to this panel. " : ""}This can't be undone.
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={handleDelete}
                className="rounded-sm bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50"
              >
                {busy ? "Deleting…" : "Yes, delete"}
              </button>
              <button type="button" disabled={busy} onClick={() => setConfirmDelete(false)} className="text-xs text-text-soft hover:text-ink">
                Cancel
              </button>
            </div>
          )}
          {deleteError && (
            <p role="alert" className="text-xs text-red-700">
              {deleteError}
            </p>
          )}
          <p className="mt-1.5 text-xs text-text-soft">
            A committee can be deleted only when none of its cases are open. Resolved cases keep its name in their records.
          </p>
        </div>
      )}

      {expanded && (
        <div className="border-t border-line px-6 py-5">
          <h3 className="text-xs uppercase tracking-[0.08em] text-text-soft">Members</h3>
          <ul className="mt-3 divide-y divide-line">
            {listed.length === 0 && <li className="py-3 text-xs text-text-soft">No one on this committee has registered or signed in yet.</li>}
            {listed.map((m) => (
              <li key={m.name} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                <div>
                  <p className="font-medium text-ink">{m.name}</p>
                  <p className="text-xs text-text-soft">
                    {m.department}
                    {m.user && m.signedIn && <span className="text-gold-deep"> &middot; portal account, signed in</span>}
                    {filterOn && !m.signedIn && (
                      <span className="text-orange-800"> &middot; {m.user ? "hasn't signed in yet (demo or unused account)" : "no portal account"}</span>
                    )}
                    {!filterOn && m.user && !m.signedIn && <span className="text-gold-deep"> &middot; portal account linked</span>}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="rounded-full border border-line px-2.5 py-1 text-xs text-text-soft">{m.role}</span>
                  {!/chair/i.test(m.role) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemove(m.name)}
                      className="text-xs text-red-700 hover:underline disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {filterOn && committee.notSignedIn > 0 && (
            <button
              type="button"
              onClick={() => setShowNotSignedIn((v) => !v)}
              className="mt-2 text-xs text-text-soft underline underline-offset-4 hover:text-ink"
            >
              {showNotSignedIn
                ? "Hide members who haven't signed in"
                : `${committee.notSignedIn} member${committee.notSignedIn === 1 ? " hasn't" : "s haven't"} registered or signed in yet — show to manage`}
            </button>
          )}

          <form onSubmit={handleAddMember} className="mt-4 rounded-sm border border-line bg-paper-alt p-4">
            <p className="text-sm font-medium text-ink">Add a member</p>
            <div className="mt-3 grid gap-3 sm:grid-cols-[2fr_1fr_auto]">
              <select
                aria-label="Member to add"
                value={newMember.user}
                onChange={(e) => setNewMember((p) => ({ ...p, user: e.target.value }))}
                className={inputClass}
              >
                <option value="">{addable.length ? "Choose a committee member…" : "No other signed-in committee members"}</option>
                {addable.map((a) => (
                  <option key={a.id} value={a.id}>
                    {accountLabel(a)}
                  </option>
                ))}
              </select>
              <select
                aria-label="Member role"
                value={newMember.role}
                onChange={(e) => setNewMember((p) => ({ ...p, role: e.target.value }))}
                className={inputClass}
              >
                {MEMBER_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={busy}
                className="rounded-sm bg-ink px-4 py-2 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
              >
                {busy ? "Saving…" : "Add"}
              </button>
            </div>
            {memberError && (
              <p role="alert" className="mt-2 text-xs text-red-700">
                {memberError}
              </p>
            )}
          </form>
          <p className="mt-1.5 text-xs text-text-soft">
            Only people who registered as a committee member and have signed in are listed.
          </p>

          <AppointmentRow committee={committee} onUpdated={onUpdated} />
          <p className="mt-4 border-t border-line pt-4 text-xs text-text-soft">Formed {committee.formed}</p>
        </div>
      )}
    </div>
  );
}

function AdminCommittees() {
  const [committees, setCommittees] = useState([]);
  const [accounts, setAccounts] = useState([]); // signed-in committee-member accounts
  const [deleted, setDeleted] = useState("");
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: "", scope: "", appointmentRef: "", appointmentDate: "" });
  const [members, setMembers] = useState(initialMembers);
  const [formError, setFormError] = useState("");
  const [created, setCreated] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getCommittees(), getCommitteeMemberAccounts().catch(() => [])]).then(([committeeList, accountList]) => {
      if (cancelled) return;
      setCommittees(committeeList);
      setAccounts(accountList || []);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleChange(event) {
    const { name, value } = event.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  }

  function updateMember(index, field, value) {
    setMembers((prev) => prev.map((m, i) => (i === index ? { ...m, [field]: value } : m)));
    setFormError("");
  }

  function handleSubmit(event) {
    event.preventDefault();
    const byId = new Map(accounts.map((a) => [a.id, a]));
    const roster = members.map((m) => {
      const a = byId.get(m.user);
      return { user: m.user, role: m.role, name: a?.name || "", department: a?.department || "" };
    });

    if (!form.name.trim() || !form.scope.trim()) {
      setFormError("Enter the committee name and its departmental scope.");
      return;
    }
    if (roster.some((m) => !m.user)) {
      setFormError("Choose a person for every row, or remove the empty rows.");
      return;
    }
    if (roster.length < MIN_MEMBERS) {
      setFormError(`A committee needs at least ${MIN_MEMBERS} members, including the Chairperson.`);
      return;
    }
    const chosen = roster.map((m) => m.user);
    if (new Set(chosen).size !== chosen.length) {
      setFormError("Each person can only be listed once.");
      return;
    }

    setSubmitting(true);
    setFormError("");
    createCommittee({
      name: form.name.trim(),
      scope: form.scope.trim(),
      chair: roster[0].name,
      members: roster,
      appointmentRef: form.appointmentRef.trim() || undefined,
      appointmentDate: form.appointmentDate || undefined,
    })
      .then((created) => {
        setCommittees((prev) => [...prev, created]);
        setForm({ name: "", scope: "", appointmentRef: "", appointmentDate: "" });
        setMembers(initialMembers());
        setShowForm(false);
        setCreated(true);
        setTimeout(() => setCreated(false), 2500);
      })
      .catch((err) => setFormError(err.message))
      .finally(() => setSubmitting(false));
  }

  function handleCommitteeUpdated(updated) {
    if (!updated) return;
    setCommittees((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  }

  function handleCommitteeDeleted(gone) {
    setCommittees((prev) => prev.filter((c) => c.id !== gone.id));
    setDeleted(gone.name);
    setTimeout(() => setDeleted(""), 3000);
  }

  if (loading) {
    return (
      <AdminLayout active="committees" title="Committees" subtitle="Inquiry committees and the Senior Review Panel, with their current caseload.">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading committees…</div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout
      active="committees"
      title="Committees"
      subtitle="Inquiry committees and the Senior Review Panel, with their current caseload."
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-soft">{committees.length} committees configured</p>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="rounded-sm bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light"
        >
          {showForm ? "Cancel" : "Form a new committee"}
        </button>
      </div>

      {created && (
        <p role="status" className="mt-3 text-sm font-medium text-gold-deep">
          ✓ Committee created.
        </p>
      )}
      {deleted && (
        <p role="status" className="mt-3 text-sm font-medium text-gold-deep">
          ✓ {deleted} deleted.
        </p>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="mt-4 rounded-sm border border-line bg-paper-alt p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="c-name" className="block text-sm font-medium text-ink">
                Committee name
              </label>
              <input
                id="c-name"
                name="name"
                value={form.name}
                onChange={handleChange}
                placeholder="e.g. Inquiry Committee C"
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="c-scope" className="block text-sm font-medium text-ink">
                Departmental scope
              </label>
              <input
                id="c-scope"
                name="scope"
                value={form.scope}
                onChange={handleChange}
                placeholder="e.g. Law, Business Administration"
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="c-appref" className="block text-sm font-medium text-ink">
                VC's appointment order no. <span className="font-normal text-text-soft">(HEC §7.2)</span>
              </label>
              <input
                id="c-appref"
                name="appointmentRef"
                value={form.appointmentRef}
                onChange={handleChange}
                maxLength={120}
                placeholder="e.g. UOK/VC/2026/114 — can be added later"
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="c-appdate" className="block text-sm font-medium text-ink">
                Order dated
              </label>
              <input
                id="c-appdate"
                name="appointmentDate"
                type="date"
                value={form.appointmentDate}
                onChange={handleChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
          </div>

          <div className="mt-6">
            <p className="text-sm font-medium text-ink">Committee members</p>
            <p className="mt-1 text-xs text-text-soft">
              Choose each member from the people who registered as a committee member and have signed in to the portal.
              At least {MIN_MEMBERS} members including a Chairperson are required, and including someone from outside the
              department (e.g. Student Affairs) keeps the inquiry impartial.
            </p>

            {accounts.length < MIN_MEMBERS && (
              <p className="mt-2 rounded-sm border border-gold/30 bg-gold/5 px-3.5 py-2.5 text-xs text-ink">
                {accounts.length === 0
                  ? "No one has registered as a committee member and signed in yet."
                  : `Only ${accounts.length} committee member${accounts.length === 1 ? " has" : "s have"} signed in so far — a committee needs at least ${MIN_MEMBERS}.`}{" "}
                People appear here after they create an account as a Committee member and sign in once.
              </p>
            )}
            <div className="mt-3 space-y-2.5">
              {members.map((m, i) => (
                <div key={i} className="grid items-center gap-2.5 sm:grid-cols-[13.5rem_1.4fr_1.2fr_auto]">
                  {i === 0 ? (
                    <span className="rounded-sm border border-ink bg-ink px-3 py-2 text-center text-sm text-paper">
                      Chairperson
                    </span>
                  ) : (
                    <select
                      aria-label={`Member ${i + 1} role`}
                      value={m.role}
                      onChange={(e) => updateMember(i, "role", e.target.value)}
                      className={inputClass}
                    >
                      {MEMBER_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                  )}
                  <select
                    aria-label={i === 0 ? "Chairperson" : `Member ${i + 1}`}
                    value={m.user}
                    onChange={(e) => updateMember(i, "user", e.target.value)}
                    className={inputClass}
                  >
                    <option value="">{i === 0 ? "Choose the Chairperson…" : "Choose a member…"}</option>
                    {accounts.map((a) => (
                      <option key={a.id} value={a.id} disabled={a.id !== m.user && members.some((x) => x.user === a.id)}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                  <span className="truncate text-xs text-text-soft">
                    {(() => {
                      const a = accounts.find((x) => x.id === m.user);
                      if (!a) return "";
                      return [a.designation, a.department].filter(Boolean).join(", ") || a.email;
                    })()}
                  </span>
                  {i === 0 || members.length <= MIN_MEMBERS ? (
                    <span className="w-14" aria-hidden="true" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setMembers((prev) => prev.filter((_, j) => j !== i))}
                      className="w-14 text-xs text-red-700 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>

            {members.length < 15 && (
              <button
                type="button"
                onClick={() => setMembers((prev) => [...prev, emptyMember()])}
                className="mt-3 text-sm font-medium text-ink underline decoration-line underline-offset-4 hover:decoration-gold"
              >
                + Add another member
              </button>
            )}
          </div>

          {formError && (
            <p role="alert" className="mt-4 text-sm text-red-700">
              {formError}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-5 rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
          >
            {submitting ? "Creating…" : "Create committee"}
          </button>
        </form>
      )}

      <div className="mt-6 space-y-4">
        {committees.map((c) => (
          <CommitteeCard key={c.id} committee={c} accounts={accounts} onUpdated={handleCommitteeUpdated} onDeleted={handleCommitteeDeleted} />
        ))}
      </div>

    </AdminLayout>
  );
}

export default AdminCommittees;
