import { useEffect, useMemo, useState } from "react";
import AdminLayout from "../components/AdminLayout.jsx";
import { DEPARTMENTS } from "../data/constants.js";
import { getUsers, inviteUser, setUserStatus, anonymiseUser } from "../services/userService.js";

const ALL = "All";
// The Registrar administers HRS UOK (there is no separate Admin role).
const ROLES = ["Student", "Faculty", "HOD", "Committee member", "Vice Chancellor", "Registrar"];

function RoleBadge({ role }) {
  const styles = {
    Student: "bg-paper-alt text-text-soft border border-line",
    Faculty: "bg-gold-light/25 text-ink",
    HOD: "bg-gold/10 text-gold-deep",
    "Committee member": "bg-ink/10 text-ink",

    "Vice Chancellor": "bg-red-50 text-red-800 border border-red-200",
    Registrar: "bg-ink text-paper",
  };
  return (
    <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${styles[role] ?? "bg-paper-alt text-text-soft"}`}>
      {role}
    </span>
  );
}

/** Deletion request / deleted marker, with the Registrar's "Delete account" confirm. */
function DeletionCell({ user, onDeleted }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const deletion = user.deletion || {};
  if (deletion.completedAt) {
    return <span className="text-xs text-text-soft">Deleted {String(deletion.completedAt).slice(0, 10)}</span>;
  }
  function run() {
    setBusy(true);
    setError("");
    anonymiseUser(user.id)
      .then((updated) => onDeleted(updated))
      .catch((err) => setError(err.message))
      .finally(() => setBusy(false));
  }
  return (
    <div className="flex flex-col items-end gap-1">
      {deletion.requestedAt && (
        <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-[11px] font-medium text-orange-900" title={deletion.reason || ""}>
          Deletion requested {String(deletion.requestedAt).slice(0, 10)}
        </span>
      )}
      {deletion.requestedAt && !confirming && (
        <button type="button" onClick={() => setConfirming(true)} className="text-xs text-red-700 underline underline-offset-4 hover:text-red-800">
          Delete account
        </button>
      )}
      {confirming && (
        <div className="max-w-[16rem] rounded-sm border border-red-200 bg-red-50 p-2 text-left text-xs text-red-800">
          Removes the login and personal details. Case records are kept.
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={run} className="rounded-sm bg-red-700 px-2.5 py-1 font-medium text-white disabled:opacity-60">
              {busy ? "Deleting…" : "Delete"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} className="text-red-800 hover:underline">
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && <span role="alert" className="max-w-[16rem] text-right text-xs text-red-700">{error}</span>}
    </div>
  );
}

function AdminUsers() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState(ALL);
  const [showInvite, setShowInvite] = useState(false);
  const [invite, setInvite] = useState({ name: "", email: "", role: "Student", department: DEPARTMENTS[0] });
  const [invited, setInvited] = useState(false);
  const [inviting, setInviting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getUsers().then((data) => {
      if (!cancelled) {
        setUsers(data);
        setLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const deletionRequests = users.filter((u) => u.deletion?.requestedAt && !u.deletion?.completedAt).length;

  const filtered = useMemo(() => {
    return users.filter((u) => {
      if (role === "Deletion requested") return Boolean(u.deletion?.requestedAt && !u.deletion?.completedAt);
      if (role !== ALL && u.role !== role) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!`${u.name} ${u.email} ${u.department}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [users, search, role]);

  function toggleStatus(id) {
    const current = users.find((u) => u.id === id);
    if (!current) return;
    const nextStatus = current.status === "Active" ? "Suspended" : "Active";
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, status: nextStatus } : u)));
    setUserStatus(id, nextStatus).catch(() => {
      // Revert on failure
      setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, status: current.status } : u)));
    });
  }

  function handleInviteChange(event) {
    const { name, value } = event.target;
    setInvite((prev) => ({ ...prev, [name]: value }));
  }

  function handleInviteSubmit(event) {
    event.preventDefault();
    if (!invite.name.trim() || !invite.email.trim()) return;
    setInviting(true);
    inviteUser({ name: invite.name.trim(), email: invite.email.trim(), role: invite.role, department: invite.department })
      .then((created) => {
        setUsers((prev) => [created, ...prev]);
        setInvite({ name: "", email: "", role: "Student", department: DEPARTMENTS[0] });
        setShowInvite(false);
        setInvited(true);
        setTimeout(() => setInvited(false), 2500);
      })
      .finally(() => setInviting(false));
  }

  if (loading) {
    return (
      <AdminLayout active="users" title="Users" subtitle="Everyone registered in HRS UOK — students, faculty, committee members, and the Registrar.">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading users…</div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout active="users" title="Users" subtitle="Everyone registered in HRS UOK — students, faculty, committee members, and the Registrar.">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, department…"
            className="w-64 rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-text-soft/60 focus:border-gold focus:outline-none"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
          >
            <option value={ALL}>All roles</option>
            <option value="Deletion requested">Deletion requested{deletionRequests ? ` (${deletionRequests})` : ""}</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={() => setShowInvite((v) => !v)}
          className="rounded-sm bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light"
        >
          {showInvite ? "Cancel" : "Invite user"}
        </button>
      </div>

      {deletionRequests > 0 && role !== "Deletion requested" && (
        <p className="mt-3 rounded-sm border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm text-orange-900">
          {deletionRequests} account deletion request{deletionRequests === 1 ? "" : "s"} waiting.{" "}
          <button type="button" onClick={() => setRole("Deletion requested")} className="underline underline-offset-4">
            Show
          </button>
        </p>
      )}

      {invited && (
        <p role="status" className="mt-3 text-sm font-medium text-gold-deep">
          ✓ Invitation sent.
        </p>
      )}

      {showInvite && (
        <form onSubmit={handleInviteSubmit} className="mt-4 rounded-sm border border-line bg-paper-alt p-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="i-name" className="block text-sm font-medium text-ink">
                Full name
              </label>
              <input
                id="i-name"
                name="name"
                value={invite.name}
                onChange={handleInviteChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="i-email" className="block text-sm font-medium text-ink">
                Email
              </label>
              <input
                id="i-email"
                name="email"
                type="email"
                value={invite.email}
                onChange={handleInviteChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="i-role" className="block text-sm font-medium text-ink">
                Role
              </label>
              <select
                id="i-role"
                name="role"
                value={invite.role}
                onChange={handleInviteChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="i-department" className="block text-sm font-medium text-ink">
                Department
              </label>
              <select
                id="i-department"
                name="department"
                value={invite.department}
                onChange={handleInviteChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              >
                {DEPARTMENTS.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={inviting}
            className="mt-5 rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light disabled:opacity-60"
          >
            {inviting ? "Sending…" : "Send invitation"}
          </button>
        </form>
      )}

      <div className="mt-6 rounded-sm border border-line bg-paper">
        {/* Phones: one card per person instead of a wide table */}
        <ul className="divide-y divide-line sm:hidden">
          {filtered.map((u) => (
            <li key={u.id} className="px-4 py-3.5">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 font-medium text-ink">{u.name}</p>
                <span className="shrink-0 whitespace-nowrap">
                  <RoleBadge role={u.role} />
                </span>
              </div>
              <p className="mt-0.5 text-xs text-text-soft [overflow-wrap:anywhere]">{u.email}</p>
              <p className="mt-0.5 text-xs text-text-soft">
                {u.department} · joined <span className="whitespace-nowrap">{u.joined ? String(u.joined).slice(0, 10) : "—"}</span>
              </p>
              <div className="mt-2.5 flex flex-wrap items-start justify-between gap-2">
                <button
                  type="button"
                  disabled={Boolean(u.deletion?.completedAt)}
                  onClick={() => toggleStatus(u.id)}
                  aria-label={`${u.name}: ${u.status}. Tap to ${u.status === "Active" ? "suspend" : "reactivate"}.`}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    u.status === "Active" ? "border border-line text-text-soft" : "bg-red-50 text-red-700"
                  }`}
                >
                  {u.status}
                </button>
                {(u.deletion?.requestedAt || u.deletion?.completedAt) && (
                  <DeletionCell user={u} onDeleted={(updated) => setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, ...updated } : x)))} />
                )}
              </div>
            </li>
          ))}
          {filtered.length === 0 && <li className="px-4 py-10 text-center text-sm text-text-soft">No users match this search.</li>}
        </ul>
        <div className="overflow-x-auto max-sm:hidden">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-[0.06em] text-text-soft">
                <th className="px-6 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Role</th>
                <th className="px-4 py-3 font-medium">Department</th>
                <th className="px-4 py-3 font-medium">Email</th>
                <th className="px-4 py-3 font-medium">Joined</th>
                <th className="px-6 py-3 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr key={u.id} className="border-b border-line last:border-0 hover:bg-paper-alt/60">
                  <td className="px-6 py-4 font-medium text-ink">{u.name}</td>
                  <td className="px-4 py-4">
                    <RoleBadge role={u.role} />
                  </td>
                  <td className="px-4 py-4 text-text-soft">{u.department}</td>
                  <td className="px-4 py-4 text-text-soft">{u.email}</td>
                  <td className="px-4 py-4 text-text-soft">{u.joined ? String(u.joined).slice(0, 10) : "—"}</td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex flex-col items-end gap-2">
                    <button
                      type="button"
                      disabled={Boolean(u.deletion?.completedAt)}
                      onClick={() => toggleStatus(u.id)}
                      className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                        u.status === "Active"
                          ? "border border-line text-text-soft hover:border-ink hover:text-ink"
                          : "bg-red-50 text-red-700"
                      }`}
                    >
                      {u.status}
                    </button>
                    {(u.deletion?.requestedAt || u.deletion?.completedAt) && (
                      <DeletionCell user={u} onDeleted={(updated) => setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, ...updated } : x)))} />
                    )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm text-text-soft">
                    No users match this search.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}

export default AdminUsers;
