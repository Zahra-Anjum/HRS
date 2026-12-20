import { useEffect, useState } from "react";
import UserLayout from "../components/UserLayout.jsx";
import {
  getReporterProfile,
  updateReporterProfile,
  getReporterNotificationPrefs,
  updateReporterNotificationPrefs,
  changePassword,
} from "../services/userService.js";
import { getMyComplaints } from "../services/complaintService.js";

const PASSWORD_RULE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/;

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
        <input
          type="checkbox"
          checked={checked}
          onChange={onChange}
          className="peer sr-only"
        />
        <span className="h-6 w-11 rounded-full bg-line transition-colors peer-checked:bg-ink" />
        <span className="absolute left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

function UserProfile() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [profileDraft, setProfileDraft] = useState(null);
  const [profileSaved, setProfileSaved] = useState(false);
  const [reportsSummary, setReportsSummary] = useState([]);

  const [passwordForm, setPasswordForm] = useState({ current: "", next: "", confirm: "" });
  const [passwordError, setPasswordError] = useState("");
  const [passwordSaved, setPasswordSaved] = useState(false);

  const [preferences, setPreferences] = useState({
    statusUpdates: true,
    deadlineReminders: true,
    anonymousByDefault: false,
    smsAlerts: false,
  });
  const [prefsSaved, setPrefsSaved] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getReporterProfile(), getReporterNotificationPrefs(), getMyComplaints()]).then(
      ([profileData, prefsData, myComplaints]) => {
        if (cancelled) return;
        setProfile(profileData);
        setProfileDraft(profileData);
        setPreferences(prefsData);
        setReportsSummary([
          { label: "Filed", value: myComplaints.length },
          { label: "Under investigation", value: myComplaints.filter((c) => c.status === "Under investigation").length },
          { label: "Resolved", value: myComplaints.filter((c) => c.status === "Resolved").length },
        ]);
        setLoading(false);
      }
    );
    return () => {
      cancelled = true;
    };
  }, []);

  function handleProfileChange(event) {
    const { name, value } = event.target;
    setProfileDraft((prev) => ({ ...prev, [name]: value }));
    setProfileSaved(false);
  }

  function handleProfileSubmit(event) {
    event.preventDefault();
    updateReporterProfile(profileDraft).then((updated) => {
      setProfile(updated);
      setProfileSaved(true);
      setTimeout(() => setProfileSaved(false), 2500);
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
      setPasswordError(
        "New password needs at least 8 characters, including one uppercase letter, one number, and one symbol."
      );
      return;
    }
    if (passwordForm.next !== passwordForm.confirm) {
      setPasswordError("New passwords don't match.");
      return;
    }

    changePassword({ current: passwordForm.current, next: passwordForm.next })
      .then(() => {
        setPasswordForm({ current: "", next: "", confirm: "" });
        setPasswordSaved(true);
        setTimeout(() => setPasswordSaved(false), 2500);
      })
      .catch(() => setPasswordError("Couldn't update your password. Please try again."));
  }

  function togglePreference(key) {
    setPreferences((prev) => ({ ...prev, [key]: !prev[key] }));
    setPrefsSaved(false);
  }

  function handlePrefsSave() {
    updateReporterNotificationPrefs(preferences).then(() => {
      setPrefsSaved(true);
      setTimeout(() => setPrefsSaved(false), 2500);
    });
  }

  if (loading) {
    return (
      <UserLayout active="profile" title="Profile">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading profile…</div>
      </UserLayout>
    );
  }

  const initials = profile.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <UserLayout
      active="profile"
      title="Profile"
      subtitle="Manage your personal information, account security, and notification preferences."
      userName={profile.name}
      userTag={`${profile.role}, ${profile.department}`}
    >
      {/* Profile summary card */}
      <div className="rounded-sm border border-line bg-paper p-6 sm:p-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-ink font-serif text-xl text-gold-light">
              {initials}
            </span>
            <div>
              <p className="font-serif text-xl text-ink">{profile.name}</p>
              <p className="mt-1 text-sm text-text-soft">
                {profile.role} &middot; {profile.department}
              </p>
              <p className="mt-1 text-xs text-text-soft">{profile.regNumber}</p>
            </div>
          </div>

          <div className="flex gap-6 border-t border-line pt-5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-6">
            {reportsSummary.map((s) => (
              <div key={s.label}>
                <p className="font-serif text-2xl text-ink">{s.value}</p>
                <p className="text-xs text-text-soft">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* Personal information */}
        <SectionCard
          title="Personal information"
          subtitle="This information is only visible to you and, where relevant, the committee handling your case."
        >
          <form onSubmit={handleProfileSubmit} className="space-y-5">
            <div>
              <label htmlFor="name" className="block text-sm font-medium text-ink">
                Full name
              </label>
              <input
                id="name"
                name="name"
                type="text"
                value={profileDraft.name}
                onChange={handleProfileChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="regNumber" className="block text-sm font-medium text-ink">
                  Registration number
                </label>
                <input
                  id="regNumber"
                  name="regNumber"
                  type="text"
                  value={profileDraft.regNumber}
                  disabled
                  className="mt-1.5 w-full cursor-not-allowed rounded-sm border border-line bg-paper-alt px-3.5 py-2.5 text-sm text-text-soft"
                />
                <p className="mt-1.5 text-xs text-text-soft">Set by the registrar; contact them to correct this.</p>
              </div>
              <div>
                <label htmlFor="department" className="block text-sm font-medium text-ink">
                  Department
                </label>
                <input
                  id="department"
                  name="department"
                  type="text"
                  value={profileDraft.department}
                  onChange={handleProfileChange}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="email" className="block text-sm font-medium text-ink">
                University email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                value={profileDraft.email}
                disabled
                className="mt-1.5 w-full cursor-not-allowed rounded-sm border border-line bg-paper-alt px-3.5 py-2.5 text-sm text-text-soft"
              />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <label htmlFor="personalEmail" className="block text-sm font-medium text-ink">
                  Personal email
                </label>
                <input
                  id="personalEmail"
                  name="personalEmail"
                  type="email"
                  value={profileDraft.personalEmail}
                  onChange={handleProfileChange}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                />
                <p className="mt-1.5 text-xs text-text-soft">Used as a backup contact only.</p>
              </div>
              <div>
                <label htmlFor="phone" className="block text-sm font-medium text-ink">
                  Phone number
                </label>
                <input
                  id="phone"
                  name="phone"
                  type="tel"
                  value={profileDraft.phone}
                  onChange={handleProfileChange}
                  className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="language" className="block text-sm font-medium text-ink">
                Preferred language
              </label>
              <select
                id="language"
                name="language"
                value={profileDraft.language}
                onChange={handleProfileChange}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              >
                <option value="English">English</option>
                <option value="Urdu">Urdu</option>
              </select>
              <p className="mt-1.5 text-xs text-text-soft">
                Used for the chatbot and email notifications.
              </p>
            </div>

            <button
              type="submit"
              className="rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light"
            >
              Save changes
            </button>
            <SavedNote show={profileSaved} />
          </form>
        </SectionCard>

        <div className="space-y-6">
          {/* Password */}
          <SectionCard title="Password &amp; security" subtitle="Update your password regularly to keep your account secure.">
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
                <p className="mt-1.5 text-xs text-text-soft">
                  At least 8 characters, with one uppercase letter, one number, and one symbol.
                </p>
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
              <SavedNote show={passwordSaved} />
            </form>
          </SectionCard>

          {/* Notification preferences */}
          <SectionCard title="Notification preferences" subtitle="Choose how HRS UOK keeps you informed.">
            <div className="divide-y divide-line">
              <Toggle
                checked={preferences.statusUpdates}
                onChange={() => togglePreference("statusUpdates")}
                label="Case status updates"
                help="Email me when a case I filed changes status."
              />
              <Toggle
                checked={preferences.deadlineReminders}
                onChange={() => togglePreference("deadlineReminders")}
                label="Deadline reminders"
                help="Remind me as investigation or appeal deadlines approach."
              />
              <Toggle
                checked={preferences.smsAlerts}
                onChange={() => togglePreference("smsAlerts")}
                label="SMS alerts"
                help="Send a text message for urgent updates, in addition to email."
              />
              <Toggle
                checked={preferences.anonymousByDefault}
                onChange={() => togglePreference("anonymousByDefault")}
                label="Report anonymously by default"
                help="Pre-select the anonymous option whenever I start filing a new report."
              />
            </div>
            <button
              type="button"
              onClick={handlePrefsSave}
              className="mt-4 rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light"
            >
              Save preferences
            </button>
            <SavedNote show={prefsSaved} />
          </SectionCard>
        </div>
      </div>
    </UserLayout>
  );
}

export default UserProfile;
