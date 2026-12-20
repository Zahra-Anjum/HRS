import { useEffect, useState } from "react";
import CommitteeLayout from "../components/CommitteeLayout.jsx";
import {
  getCommitteeMemberProfile,
  updateCommitteeMemberProfile,
  getCommitteeNotificationPrefs,
  updateCommitteeNotificationPrefs,
  changePassword,
} from "../services/userService.js";
import { getMyCaseSummary } from "../services/committeeService.js";

const PASSWORD_RULE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;

// Real caseload, counted only from cases assigned to this member (by the
// admin, or by sitting on the case's review panel) — see /committees/me/summary.
function caseloadFrom(summary) {
  if (!summary) return [];
  return [
    { label: "Assigned", value: summary.assigned },
    { label: "Open", value: summary.open },
    { label: "Resolved", value: summary.resolved },
    { label: "Avg. days", value: summary.avgDays ?? "—" },
  ];
}

function SectionCard({ title, subtitle, children }) {
  return (
    <div className="rounded-sm border border-line bg-paper p-6">
      <h2 className="font-serif text-lg text-ink">{title}</h2>
      {subtitle && <p className="mt-1 text-xs text-text-soft">{subtitle}</p>}
      <div className="mt-6">{children}</div>
    </div>
  );
}

function SavedNote({ show }) {
  if (!show) return null;
  return (
    <p role="status" className="mt-3 text-xs font-medium text-gold-deep">
      ✓ Changes saved.
    </p>
  );
}

function Toggle({ checked, onChange, label, help }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        {help && <span className="mt-0.5 block text-xs text-text-soft">{help}</span>}
      </span>
      <span className="relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center">
        <input type="checkbox" checked={checked} onChange={onChange} className="peer sr-only" />
        <span className="h-6 w-11 rounded-full bg-line transition-colors peer-checked:bg-ink" />
        <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

function CommitteeProfile() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [summary, setSummary] = useState(null);
  const [draft, setDraft] = useState(null);
  const [savedProfile, setSavedProfile] = useState(false);

  const [passwordForm, setPasswordForm] = useState({ current: "", next: "", confirm: "" });
  const [passwordError, setPasswordError] = useState("");
  const [savedPassword, setSavedPassword] = useState(false);

  const [prefs, setPrefs] = useState({ newAssignment: true, deadlineReminders: true, digestEmail: false });
  const [savedPrefs, setSavedPrefs] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMyCaseSummary()
      .then((d) => !cancelled && setSummary(d))
      .catch(() => !cancelled && setSummary({ assigned: 0, open: 0, resolved: 0, avgDays: null, committees: [] }));
    Promise.all([getCommitteeMemberProfile(), getCommitteeNotificationPrefs()]).then(([profileData, prefsData]) => {
      if (cancelled) return;
      setProfile(profileData);
      setDraft(profileData);
      setPrefs(prefsData);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function handleChange(event) {
    const { name, value } = event.target;
    setDraft((prev) => ({ ...prev, [name]: value }));
    setSavedProfile(false);
  }

  function handleProfileSubmit(event) {
    event.preventDefault();
    updateCommitteeMemberProfile(draft).then((updated) => {
      setProfile(updated);
      setSavedProfile(true);
      setTimeout(() => setSavedProfile(false), 2500);
    });
  }

  function handlePasswordChange(event) {
    const { name, value } = event.target;
    setPasswordForm((prev) => ({ ...prev, [name]: value }));
    setPasswordError("");
  }

  function handlePasswordSubmit(event) {
    event.preventDefault();
    setPasswordError("");
    if (!passwordForm.current) {
      setPasswordError("Enter your current password.");
      return;
    }
    if (!PASSWORD_RULE.test(passwordForm.next)) {
      setPasswordError("New password needs at least 8 characters, including one uppercase letter, one number, and one symbol.");
      return;
    }
    if (passwordForm.next !== passwordForm.confirm) {
      setPasswordError("New passwords don't match.");
      return;
    }
    changePassword({ current: passwordForm.current, next: passwordForm.next })
      .then(() => {
        setPasswordForm({ current: "", next: "", confirm: "" });
        setSavedPassword(true);
        setTimeout(() => setSavedPassword(false), 2500);
      })
      .catch(() => setPasswordError("Couldn't update your password. Please try again."));
  }

  function togglePref(key) {
    setPrefs((prev) => ({ ...prev, [key]: !prev[key] }));
    setSavedPrefs(false);
  }

  function savePrefs() {
    updateCommitteeNotificationPrefs(prefs).then(() => {
      setSavedPrefs(true);
      setTimeout(() => setSavedPrefs(false), 2500);
    });
  }

  if (loading) {
    return (
      <CommitteeLayout active="profile" title="Profile">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading profile…</div>
      </CommitteeLayout>
    );
  }

  const initials = profile.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <CommitteeLayout
      active="profile"
      title="Profile"
      subtitle="Your committee membership details, account security, and case notifications."
    >
      <div className="rounded-sm border border-line bg-paper p-6 sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-ink font-serif text-xl text-gold-light">
              {initials}
            </span>
            <div>
              <p className="font-serif text-xl text-ink">{profile.name}</p>
              <p className="mt-1 text-sm text-text-soft">
                {[profile.designation, profile.department].filter((x) => x && x !== "—").join(" · ") || "Designation and department not added yet"}
              </p>
              <p className="mt-1 text-xs text-text-soft">
                {!summary
                  ? "Loading committees…"
                  : summary.committees.length
                    ? summary.committees.map((c) => `${c.name} · ${c.role}`).join("; ")
                    : "Not on a committee yet — the Registrar adds you under Committees."}
              </p>
            </div>
          </div>
          <div className="flex gap-6 border-t border-line pt-5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
            {!summary && <p className="text-xs text-text-soft">Loading your cases…</p>}
            {caseloadFrom(summary).map((s) => (
              <div key={s.label}>
                <p className="font-serif text-2xl text-ink">{s.value}</p>
                <p className="text-xs text-text-soft">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
        {summary && (
          <p className="mt-5 border-t border-line pt-4 text-xs text-text-soft">
            {summary.assigned
              ? `Counted from the ${summary.assigned} case${summary.assigned === 1 ? "" : "s"} assigned to you — ${summary.assignedByAdmin} by the Registrar, ${summary.onReviewPanels} on a review panel.${summary.avgDays != null ? " Avg. days is the time from filing to decision for your resolved cases." : ""}`
              : "No cases have been assigned to you yet. Cases the Registrar assigns to you, or whose review panel you sit on, are counted here."}
          </p>
        )}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <SectionCard title="Personal information" subtitle="Visible to the Registrar and to fellow committee members on shared cases.">
          <form onSubmit={handleProfileSubmit} className="space-y-5">
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-ink">
                Full name
              </label>
              <input
                id="name"
                name="name"
                value={draft.name}
                onChange={handleChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="designation" className="block text-sm font-medium text-ink">
                  Designation
                </label>
                <input
                  id="designation"
                  name="designation"
                  value={draft.designation}
                  onChange={handleChange}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="department" className="block text-sm font-medium text-ink">
                  Department
                </label>
                <input
                  id="department"
                  name="department"
                  value={draft.department}
                  onChange={handleChange}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label htmlFor="gender" className="block text-sm font-medium text-ink">
                Gender <span className="font-normal text-text-soft">(optional)</span>
              </label>
              <select
                id="gender"
                name="gender"
                value={draft.gender || ""}
                onChange={handleChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              >
                <option value="">Not stated</option>
                <option>Female</option>
                <option>Male</option>
                <option>Other</option>
                <option>Prefer not to say</option>
              </select>
              <p className="mt-1 text-xs text-text-soft">
                Used only to check that each committee includes at least one woman (HEC Policy §7.2). It isn't shown on cases.
              </p>
            </div>
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-ink">
                Committee email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                value={draft.email}
                disabled
                className="mt-1.5 w-full cursor-not-allowed rounded-sm border border-line bg-paper-alt px-3.5 py-2.5 text-sm text-text-soft"
              />
            </div>
            <div>
              <label htmlFor="phone" className="block text-sm font-medium text-ink">
                Phone number
              </label>
              <input
                id="phone"
                name="phone"
                type="tel"
                value={draft.phone}
                onChange={handleChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>
            <button type="submit" className="rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light">
              Save changes
            </button>
            <SavedNote show={savedProfile} />
          </form>
        </SectionCard>

        <div className="space-y-6">
          <SectionCard title="Password & security" subtitle="Update your password regularly to keep case files secure.">
            <form onSubmit={handlePasswordSubmit} className="space-y-5">
              <div>
                <label htmlFor="current" className="block text-sm font-medium text-ink">
                  Current password
                </label>
                <input
                  id="current"
                  name="current"
                  type="password"
                  autoComplete="current-password"
                  value={passwordForm.current}
                  onChange={handlePasswordChange}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="next" className="block text-sm font-medium text-ink">
                  New password
                </label>
                <input
                  id="next"
                  name="next"
                  type="password"
                  autoComplete="new-password"
                  value={passwordForm.next}
                  onChange={handlePasswordChange}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="confirm" className="block text-sm font-medium text-ink">
                  Confirm new password
                </label>
                <input
                  id="confirm"
                  name="confirm"
                  type="password"
                  autoComplete="new-password"
                  value={passwordForm.confirm}
                  onChange={handlePasswordChange}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                />
              </div>
              {passwordError && (
                <p role="alert" className="text-sm text-red-700">
                  {passwordError}
                </p>
              )}
              <button
                type="submit"
                className="rounded-sm border border-ink px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-paper"
              >
                Update password
              </button>
              <SavedNote show={savedPassword} />
            </form>
          </SectionCard>

          <SectionCard title="Case notifications" subtitle="Choose how HRS UOK keeps you informed about your caseload.">
            <div className="divide-y divide-line">
              <Toggle
                checked={prefs.newAssignment}
                onChange={() => togglePref("newAssignment")}
                label="New case assigned"
                help="Email me the moment a case is assigned to my committee."
              />
              <Toggle
                checked={prefs.deadlineReminders}
                onChange={() => togglePref("deadlineReminders")}
                label="Deadline reminders"
                help="Remind me 5 days before a case's 30-day window closes."
              />
              <Toggle
                checked={prefs.digestEmail}
                onChange={() => togglePref("digestEmail")}
                label="Weekly digest"
                help="A Monday summary of open cases across the committee."
              />
            </div>
            <button
              type="button"
              onClick={savePrefs}
              className="mt-4 rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light"
            >
              Save preferences
            </button>
            <SavedNote show={savedPrefs} />
          </SectionCard>
        </div>
      </div>
    </CommitteeLayout>
  );
}

export default CommitteeProfile;
