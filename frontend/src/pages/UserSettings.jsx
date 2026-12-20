import { useEffect, useState } from "react";
import UserLayout from "../components/UserLayout.jsx";
import {
  getReporterPrivacyPrefs,
  updateReporterPrivacyPrefs,
  getReporterProfile,
  getMyDeletionRequest,
  requestAccountDeletion,
  cancelAccountDeletion,
} from "../services/userService.js";
import { getMyComplaints } from "../services/complaintService.js";
import { signOutAllDevices } from "../services/authService.js";

function SectionCard({ title, subtitle, children }) {
  return (
    <div className="rounded-sm border border-line bg-paper p-6">
      <h2 className="font-serif text-lg text-ink">{title}</h2>
      {subtitle && <p className="mt-1 text-xs text-text-soft">{subtitle}</p>}
      <div className="mt-6">{children}</div>
    </div>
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

function downloadJson(filename, data) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function UserSettings() {
  const [loading, setLoading] = useState(true);
  const [privacy, setPrivacy] = useState({
    hideNameFromRespondent: true,
    allowCommitteeContact: true,
    shareWithCounselling: false,
  });
  const [savedPrivacy, setSavedPrivacy] = useState(false);

  const [language, setLanguage] = useState("English");
  const [textSize, setTextSize] = useState("Default");
  const [savedAccessibility, setSavedAccessibility] = useState(false);

  const [deleteRequested, setDeleteRequested] = useState(false);
  const [deleteRequestedAt, setDeleteRequestedAt] = useState(null);
  const [deleteReason, setDeleteReason] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [signOutError, setSignOutError] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [signedOutAll, setSignedOutAll] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getReporterPrivacyPrefs().then((data) => {
      if (!cancelled) {
        setPrivacy(data);
        setLoading(false);
      }
    });
    getMyDeletionRequest()
      .then((d) => {
        if (!cancelled && d) {
          setDeleteRequested(Boolean(d.requested));
          setDeleteRequestedAt(d.requestedAt);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  function togglePrivacy(key) {
    setPrivacy((prev) => ({ ...prev, [key]: !prev[key] }));
    setSavedPrivacy(false);
  }

  function savePrivacy() {
    updateReporterPrivacyPrefs(privacy).then(() => {
      setSavedPrivacy(true);
      setTimeout(() => setSavedPrivacy(false), 2500);
    });
  }

  function saveAccessibility() {
    setSavedAccessibility(true);
    setTimeout(() => setSavedAccessibility(false), 2500);
  }

  function handleDownloadData() {
    setDownloading(true);
    Promise.all([getReporterProfile(), getMyComplaints()])
      .then(([profile, reports]) => {
        downloadJson("hrs-uok-my-data.json", {
          profile: { name: profile.name, regNumber: profile.regNumber, department: profile.department },
          reports,
          exportedAt: new Date().toISOString(),
        });
      })
      .finally(() => setDownloading(false));
  }

  function handleSignOutAll() {
    setSignOutError("");
    signOutAllDevices()
      .then(() => {
        setSignedOutAll(true);
        setTimeout(() => setSignedOutAll(false), 3500);
      })
      .catch((err) => setSignOutError(err.message));
  }

  function handleDeleteRequest() {
    setDeleteError("");
    requestAccountDeletion(deleteReason.trim() || undefined)
      .then((d) => {
        setDeleteRequested(true);
        setDeleteRequestedAt(d?.requestedAt || new Date().toISOString());
        setShowDeleteConfirm(false);
      })
      .catch((err) => setDeleteError(err.message));
  }

  function handleCancelDelete() {
    setDeleteError("");
    cancelAccountDeletion()
      .then(() => {
        setDeleteRequested(false);
        setDeleteRequestedAt(null);
        setDeleteReason("");
      })
      .catch((err) => setDeleteError(err.message));
  }

  if (loading) {
    return (
      <UserLayout active="settings" title="Settings">
        <div className="flex items-center justify-center py-24 text-sm text-text-soft">Loading settings…</div>
      </UserLayout>
    );
  }

  return (
    <UserLayout active="settings" title="Settings" subtitle="Control your privacy, data, and how HRS UOK looks for you.">
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Privacy" subtitle="These apply to reports you file from now on.">
          <div className="divide-y divide-line">
            <Toggle
              checked={privacy.hideNameFromRespondent}
              onChange={() => togglePrivacy("hideNameFromRespondent")}
              label="Hide my name from the respondent"
              help="The committee still sees your identity unless you also report anonymously."
            />
            <Toggle
              checked={privacy.allowCommitteeContact}
              onChange={() => togglePrivacy("allowCommitteeContact")}
              label="Allow the committee to contact me directly"
              help="Otherwise, all communication is routed through the Registrar."
            />
            <Toggle
              checked={privacy.shareWithCounselling}
              onChange={() => togglePrivacy("shareWithCounselling")}
              label="Share case updates with counselling centre"
              help="Lets the counselling centre see status changes if you're also receiving their support."
            />
          </div>
          <button
            type="button"
            onClick={savePrivacy}
            className="mt-4 rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light"
          >
            Save privacy settings
          </button>
          {savedPrivacy && (
            <p role="status" className="mt-3 text-xs font-medium text-gold-deep">
              ✓ Privacy settings saved.
            </p>
          )}
        </SectionCard>

        <SectionCard title="Language & accessibility" subtitle="Changes how HRS UOK displays for you across the site.">
          <div className="space-y-5">
            <div>
              <label htmlFor="language" className="block text-sm font-medium text-ink">
                Interface language
              </label>
              <select
                id="language"
                value={language}
                onChange={(e) => {
                  setLanguage(e.target.value);
                  setSavedAccessibility(false);
                }}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              >
                <option value="English">English</option>
                <option value="Urdu">Urdu</option>
              </select>
            </div>
            <div>
              <label htmlFor="textSize" className="block text-sm font-medium text-ink">
                Text size
              </label>
              <select
                id="textSize"
                value={textSize}
                onChange={(e) => {
                  setTextSize(e.target.value);
                  setSavedAccessibility(false);
                }}
                className="mt-1.5 w-full rounded-sm border border-line bg-white px-3.5 py-2.5 text-sm text-ink focus:border-gold focus:outline-none"
              >
                <option value="Default">Default</option>
                <option value="Large">Large</option>
                <option value="Extra large">Extra large</option>
              </select>
            </div>
            <button
              type="button"
              onClick={saveAccessibility}
              className="rounded-sm bg-ink px-5 py-2.5 text-sm font-medium text-paper transition-colors hover:bg-ink-light"
            >
              Save preferences
            </button>
            {savedAccessibility && (
              <p role="status" className="text-xs font-medium text-gold-deep">
                ✓ Preferences saved.
              </p>
            )}
          </div>
        </SectionCard>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <SectionCard title="Your data" subtitle="Download a copy of everything HRS UOK holds about you.">
          <button
            type="button"
            onClick={handleDownloadData}
            disabled={downloading}
            className="rounded-sm border border-ink px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-paper disabled:opacity-60"
          >
            {downloading ? "Preparing…" : "Download my data (JSON)"}
          </button>
          <p className="mt-3 text-xs text-text-soft">Includes your profile details and the reports you've filed.</p>
        </SectionCard>

        <SectionCard title="Sessions" subtitle="Sign out everywhere if you think your account may be compromised.">
          <button
            type="button"
            onClick={handleSignOutAll}
            className="rounded-sm border border-ink px-5 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-paper"
          >
            Sign out of all devices
          </button>
          {signedOutAll && (
            <p role="status" className="mt-3 text-xs font-medium text-gold-deep">
              ✓ Signed out of all other devices. This device stays signed in.
            </p>
          )}
          {signOutError && <p role="alert" className="mt-3 text-xs text-red-700">{signOutError}</p>}
        </SectionCard>
      </div>

      <div className="mt-6">
        <SectionCard title="Delete account" subtitle="This doesn't delete case records the university is required to retain.">
          {deleteRequested ? (
            <div>
              <p className="text-sm text-ink">
                Deletion requested{deleteRequestedAt ? ` on ${String(deleteRequestedAt).slice(0, 10)}` : ""}. The Registrar
                will remove your login and personal details; you'll be signed out when it's done.
              </p>
              <button
                type="button"
                onClick={handleCancelDelete}
                className="mt-3 text-xs text-text-soft underline underline-offset-4 hover:text-ink"
              >
                Withdraw the request
              </button>
            </div>
          ) : showDeleteConfirm ? (
            <div className="rounded-sm border border-red-200 bg-red-50 p-4">
              <p className="text-sm text-red-700">
                The Registrar will remove your login and your personal details (name, email, phone). The case
                records you filed or appear in are kept, because the university must retain them under the HEC
                Policy — they stay confidential to the people handling each case.
              </p>
              <label className="mt-3 block text-xs text-red-800">
                Reason (optional)
                <textarea
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  maxLength={500}
                  rows={2}
                  className="mt-1 w-full rounded-sm border border-red-200 bg-white px-3 py-2 text-sm text-ink focus:border-red-400 focus:outline-none"
                />
              </label>
              <div className="mt-4 flex gap-3">
                <button
                  type="button"
                  onClick={handleDeleteRequest}
                  className="rounded-sm bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
                >
                  Confirm deletion request
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(false)}
                  className="rounded-sm border border-line px-4 py-2 text-sm font-medium text-ink hover:border-ink"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="rounded-sm border border-red-200 px-5 py-2.5 text-sm font-medium text-red-700 transition-colors hover:bg-red-50"
            >
              Request account deletion
            </button>
          )}
          {deleteError && <p role="alert" className="mt-3 text-xs text-red-700">{deleteError}</p>}
        </SectionCard>
      </div>
    </UserLayout>
  );
}

export default UserSettings;
